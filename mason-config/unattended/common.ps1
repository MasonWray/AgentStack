# Shared by new-run.ps1 and run.ps1. Works in Windows PowerShell 5.1.

function Invoke-Git {
    # Not an advanced function: PowerShell would take git's own flags as its parameters.
    $folder, $arguments = $args
    $arguments = @($arguments)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'   # git reports progress on stderr
    try { $output = & git -C $folder @arguments } finally { $ErrorActionPreference = $previous }
    if ($LASTEXITCODE) { throw "git $($arguments -join ' ') failed in $folder" }
    $output
}

function Write-Text([string]$Path, [string]$Text) {
    # No byte order mark, and Unix line endings.
    [IO.File]::WriteAllText($Path, $Text.Replace("`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
}

function Convert-ToRulePath([string]$Path) {
    # Claude Code permission rules write F:\Projects as //f/Projects.
    '//' + $Path.Substring(0, 1).ToLower() + $Path.Substring(2).Replace('\', '/').TrimEnd('/')
}
