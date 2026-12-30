# Capture only the actual installer process and its owned directory chooser.
# Run on a fresh GitHub Windows runner. Explicit creation uses a test-owned temporary directory.
param([int]$ApplicationId, [ValidateSet('setup','uninstall')] [string]$View)
$ErrorActionPreference = 'Stop'
$evidence = Join-Path $env:RUNNER_TEMP 'native-evidence'
$capture = Join-Path $PSScriptRoot 'capture-desktop.ps1'
if ($View -eq 'uninstall') { $env:WIVRE_VERIFY_CONTROLS = '0' }
& $capture -ApplicationId $ApplicationId -OutputFile "$evidence/windows-$View.png" -View setup
$window = (Get-Process -Id $ApplicationId).MainWindowHandle
$language = if (([WivreWindow]::GetUserDefaultUILanguage() -band 1023) -eq 4) {2052} else {1033}
if ([WivreWindow]::GetProp($window,'WivreLang').ToInt32() -ne $language) { throw 'Unexpected installer language' }
if ($View -eq 'uninstall') {
    $page = [WivreWindow]::FindWindowEx($window,[IntPtr]::Zero,'#32770',$null)
    $expected = Split-Path -Parent (Get-Process -Id $ApplicationId).Path
    if ([WivreWindow]::Address($page,4903) -ne $expected) { throw 'Confirmation shows an incorrect installation path' }
    $cancel = [WivreWindow]::GetDlgItem($window,2)
    if (!$cancel.ToInt64()) { throw 'No uninstaller cancel action' }
    [void][WivreWindow]::PostMessage($cancel,245,[IntPtr]::Zero,[IntPtr]::Zero)
    return
}
if ([WivreWindow]::GetProp($window,'WivreSystemFont').ToInt32() -ne 1) { throw 'Unexpected path font' }
$page = [WivreWindow]::FindWindowEx($window,[IntPtr]::Zero,'#32770',$null)
if ($env:WIVRE_VERIFY_ACCESSIBILITY -eq '1') {
    & "$PSScriptRoot/installer-controls.ps1" -Window $window -Page $page
}
& "$PSScriptRoot/installer-material.ps1" -Window $window -OutputDirectory $evidence -Prefix windows
& "$PSScriptRoot/installer-navigation.ps1" -Window $window -ApplicationId $ApplicationId
& "$PSScriptRoot/installer-navigation.ps1" -Window $window -ApplicationId $ApplicationId -Browser -OutputDirectory $evidence -Prefix windows
$initial = [WivreWindow]::Address($page,1019)
$browse = [WivreWindow]::GetDlgItem($page,1001)
if (!$initial -or $browse -eq [IntPtr]::Zero) { throw 'No directory or browse action' }
[void][WivreWindow]::PostMessage($browse,245,[IntPtr]::Zero,[IntPtr]::Zero)
$env:WIVRE_VERIFY_CONTROLS = '0'
& $capture -ApplicationId $ApplicationId -OutputFile "$evidence/windows-browse.png" -View setup
$modal = [WivreWindow]::GetLastActivePopup($window)
if ($env:WIVRE_VERIFY_ACCESSIBILITY -eq '1') {
    & "$PSScriptRoot/installer-controls.ps1" -Window $modal -Folder
}
$homeButton = [WivreWindow]::GetDlgItem($modal,5104)
if ($modal -eq $window -or $homeButton -eq [IntPtr]::Zero) { throw 'Missing Wivre directory controls' }
[void][WivreWindow]::PostMessage($homeButton,245,[IntPtr]::Zero,[IntPtr]::Zero)
Start-Sleep -Milliseconds 400
$path = [WivreWindow]::Address($modal,5101)
if (!$path) { throw 'No path on Home' }
[void][WivreWindow]::PostMessage([WivreWindow]::GetDlgItem($modal,1),245,[IntPtr]::Zero,[IntPtr]::Zero)
Start-Sleep -Milliseconds 400
if ([WivreWindow]::Address($page,1019) -ne (Join-Path $path 'Wivre')) { throw 'Directory was not returned to setup' }
Write-Output 'PASS candidate system language and font, Wivre folder picker and return path'
