# Exercise actual input, native controls and directory creation exclusively
# in a new test-owned folder. Never press the install button in this probe.
param([IntPtr]$Window,[int]$ApplicationId,[string]$OutputDirectory=$env:RUNNER_TEMP,
      [string]$Prefix='setup',[switch]$Close,[switch]$Progress,[switch]$Browser)
$ErrorActionPreference='Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted setup only'}
$app=Get-Process -Id $ApplicationId
if ($app.MainWindowHandle -ne $Window -or [WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Unexpected setup window'}
function Invoke-WivreClick([IntPtr]$Owner,[int]$Control) {
    $handle=[WivreWindow]::GetDlgItem($Owner,$Control)
    if (!$handle.ToInt64() -or ![WivreWindow]::IsWindowVisible($handle) -or ![WivreWindow]::IsWindowEnabled($handle)) {
        throw "Cannot interact with button $Control"
    }
    $pos=[WivreWindow]::Bounds($handle)
    $x=[int]($pos.Left+$pos.Width/2)
    $y=[int]($pos.Top+$pos.Height/2)
    if ($pos.Width -lt 24 -or $pos.Height -lt 18 -or ![WivreWindow]::Bounds($Owner).Contains($pos) -or
        ![WivreWindow]::SetCursorPos($x,$y)) {throw "Unreachable control $Control"}
    Start-Sleep -Milliseconds 110
    if ([WivreWindow]::GetForegroundWindow() -ne $Owner) {throw "Lost focus on $Control"}
    [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 250
}
function Confirm-WivreValue([IntPtr]$Owner,[int]$Id,[string]$Value) {
    $actual=[WivreWindow]::Address($Owner,$Id)
    if ($actual -ne $Value) {throw "Control $Id returned '$actual', expected '$Value'"}
}
function Get-WivrePicker {
    [void][WivreWindow]::PostMessage([WivreWindow]::GetDlgItem($page,1001),245,[IntPtr]::Zero,[IntPtr]::Zero)
    for ($i=0;$i -lt 120;++$i) {
        Start-Sleep -Milliseconds 80
        $dialog=[WivreWindow]::GetLastActivePopup($Window)
        if ([WivreWindow]::NativeFolder($Window,$dialog) -and [WivreWindow]::GetForegroundWindow() -eq $dialog) {
            Start-Sleep -Milliseconds 450
            [WivreWindow]::VerifyPicker($Window,$dialog)
            return $dialog
        }
    }
    throw 'Windows folder dialog did not become active'
}
function Confirm-WivreReturn([string]$Path) {
    for ($i=0;$i -lt 60;++$i) {
        Start-Sleep -Milliseconds 80
        if (![WivreWindow]::GetProp($Window,'WivreChooser').ToInt64() -and
            [WivreWindow]::GetForegroundWindow() -eq $Window) {break}
    }
    [WivreWindow]::VerifyOwner($Window,$originalAlpha)
    Confirm-WivreValue $page 1019 $Path
}
if ($Progress) {
    $cancel=[WivreWindow]::GetDlgItem($Window,2)
    $closeButton=[WivreWindow]::GetDlgItem($Window,4911)
    if (!$cancel.ToInt64() -or !$closeButton.ToInt64() -or [WivreWindow]::IsWindowEnabled($closeButton) -ne
        [WivreWindow]::IsWindowEnabled($cancel)) {throw 'Close diverged from the NSIS cancel state'}
    if (![WivreWindow]::IsWindowEnabled($cancel)) {
        [void][WivreWindow]::PostMessage($Window,0x112,[IntPtr]0xf060,[IntPtr]::Zero)
        [void][WivreWindow]::PostMessage($Window,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
        Start-Sleep -Milliseconds 300
        if ($app.HasExited -or ![WivreWindow]::GetProp($Window,'WivreProgress').ToInt64()) {
            throw 'Close interrupted non-cancellable progress'
        }
    }
    Write-Output 'PASS title close follows the NSIS worker'
    return
}
if (!$Browser) {
    $frame=[WivreWindow]::Bounds($Window)
    $brand=[WivreWindow]::Bounds([WivreWindow]::GetDlgItem($Window,4905))
    $x=$brand.X+[int]($brand.Width*.55)
    $y=$brand.Y+[int]($brand.Height*.5)
    if (![WivreWindow]::SetCursorPos($x,$y)) {throw 'No setup drag point'}
    Start-Sleep -Milliseconds 150
    try {
        [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
        foreach ($dx in 6,12,18,24,30,36) {
            Start-Sleep -Milliseconds 60
            [void][WivreWindow]::SetCursorPos(($x+$dx),$y)
        }
    } finally {
        [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    }
    Start-Sleep -Milliseconds 300
    $moved=[WivreWindow]::Bounds($Window).Left-$frame.Left
    if ($moved -lt 22 -or $moved -gt 43) {throw "Setup did not follow title drag, delta=$moved"}
    Invoke-WivreClick $Window 4910
    if (![WivreWindow]::IsIconic($Window)) {throw 'Title minimize failed'}
    [void][WivreWindow]::ShowWindow($Window,9)
    [void][WivreWindow]::SetForegroundWindow($Window)
    Start-Sleep -Milliseconds 450
    if ([WivreWindow]::IsIconic($Window) -or [WivreWindow]::GetForegroundWindow() -ne $Window) {
        throw 'Setup failed to restore'
    }
    if ($Close) {
        Invoke-WivreClick $Window 4911
        if (!$app.WaitForExit(5000)) {throw 'Closing setup did not follow the cancel action'}
    }
    Write-Output "PASS installer drag, minimize and restore, close tested=$Close"
    return
}
$page=[WivreWindow]::FindWindowEx($Window,[IntPtr]::Zero,'#32770',$null)
$original=[WivreWindow]::Address($page,1019)
$originalAlpha=[WivreWindow]::Opacity($Window)
$root=Join-Path $env:RUNNER_TEMP ('Wivre navigation '+[Guid]::NewGuid().ToString('N'))
$leaf='Beta '+[char]0x76ee+[char]0x5f55
$child=Join-Path $root $leaf
$expected=Join-Path $child 'Wivre'
if (!$original -or ![WivreWindow]::GetDlgItem($page,1001).ToInt64()) {throw 'No destination or browse action'}
$edit=[WivreWindow]::GetDlgItem($page,1019)
[void][IO.Directory]::CreateDirectory($child)
try {
    $picker=Get-WivrePicker
    & "$PSScriptRoot/capture-desktop.ps1" -ApplicationId $ApplicationId -OutputFile "$OutputDirectory/$Prefix-browse.png" -View setup
    if ($env:WIVRE_VERIFY_ACCESSIBILITY -eq '1') {
        & "$PSScriptRoot/installer-controls.ps1" -Window $picker -Folder
    }
    $held=[WivreWindow]::GetProp($Window,'WivreRibbons').ToInt32()
    Start-Sleep -Milliseconds 480
    if ([WivreWindow]::GetProp($Window,'WivreRibbons').ToInt32() -ne $held -or
        [WivreWindow]::Opacity($Window) -ne $originalAlpha) {throw 'Owner changed underneath the modal dialog'}
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    Confirm-WivreReturn $original
    if ($held -gt 0 -and [WivreWindow]::GetProp($Window,'WivreMotion').ToInt32()) {
        Start-Sleep -Milliseconds 600
        if ([WivreWindow]::GetProp($Window,'WivreRibbons').ToInt32() -le $held) {throw 'Animation failed to resume'}
    }
    # Use a real directory, spaces and non-ASCII characters. A missing
    # final component must open its closest existing parent.
    [WivreWindow]::Edit($edit,(Join-Path $child 'not created yet'))
    $picker=Get-WivrePicker
    Invoke-WivreClick $picker 2
    Confirm-WivreReturn (Join-Path $child 'not created yet')
    $picker=Get-WivrePicker
    [void][WivreWindow]::PostMessage($picker,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
    Confirm-WivreReturn (Join-Path $child 'not created yet')
    $picker=Get-WivrePicker
    Invoke-WivreClick $picker 1
    Confirm-WivreReturn $expected
    if (Test-Path -LiteralPath $expected) {throw 'Selecting a path wrote to the destination before installation'}
    [void][IO.Directory]::CreateDirectory($expected)
    [WivreWindow]::Edit($edit,($expected+'\'))
    $picker=Get-WivrePicker
    Invoke-WivreClick $picker 1
    Confirm-WivreReturn $expected
    Write-Output 'PASS native folder dialog, Escape, Cancel, Close, Unicode, existing parent and exactly one Wivre suffix'
} finally {
    if ([WivreWindow]::IsWindowEnabled($Window)) {[WivreWindow]::Edit($edit,$original)}
    Remove-Item -LiteralPath $root -Recurse -Force
}
Confirm-WivreValue $page 1019 $original
