# Check the externally exposed UI Automation properties of each input.
param([IntPtr]$Window, [IntPtr]$Page, [switch]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Test-WivreControl([IntPtr]$parent, [int]$id, [string]$role) {
    $hwnd = [WivreWindow]::GetDlgItem($parent,$id)
    if ($hwnd -eq [IntPtr]::Zero) { throw "Missing control $id" }
    $element = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
    $info = $element.Current
    $kind = $info.ControlType.ProgrammaticName
    if ($kind -ne "ControlType.$role" -or !$info.IsKeyboardFocusable -or $info.IsOffscreen -or [string]::IsNullOrWhiteSpace($info.Name)) {
        throw "Control $id UI Automation role=$kind, focusable=$($info.IsKeyboardFocusable), offscreen=$($info.IsOffscreen), label='$($info.Name)'"
    }
    Write-Output "PASS UI Automation $id $role '$($info.Name)'"
}
if ($Folder) {
    Test-WivreControl $Window 5101 Edit
    foreach ($id in 5102,5103,5104,5105,5106) { Test-WivreControl $Window $id Button }
    Test-WivreControl $Window 5107 List
} else {
    Test-WivreControl $Page 1019 Edit
    Test-WivreControl $Page 1001 Button
}
Test-WivreControl $Window 1 Button
Test-WivreControl $Window 2 Button
