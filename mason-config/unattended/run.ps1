<#
.SYNOPSIS
Keep an unattended run going: start a fresh Claude session for each shift until told to stop.

.DESCRIPTION
Each shift is a new headless session that picks up from the files in the run's repository.
After a crash, a usage limit or a hang, it waits and starts another. Rerun the same command
after a restart of the computer and it carries on. It keeps the computer awake while it runs.

To stop it:   create a file named STOP in the run folder (the current shift winds down first),
              or press Ctrl+C to stop now.

.EXAMPLE
.\run.ps1 -Run C:\runs\nanite-1223

.EXAMPLE
.\run.ps1 -Run C:\runs\nanite-1223 -DryRun
Has one agent read the setup and report what's wrong with it. It changes nothing and isn't a shift.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Run,
    [switch]$DryRun,
    [string]$Model = 'claude-opus-5-6',
    [ValidateSet('low', 'medium', 'high', 'xhigh', 'max')] [string]$Effort = 'high',
    [ValidateSet('low', 'medium', 'high', 'xhigh', 'max')] [string]$MinEffort = 'medium',
    [ValidateRange(100000, 900000)] [int]$TrimAt = 250000,
    [int]$MaxShifts = 0,
    [int]$HangMinutes = 60,
    [double]$WrapUpHours = 3,
    [double]$StopHours = 6,
    [string]$Prompt
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\common.ps1"

$Run = (Resolve-Path $Run).Path
$game = "$Run\game"
$plugin = (Resolve-Path "$PSScriptRoot\..\..\plugins\pstack").Path
$log = "$Run\logs\supervisor.log"

function Write-Log([string]$Text) {
    $line = '{0:yyyy-MM-dd HH:mm:ss}  {1}' -f (Get-Date), $Text
    Write-Host $line
    # Not Add-Content: it fails while anything is reading the log, and then keeps the log locked itself.
    # If a program locks the log completely, losing a line is better than losing the run.
    for ($try = 1; $try -le 20; $try++) {
        try { [IO.File]::AppendAllText($log, "$line`r`n", [Text.Encoding]::UTF8); return }
        catch { $problem = $_; Start-Sleep -Milliseconds 100 }
    }
    Write-Host "Couldn't add that line to supervisor.log: $problem"
}

function Get-RunProcess([string]$Name) {
    # Processes started for this run, found by the run's own folder on their command line.
    $folder = [regex]::Escape($Run.Replace('\', '/').ToLower()) + '(/|"|\s|$)'
    Get-CimInstance Win32_Process -Filter "Name='$Name'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Replace('\', '/').ToLower() -match $folder }
}

function Stop-Tree([int]$Id) {
    # taskkill complains when a program is already gone, such as an Editor's helper that closed with it.
    # Under 'Stop', that complaint would end the whole run.
    $ErrorActionPreference = 'Continue'
    & taskkill /PID $Id /T /F 2>&1 | Out-Null
}

$levels = 'low', 'medium', 'high', 'xhigh', 'max'
$allowed = @($levels | Where-Object { $levels.IndexOf($_) -ge $levels.IndexOf($MinEffort) -and $levels.IndexOf($_) -le $levels.IndexOf($Effort) })

# Checks that would otherwise only fail once you've gone.
if (-not $allowed) { throw "-MinEffort $MinEffort is above -Effort $Effort." }
if (-not (Test-Path "$game\.run\RULES.md")) { throw "$Run isn't a run folder. Make one with new-run.ps1." }
$brief = (Get-Content "$game\.run\BRIEF.md" -Raw -Encoding utf8) -replace '(?s)<!--.*?-->', ''
if ($WrapUpHours -le 0 -or $StopHours -le $WrapUpHours) { throw '-StopHours must be more than -WrapUpHours, and both more than 0.' }
if ($brief -match 'TODO') { throw "Finish the brief first: $game\.run\BRIEF.md still has a TODO." }
if (-not (& claude auth status | ConvertFrom-Json).loggedIn) { throw 'Claude Code is signed out. Run: claude auth login' }

$lock = $null
try { $lock = [IO.File]::Open("$Run\logs\.lock", 'OpenOrCreate', 'ReadWrite', 'None') }
catch { throw 'This run is already going in another window.' }

Add-Type -Namespace Win32 -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);' -ErrorAction SilentlyContinue
[void][Win32.Power]::SetThreadExecutionState([uint32]'0x80000001')

$env:UNITY_NO_BANNER = '1'
$env:UNITY_NON_INTERACTIVE = '1'
# Headless Claude otherwise stops subagents 10 minutes after the coordinator's last turn.
# The hang check below catches one that's really stuck.
$env:CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS = '0'
$env:CLAUDE_CODE_USE_POWERSHELL_TOOL = '1'
# Every agent runs on the same model. Without these, AgentStack picks a model per role, and a
# name like "opus" can mean an older version.
$env:CLAUDE_CODE_SUBAGENT_MODEL = $Model
$env:CLAUDE_CODE_SUBAGENT_MODEL_FORCE = '1'
# This variable would force one level on every agent and hide the Agent tool's effort setting.
Remove-Item Env:CLAUDE_CODE_EFFORT_LEVEL -ErrorAction SilentlyContinue
$env:UNATTENDED_KIT = $PSScriptRoot.Replace('\', '/')
$env:UNATTENDED_EFFORTS = $allowed -join ' '
$env:UNATTENDED_RUN = $Run.Replace('\', '/')
# Claude Code trims an agent's context to a summary about 33,000 tokens before this window is full.
$env:CLAUDE_CODE_AUTO_COMPACT_WINDOW = "$($TrimAt + 33000)"
if (-not $Prompt) { $Prompt = Get-Content "$game\.run\KICKOFF.md" -Raw }
if ($allowed.Count -gt 1) {
    $Prompt = $Prompt.TrimEnd() + "`n`n" + (Get-Content "$PSScriptRoot\agent-effort.md" -Raw).Replace('{min}', $MinEffort).Replace('{max}', $Effort)
}
$Prompt = $Prompt.TrimEnd() + "`n`n" + @"
Everyone's context, yours included, is trimmed to a summary at about $TrimAt tokens. Give each agent one piece of work, and start a fresh agent for the next. Keep STATUS.md current as you go, and read it again if your context starts with a summary.
"@

# User settings are left out so the ask-first rules in ~/.claude don't apply to the run.
$arguments = @(
    '-p', '--model', $Model, '--effort', $Effort, '--permission-mode', 'auto',
    '--settings', "`"$PSScriptRoot\run-settings.json`"",
    '--setting-sources', 'project,local', '--plugin-dir', "`"$plugin`"", '--add-dir', "`"$Run`"",
    '--output-format', 'stream-json', '--verbose'
)
function Start-Session([string]$File, [string]$Text) {
    Write-Text "$File.prompt.txt" $Text
    $process = Start-Process claude -ArgumentList $arguments -WorkingDirectory $game -PassThru -NoNewWindow `
        -RedirectStandardInput "$File.prompt.txt" -RedirectStandardOutput "$File.jsonl" -RedirectStandardError "$File.err.txt"
    [void]$process.Handle   # keeps the exit code readable
    $process
}
function Get-SessionResult([string]$File) {
    Get-Content "$File.jsonl" -Encoding utf8 | Where-Object { $_ -match '"type":"result"' } |
        Select-Object -Last 1 | ForEach-Object { $_ | ConvertFrom-Json }
}

if ($DryRun) {
    $file = "$Run\logs\dry-run"
    $before = "$(Invoke-Git $game rev-parse HEAD) $(Invoke-Git $game status --porcelain)"
    Write-Host 'Dry run started. It takes a few minutes.'
    $claude = Start-Session $file (Get-Content "$PSScriptRoot\dry-run.md" -Raw)
    try {
        if (-not $claude.WaitForExit(900000)) { throw "The dry run took over 15 minutes, so it was stopped. See $file.jsonl" }
        $result = Get-SessionResult $file
        if (-not $result -or $result.is_error) { throw "The dry run failed: $($result.result) $(Get-Content "$file.err.txt" -Raw)" }
        Write-Host "`n$($result.result)`n"
        Write-Host "Blocked actions: $(@($result.permission_denials).Count)"
        if ("$(Invoke-Git $game rev-parse HEAD) $(Invoke-Git $game status --porcelain)" -ne $before) { Write-Warning 'The dry run changed the repository. Check git status and git log.' }
    }
    finally {
        if (-not $claude.HasExited) { Stop-Tree $claude.Id }
        $lock.Dispose()
    }
    return
}

$claude = $null
$shift = @(Get-ChildItem "$Run\logs" -Filter 'shift-*.jsonl').Count
$done = 0; $failures = 0; $idle = 0
$range = if ($allowed.Count -gt 1) { "$MinEffort to $Effort" } else { $Effort }
Write-Log "Run started with $Model at $range effort. To wind down, create $Run\STOP"
try {
    while ($true) {
        if (Test-Path "$Run\STOP") { Write-Log 'Found STOP.'; break }
        if (Test-Path "$game\.run\DONE") { Write-Log 'The agents say the game is done.'; break }
        if ($MaxShifts -and $done -ge $MaxShifts) { Write-Log "Finished $done shift(s)."; break }

        $shift++
        $file = '{0}\logs\shift-{1:000}' -f $Run, $shift
        $before = Invoke-Git $game rev-parse HEAD
        $started = Get-Date
        $times = 'This shift started at {0:yyyy-MM-dd HH:mm}. Wrap-up time is {1:yyyy-MM-dd HH:mm}. The forced stop is at {2:yyyy-MM-dd HH:mm}.' -f
            $started, $started.AddHours($WrapUpHours), $started.AddHours($StopHours)
        Write-Log "Shift $shift started."

        $claude = Start-Session $file "$($Prompt.TrimEnd())`n`n$times`n"

        $hung = $false; $late = $false; $size = -1; $changed = Get-Date
        while (-not $claude.WaitForExit(15000)) {
            if (((Get-Date) - $started).TotalHours -ge $StopHours) { $late = $true; Stop-Tree $claude.Id; break }
            $now = (Get-Item "$file.jsonl").Length
            if ($now -ne $size) { $size = $now; $changed = Get-Date }
            elseif (((Get-Date) - $changed).TotalMinutes -ge $HangMinutes) { $hung = $true; Stop-Tree $claude.Id; break }
        }
        $result = Get-SessionResult $file
        $claude = $null

        foreach ($editor in Get-RunProcess 'Unity.exe') {
            Write-Log "Closing a Unity Editor the shift left open ($($editor.ProcessId))."
            Stop-Tree $editor.ProcessId
        }

        $errors = "$(Get-Content "$file.err.txt" -Raw)".Trim()
        $cut = $errors -match 'Background tasks still running'
        $failed = -not $late -and ($hung -or $cut -or -not $result -or $result.is_error)
        $commits = [int](Invoke-Git $game rev-list --count "$before..HEAD")
        if ($failed) {
            $failures++
            $why = if ($hung) { "no activity for $HangMinutes minutes" } elseif ($cut -or -not $result) { $errors } else { "$($result.result)" }
            # Short waits, so the run picks up soon after a usage limit resets.
            $wait = @(1, 5, 15)[[math]::Min($failures, 3) - 1]
            Write-Log "Shift $shift stopped early with $commits commit(s): $("$why".Trim()). Trying again in $wait minute(s)."
            for ($i = 0; $i -lt $wait * 4 -and -not (Test-Path "$Run\STOP"); $i++) { Start-Sleep 15 }
            continue
        }
        $failures = 0; $done++
        if ($late) { Write-Log "Shift $shift stopped early at the $StopHours-hour limit: $commits commit(s). The next shift picks up from there." }
        else { Write-Log "Shift $shift finished: $commits commit(s), $(@($result.permission_denials).Count) blocked action(s)." }
        if ($commits) { $idle = 0 } else { $idle++ }
        if ($idle -ge 3) { Write-Log 'Three shifts in a row changed nothing, so the run is stopping. Read .run\STATUS.md.'; break }
    }
}
finally {
    if ($claude -and -not $claude.HasExited) { Stop-Tree $claude.Id }
    [void][Win32.Power]::SetThreadExecutionState([uint32]'0x80000000')
    $lock.Dispose()
    Write-Log 'Run stopped.'
}
