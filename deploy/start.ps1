$ErrorActionPreference = 'Stop'
if ($args -contains '--help' -or $args -contains '-h') {
    Write-Output 'Usage  start.ps1'
    return
}
$Root = if ($env:WIVRE_HOME) { $env:WIVRE_HOME } else { Join-Path $env:LOCALAPPDATA 'Wivre' }
$ToolRoot = if ($env:WIVRE_BIN_DIR) { $env:WIVRE_BIN_DIR } else { $Root }
$Binary = Join-Path $ToolRoot 'wivre.exe'
$PidPath = Join-Path $Root 'wivre.pid'
if (-not (Test-Path -LiteralPath $Binary -PathType Leaf)) { throw 'Run install.ps1 first.' }
if (Test-Path -LiteralPath $PidPath -PathType Leaf) {
    $Old = [int](Get-Content -LiteralPath $PidPath -Raw)
    if ($Old -gt 1 -and (Get-Process -Id $Old -ErrorAction SilentlyContinue)) { throw 'This profile is already running.' }
}
Push-Location -LiteralPath $Root
$PreviousUrl = $env:WIVRE_URL
$PreviousPid = $env:WIVRE_SERVER_PID_FILE
try {
    $env:WIVRE_URL = $null
    $env:WIVRE_SERVER_PID_FILE = $PidPath
    & $Binary config validate
    if ($LASTEXITCODE -ne 0) { throw 'Invalid configuration.' }
    $Server = Start-Process -FilePath $Binary -WorkingDirectory $Root -ArgumentList 'serve' -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Root 'wivre.log') -RedirectStandardError (Join-Path $Root 'wivre-error.log')
    for ($i = 0; $i -lt 120; $i++) {
        if ($Server.HasExited) { break }
        if ((Test-Path -LiteralPath $PidPath) -and [int](Get-Content $PidPath -Raw) -eq $Server.Id) {
            $Saved = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            $Status = & $Binary status --timeout 1s 2>$null
            $ErrorActionPreference = $Saved
            if ($LASTEXITCODE -eq 0) { Write-Output $Status; return }
        }
        Start-Sleep -Milliseconds 250
    }
    throw 'Unable to confirm startup. Check wivre-error.log and the listener.'
} finally {
    $env:WIVRE_URL = $PreviousUrl
    $env:WIVRE_SERVER_PID_FILE = $PreviousPid
    Pop-Location
}
