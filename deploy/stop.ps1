param(
    [Parameter(ValueFromRemainingArguments=$true)]
    [string[]]$ArgsFromCmd
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Info([string]$m){ Write-Host "[INFO] $m" -ForegroundColor Cyan }
function Write-Success([string]$m){ Write-Host "[SUCCESS] $m" -ForegroundColor Green }
function Write-Warn([string]$m){ Write-Host "[WARNING] $m" -ForegroundColor Yellow }
function Write-Err([string]$m){ Write-Host "[ERROR] $m" -ForegroundColor Red }

$ServiceName = 'wivre'
$BaseDir = Join-Path $env:LOCALAPPDATA 'Wivre'
$PidFile = Join-Path $BaseDir 'wivre.pid'
$ProcessName = 'wivre'

function Show-Usage {
  Write-Host @" 
Usage: stop.bat [--force]

This script stops Wivre directly (no service manager).
Options:
  --force     Force kill all Wivre processes
  --help, -h  Show this help message
"@
}

$Force = $false
foreach($a in $ArgsFromCmd){
  switch -Regex ($a){
    '^(--force)$' { $Force = $true; continue }
    '^(--help|-h)$' { Show-Usage; exit 0 }
    default { Write-Warn "Unknown option: $a" }
  }
}

function Stop-ByPid(){
  Write-Info 'Stopping Wivre using PID file...'
  if(-not (Test-Path $PidFile)){
    Write-Warn "PID file not found at $PidFile"
    return $false
  }
  try {
    $processId = Get-Content -Path $PidFile -ErrorAction Stop
  } catch {
    Write-Warn 'Unable to read PID file'
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    return $false
  }
  if(-not ($processId -match '^[0-9]+$')){
    Write-Err "Invalid PID in file: $processId"
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    return $false
  }
  # A live PID alone does not prove it is our process: Windows recycles PIDs, so a PID
  # left over from a previous run (typically after a reboot) can belong to anything.
  $proc = Get-Process -Id $processId -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'wivre' }
  if(-not $proc){
    Write-Warn "Process with PID $processId is not running Wivre (PID may have been reused)"
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    return $false
  }
  Write-Info "Stopping process $processId ..."
  try { Stop-Process -Id $processId -ErrorAction SilentlyContinue } catch {}
  # Wait up to 10 seconds
  $timeout = 10
  for($i=0; $i -lt $timeout; $i++){
    Start-Sleep -Seconds 1
    if(-not (Get-Process -Id $processId -ErrorAction SilentlyContinue)){ break }
  }
  if(Get-Process -Id $processId -ErrorAction SilentlyContinue){
    Write-Warn 'Process did not stop gracefully, forcing termination...'
    try { Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue } catch {}
    Start-Sleep -Seconds 2
  }
  if(-not (Get-Process -Id $processId -ErrorAction SilentlyContinue)){
    Write-Success "Wivre stopped successfully (PID: $processId)"
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    return $true
  } else {
    Write-Err 'Failed to stop Wivre process'
    return $false
  }
}

function Stop-ByProcessName(){
  Write-Info 'Stopping Wivre by process name...'
  $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^wivre' }
  if(-not $procs){
    Write-Warn 'No Wivre processes found'
    return $false
  }
  Write-Info ("Found Wivre processes: " + ($procs.Id -join ' '))
  foreach($p in $procs){
    Write-Info ("Stopping process " + $p.Id + ' ...')
    try { Stop-Process -Id $p.Id -ErrorAction SilentlyContinue } catch {}
    # Wait up to 10 seconds each
    $timeout = 10
    for($i=0; $i -lt $timeout; $i++){
      Start-Sleep -Seconds 1
      if(-not (Get-Process -Id $p.Id -ErrorAction SilentlyContinue)){ break }
    }
    if(Get-Process -Id $p.Id -ErrorAction SilentlyContinue){
      Write-Warn ("Process " + $p.Id + ' did not stop gracefully, forcing...')
      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
    }
  }
  Start-Sleep -Seconds 2
  $remaining = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^wivre' }
  if(-not $remaining){
    Write-Success 'All Wivre processes stopped successfully'
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    return $true
  } else {
    Write-Err ("Some Wivre processes are still running: " + ($remaining.Id -join ' '))
    return $false
  }
}

function Check-Running(){
  $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^wivre' }
  if($procs){
    Write-Info 'Running Wivre processes:'
    $procs | Select-Object Id,ProcessName,Path | Format-Table -AutoSize | Out-String | Write-Host
    return $true
  }
  return $false
}

if($Force){
  Write-Info 'Force stopping all Wivre processes...'
  $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^wivre' }
  if($procs){
    foreach($p in $procs){ try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {} }
    Start-Sleep -Seconds 2
    $still = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^wivre' }
    if(-not $still){
      Write-Success 'All Wivre processes force-stopped'
      Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
    } else {
      Write-Err 'Failed to force-stop some processes'
      exit 1
    }
  } else {
    Write-Info 'No Wivre processes found'
  }
  exit 0
}

Write-Info 'Stopping Wivre...'
$stopped = $false
if(Stop-ByPid){ $stopped = $true }
if(-not $stopped){ if(Stop-ByProcessName){ $stopped = $true } }
if(-not $stopped){
  if(Check-Running){
    Write-Err 'Failed to stop all Wivre processes'
    exit 1
  } else {
    Write-Info 'No Wivre processes were running'
  }
}
Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
Write-Success 'Wivre has been stopped'
