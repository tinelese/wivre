# Compile the Windows SDK UI Automation client once on the disposable VM.
# Never ship the probe in Wivre or require the SDK on an end user's machine.
param([IntPtr]$Window, [IntPtr]$Page = [IntPtr]::Zero, [switch]$Folder)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted Windows only'}
$probe = Join-Path $env:RUNNER_TEMP 'WivreControls.exe'
if (!(Test-Path $probe)) {
    $where = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    $location = & $where -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (!$location) {throw 'Expected the Windows SDK and compiler'}
    $vc = Join-Path $location 'VC\Auxiliary\Build\vcvars64.bat'
    $src = Join-Path $PSScriptRoot 'installer-controls.cpp'
    Push-Location $env:RUNNER_TEMP
    try {
        cmd /d /c "call ""$vc"" && cl /nologo /utf-8 /EHsc /W4 /WX /Fe:WivreControls.exe ""$src"" ole32.lib oleaut32.lib user32.lib uuid.lib Uiautomationcore.lib"
        if ($LASTEXITCODE -ne 0) {throw 'Windows SDK probe build failed'}
    } finally {
        Pop-Location
    }
}
& $probe $Window.ToInt64() $Page.ToInt64() ([int]$Folder.IsPresent)
if ($LASTEXITCODE -ne 0) {throw 'Windows UI Automation checks failed'}
