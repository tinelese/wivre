$ErrorActionPreference = 'Stop'
if ($args -contains '--help' -or $args -contains '-h') {
    Write-Output 'Usage  stop.ps1'
    return
}
$Root = if ($env:WIVRE_HOME) { $env:WIVRE_HOME } else { Join-Path $env:LOCALAPPDATA 'Wivre' }
$ToolRoot = if ($env:WIVRE_BIN_DIR) { $env:WIVRE_BIN_DIR } else { $Root }
$PidPath = Join-Path $Root 'wivre.pid'
if (-not (Test-Path -LiteralPath $PidPath)) { Write-Output 'No managed CLI gateway.'; return }
$Number = [int](Get-Content -LiteralPath $PidPath -Raw)
if ($Number -le 1) { throw 'Invalid PID.' }
$Process = Get-Process -Id $Number -ErrorAction SilentlyContinue
if ($Process) {
    $Expected = [IO.Path]::GetFullPath((Join-Path $ToolRoot 'wivre.exe'))
    if ($Process.Path -ne $Expected) { throw 'This PID does not identify the installed CLI gateway.' }
    try {
        $StopSignal = [System.Threading.EventWaitHandle]::OpenExisting("Local\Wivre.Gateway.Stop.$Number")
        try { $null = $StopSignal.Set() } finally { $StopSignal.Dispose() }
    } catch {
        if ($args -notcontains '--force') { throw 'No shutdown event. Stop the old gateway from its console.' }
        Stop-Process -InputObject $Process -Force -ErrorAction Stop
    }
    if (-not $Process.WaitForExit(40000)) { throw 'The CLI gateway is still running.' }
}
if ((Test-Path -LiteralPath $PidPath) -and [int](Get-Content -LiteralPath $PidPath -Raw) -eq $Number) {
    Remove-Item -LiteralPath $PidPath
}
Write-Output 'Gateway stopped.'
