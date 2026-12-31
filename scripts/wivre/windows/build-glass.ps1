# Build an x86 plug-in for the Unicode NSIS process, including on x64 Windows.
param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
$vs=Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio\Installer\vswhere.exe'
$path=& $vs -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$path) {throw 'Install Visual Studio with the Windows SDK and the x86 C++ compiler'}
$environment=Join-Path $path 'VC\Auxiliary\Build\vcvars32.bat'
$source=Join-Path $PSScriptRoot 'WivreGlass.cpp'
[void][IO.Directory]::CreateDirectory($Destination)
Push-Location $Destination
try {
    Set-Content -Path 'WivreGlass.def' -Encoding ascii -Value @('LIBRARY WivreGlass','EXPORTS','    Attach')
    cmd /d /c "call ""$environment"" && cl /nologo /std:c++20 /permissive- /utf-8 /O2 /MT /W4 /WX /guard:cf /EHsc /LD ""$source"" /link /Brepro /OPT:REF /OPT:ICF /def:WivreGlass.def /out:WivreGlass.dll windowsapp.lib user32.lib gdi32.lib comctl32.lib dwmapi.lib d2d1.lib dxguid.lib runtimeobject.lib CoreMessaging.lib"
    if ($LASTEXITCODE -ne 0) {throw 'Windows Composition plug-in compilation failed'}
    Get-FileHash WivreGlass.dll -Algorithm SHA256
} finally { Pop-Location }
