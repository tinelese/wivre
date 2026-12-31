$ErrorActionPreference = 'Stop'
if ($args -contains '--help' -or $args -contains '-h') { Write-Output 'Usage  restart.ps1'; return }
& (Join-Path $PSScriptRoot 'stop.ps1') @args
& (Join-Path $PSScriptRoot 'start.ps1')
