<#
.SYNOPSIS
Make an isolated copy of a game for an unattended run.

.EXAMPLE
.\new-run.ps1 -Game "F:\Projects\Evil Cat Software\Nanite"

.EXAMPLE
.\new-run.ps1 -Game "F:\Projects\Evil Cat Software\Nanite" -GitHub EvilCatSoftware
Also makes a private GitHub repo for the copy, so you can follow it from your phone.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Game,
    [string]$Name,
    [string]$Ref = 'HEAD',
    [string]$Root = 'C:\runs',
    [string]$GitHub
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\common.ps1"

$source = (Resolve-Path $Game).Path
if (-not (Test-Path "$source\.git")) { throw "$source is not a Git repository." }
if (-not $Name) { $Name = '{0}-{1:MMdd}' -f (Split-Path $source -Leaf).ToLower(), (Get-Date) }
# Claude Code reads .claude folders in every parent folder, so a run under the home folder
# would pick up the ask-first rules in ~/.claude that run.ps1 leaves out.
if ("$Root\" -like "$HOME\*") { throw "-Root can't be inside $HOME." }
if ($Name -notmatch '^[A-Za-z0-9-]{1,30}$') { throw 'Name can use letters, digits and hyphens, up to 30 characters.' }

$run = Join-Path $Root $Name
if (Test-Path $run) { throw "$run already exists. Pick another -Name." }
$copy = "$run\game"

$dirty = Invoke-Git $source status --porcelain
if ($dirty) { Write-Warning "$source has uncommitted changes. The copy only gets what's committed." }
$commit = Invoke-Git $source rev-parse --verify "$Ref^{commit}"

New-Item -ItemType Directory -Force "$run\wt", "$run\logs", "$run\build", "$run\scratch" | Out-Null
Invoke-Git $run clone --quiet --no-hardlinks --no-checkout $source $copy
Invoke-Git $copy checkout --quiet -B main $commit

# The copy can read the real repository but has nowhere to push to it.
Invoke-Git $copy remote rename origin source
Invoke-Git $copy remote set-url --push source DISABLED-this-is-the-real-game
Invoke-Git $copy config branch.main.remote '.'
Invoke-Git $copy config branch.main.merge refs/heads/main
Invoke-Git $copy config core.longpaths true
Invoke-Git $copy config core.safecrlf false

# Run files, imported at the top of CLAUDE.md so every session and subagent gets them.
New-Item -ItemType Directory -Force "$copy\.run\shots", "$copy\.claude\skills" | Out-Null
Copy-Item -Recurse "$PSScriptRoot\template\*" "$copy\.run\"
Copy-Item -Recurse -Force "$PSScriptRoot\skills\*" "$copy\.claude\skills\"
$files = [ordered]@{
    'STATUS.md'    = "# Status`n`nThe run hasn't started. This copy was made from commit $commit.`n"
    'DECISIONS.md' = "# Decisions`n`n| Date | Decision | Why | Changes a Locked decision? |`n| --- | --- | --- | --- |`n"
    'INBOX.md'     = "# Notes from Mason`n`n## New`n`n## Done`n"
    'REPORT.md'    = "# Report`n`nNothing yet.`n"
    'shots\.gitkeep' = ''
}
foreach ($file in $files.Keys) { Write-Text "$copy\.run\$file" $files[$file] }

$claude = if (Test-Path "$copy\CLAUDE.md") { [IO.File]::ReadAllText("$copy\CLAUDE.md") } else { "# $(Split-Path $source -Leaf)`n" }
Write-Text "$copy\CLAUDE.md" ("**This is an unattended run. The rules below come first and replace anything later in this file that conflicts with them.**`n`n@.run/RULES.md`n@.run/BRIEF.md`n`n" + $claude)

# These only tighten things: keep every session in the run away from the real projects.
$projects = Convert-ToRulePath (Split-Path (Split-Path $source))
$settings = [ordered]@{
    attribution = @{ commit = ''; pr = '' }
    permissions = @{ deny = @("Edit($projects/**)", 'AskUserQuestion', 'Bash(gh pr:*)', 'Bash(gh repo:*)', 'Bash(gh release:*)', 'Bash(git push source:*)') }
}
$existing = "$copy\.claude\settings.json"
if (Test-Path $existing) {
    Write-Warning "This game has its own .claude\settings.json. The run replaces it in the copy."
}
Write-Text $existing (($settings | ConvertTo-Json -Depth 5) + "`n")

Invoke-Git $copy add -A
Invoke-Git $copy commit --quiet -m 'Set up the unattended run'

if ($GitHub) {
    & gh repo create "$GitHub/$Name-run" --private --source $copy --remote origin --push
    if ($LASTEXITCODE) { throw 'Could not create the GitHub repository. The local copy is fine without it.' }
}

Write-Host "`nMade $copy from $(Split-Path $source -Leaf) at $($commit.Substring(0,7))."
Write-Host "1. Fill in the brief:  notepad `"$copy\.run\BRIEF.md`""
Write-Host "2. Try the setup:      & `"$PSScriptRoot\run.ps1`" -Run `"$run`" -DryRun"
Write-Host "3. Start the run:      & `"$PSScriptRoot\run.ps1`" -Run `"$run`""
Write-Host "4. Watch it live:      node `"$PSScriptRoot\watch.mjs`" `"$run`"   (in a second window)"
