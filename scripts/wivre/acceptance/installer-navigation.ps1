# Exercise actual input, native controls and directory creation exclusively
# in a new test-owned folder. Never press the install button in this probe.
param([IntPtr]$Window,[int]$ApplicationId,[string]$OutputDirectory=$env:RUNNER_TEMP,
      [string]$Prefix='setup',[switch]$Close,[switch]$Progress,[switch]$Browser)
$ErrorActionPreference='Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted setup only'}
$app=Get-Process -Id $ApplicationId
if ($app.MainWindowHandle -ne $Window -or [WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Unexpected setup window'}
function Invoke-WivreClick([IntPtr]$Owner,[int]$Control,[int]$Row=0,[int]$Times=1) {
    $handle=[WivreWindow]::GetDlgItem($Owner,$Control)
    if (!$handle.ToInt64() -or ![WivreWindow]::IsWindowVisible($handle) -or ![WivreWindow]::IsWindowEnabled($handle)) {
        throw "Cannot interact with button $Control"
    }
    $pos=[WivreWindow]::Bounds($handle)
    $x=[int]($pos.Left+$pos.Width/2)
    $y=[int]($pos.Top+$pos.Height/2)
    if ($Row) {
        $height=[WivreWindow]::NumberMessage($handle,0x1a1,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()
        if ($height -lt 15) {throw "No usable folder row at $height"}
        $y=[int]($pos.Top+($Row-.5)*$height)
    }
    if ($pos.Width -lt 24 -or $pos.Height -lt 18 -or ![WivreWindow]::Bounds($Owner).Contains($pos) -or
        ![WivreWindow]::SetCursorPos($x,$y)) {throw "Unreachable control $Control"}
    Start-Sleep -Milliseconds 110
    if ([WivreWindow]::GetForegroundWindow() -ne $Owner) {throw "Lost focus on $Control"}
    for ($index=0;$index -lt $Times;$index++) {
        [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
        [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
        if ($index+1 -lt $Times) {Start-Sleep -Milliseconds 75}
    }
    Start-Sleep -Milliseconds 250
}
function Confirm-WivreValue([IntPtr]$Owner,[int]$Id,[string]$Value) {
    $actual=[WivreWindow]::Address($Owner,$Id)
    if ($actual -ne $Value) {throw "Control $Id returned '$actual', expected '$Value'"}
}
function Get-WivrePicker {
    $control=[WivreWindow]::GetDlgItem($page,1001)
    [void][WivreWindow]::PostMessage($control,245,[IntPtr]::Zero,[IntPtr]::Zero)
    for ($i=0;$i -lt 60;++$i) {
        Start-Sleep -Milliseconds 80
        $dialog=[WivreWindow]::GetLastActivePopup($Window)
        if ($dialog -ne $Window -and [WivreWindow]::GetForegroundWindow() -eq $dialog -and
            [WivreWindow]::GetDlgItem($dialog,5117).ToInt64()) {return $dialog}
    }
    throw 'Directory browser did not become active'
}
function Set-WivreLocation([IntPtr]$Dialog,[string]$Path) {
    [WivreWindow]::Edit([WivreWindow]::GetDlgItem($Dialog,5101),$Path)
    Invoke-WivreClick $Dialog 5103
    Confirm-WivreValue $Dialog 5101 $Path
    Confirm-WivreValue $Dialog 5117 (Join-Path $Path 'Wivre')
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
$new=[IO.Directory]::CreateDirectory($root)
try {
    $picker=Get-WivrePicker
    $address=[WivreWindow]::GetDlgItem($picker,5101)
    $list=[WivreWindow]::GetDlgItem($picker,5107)
    Set-WivreLocation $picker $root
    [WivreWindow]::VerifyPicker($Window,$picker)
    if ($originalAlpha -eq 218) {
        & "$PSScriptRoot/installer-material.ps1" -Window $picker -PickerOwner $Window -RequireTransmission -OutputDirectory $OutputDirectory -Prefix "$Prefix-picker"
    }
    Invoke-WivreClick $picker 5106
    Confirm-WivreValue $picker 5101 ''
    if ([WivreWindow]::NumberMessage($list,0x18b,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -lt 1 -or
        [WivreWindow]::IsWindowEnabled([WivreWindow]::GetDlgItem($picker,5102))) {throw 'Invalid drive view'}
    Invoke-WivreClick $picker 5110
    Confirm-WivreValue $picker 5101 $root
    Invoke-WivreClick $picker 5111
    Confirm-WivreValue $picker 5101 ''
    [System.Windows.Forms.SendKeys]::SendWait('%{LEFT}')
    Start-Sleep -Milliseconds 300
    Confirm-WivreValue $picker 5101 $root
    Invoke-WivreClick $picker 5115
    Confirm-WivreValue $picker 5101 ''
    if ([WivreWindow]::IsWindowEnabled($list)) {throw 'Creation mode did not suspend the directory list'}
    Confirm-WivreValue $picker 5117 $root
    foreach ($bad in '..', 'bad/name', 'NUL.txt', 'ends.') {
        [WivreWindow]::Edit($address,$bad)
        Invoke-WivreClick $picker 5103
        Confirm-WivreValue $picker 5101 $bad
        if ([IO.Directory]::GetFileSystemEntries($root).Length -ne 0) {throw 'Invalid name modified the directory'}
    }
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    Start-Sleep -Milliseconds 250
    Confirm-WivreValue $picker 5101 $root
    Invoke-WivreClick $picker 5115
    Confirm-WivreValue $picker 5101 ''
    if ([WivreWindow]::IsWindowEnabled($list)) {throw 'Creation mode did not suspend the directory list'}
    Confirm-WivreValue $picker 5117 $root
    [WivreWindow]::Edit($address,$leaf)
    Invoke-WivreClick $picker 5103
    # The native handler creates the directory, exits creation mode and
    # refreshes the listing, address and destination in separate steps.
    # Wait for the complete transition without issuing a second click.
    $ready=$false
    $wait=[Diagnostics.Stopwatch]::StartNew()
    do {
        if ($app.HasExited -or [IO.Directory]::Exists($expected)) {break}
        if ([IO.Directory]::Exists($child) -and [WivreWindow]::IsWindowEnabled($list) -and
            [WivreWindow]::Address($picker,5101) -eq $child -and
            [WivreWindow]::Address($picker,5117) -eq $expected) {
            $ready=$true
            break
        }
        Start-Sleep -Milliseconds 40
    } while ($wait.ElapsedMilliseconds -lt 4000)
    if (!$ready -or ![IO.Directory]::Exists($child) -or [IO.Directory]::Exists($expected) -or
        [IO.Directory]::GetFileSystemEntries($root).Length -ne 1) {
        $message = [WivreWindow]::Address($picker,5108)
        $editMatches = [WivreWindow]::Address($picker,5101) -eq $leaf
        $button = [WivreWindow]::Address($picker,5103)
        $count = [IO.Directory]::GetFileSystemEntries($root).Length
        throw "Creation error, requested=$([IO.Directory]::Exists($child)), nested=$([IO.Directory]::Exists($expected)), items=$count, edit matches=$editMatches, action=$button, note=$message"
    }
    Write-Output "PASS new folder, active list, address and destination after $($wait.ElapsedMilliseconds) ms additional wait"
    Confirm-WivreValue $picker 5101 $child
    Confirm-WivreValue $picker 5117 $expected
    Invoke-WivreClick $picker 5102
    Confirm-WivreValue $picker 5101 $root
    Invoke-WivreClick $picker 5107 1 2
    Confirm-WivreValue $picker 5101 $child
    Invoke-WivreClick $picker 5110
    Invoke-WivreClick $picker 5107 1
    Confirm-WivreValue $picker 5101 $root
    Confirm-WivreValue $picker 5117 $expected
    $env:WIVRE_VERIFY_CONTROLS='0'
    & "$PSScriptRoot/capture-desktop.ps1" -ApplicationId $ApplicationId -OutputFile "$OutputDirectory/$Prefix-preview-browse.png" -View setup
    Invoke-WivreClick $picker 1
    [WivreWindow]::VerifyOwner($Window,$originalAlpha)
    Confirm-WivreValue $page 1019 $expected
    $picker=Get-WivrePicker
    Set-WivreLocation $picker $root
    Invoke-WivreClick $picker 5107 1
    Invoke-WivreClick $picker 5116
    [WivreWindow]::VerifyOwner($Window,$originalAlpha)
    Confirm-WivreValue $page 1019 (Join-Path $root 'Wivre')
    [void][IO.Directory]::CreateDirectory($expected)
    $picker=Get-WivrePicker
    [WivreWindow]::Edit([WivreWindow]::GetDlgItem($picker,5101),($expected+'\'))
    Invoke-WivreClick $picker 5103
    Confirm-WivreValue $picker 5117 $expected
    Invoke-WivreClick $picker 1
    [WivreWindow]::VerifyOwner($Window,$originalAlpha)
    Confirm-WivreValue $page 1019 $expected
    $picker=Get-WivrePicker
    Invoke-WivreClick $picker 5104
    Invoke-WivreClick $picker 4911
    [WivreWindow]::VerifyOwner($Window,$originalAlpha)
    Confirm-WivreValue $page 1019 $expected
    [WivreWindow]::Edit([WivreWindow]::GetDlgItem($page,1019),$original)
    Confirm-WivreValue $page 1019 $original
    Write-Output 'PASS history, drives, invalid names, new Unicode folder, double-click, selection, preview, current directory, suffix and modal close'
} finally {
    if ($new -and [IO.Directory]::Exists($root)) { [IO.Directory]::Delete($root,$true) }
}
