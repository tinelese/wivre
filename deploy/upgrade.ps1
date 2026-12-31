# Stop the gateway and take a consistent snapshot before upgrading.
& (Join-Path $PSScriptRoot 'install.ps1') '--upgrade' @args
