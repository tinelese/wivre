# Each strip is a sequence of actual screen samples from one control. Static
# before/after pairs cannot distinguish interpolation from a single repaint.
param([IntPtr]$Window, [int]$ApplicationId, [string]$Prefix = 'setup', [IntPtr]$ProgressBar = [IntPtr]::Zero)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted preview only'}
if ((Get-Process -Id $ApplicationId).MainWindowHandle -ne $Window) {throw 'Unexpected setup window'}
$animated = [WivreWindow]::GetProp($Window,'WivreMotion').ToInt32() -eq 1
$count = 20
function Get-WivreFrames([IntPtr]$Owner,[System.Drawing.Rectangle]$Box,[string]$Name,[scriptblock]$Trigger) {
    if (![WivreWindow]::Bounds($Owner).Contains($Box)) {throw 'Control outside the setup fixture'}
    $sheet = [System.Drawing.Bitmap]::new($Box.Width,($Box.Height*$count))
    $graphics = [System.Drawing.Graphics]::FromImage($sheet)
    try {
        for ($j=0; $j -lt $count; $j++) {
            if ([WivreWindow]::GetForegroundWindow() -ne $Owner) {throw 'Setup lost focus during transition'}
            [WivreBackdrop]::Require($Owner)
            $graphics.CopyFromScreen($Box.Location,[System.Drawing.Point]::new(0,($j*$Box.Height)),$Box.Size)
            if ($j -eq 0 -and $Trigger) { & $Trigger }
            # Sample closely while moving, then leave enough time to settle.
            if ($j -lt 12) { [System.Threading.Thread]::Sleep(8) }
            else { [System.Threading.Thread]::Sleep(35) }
        }
        $sheet.Save("$env:RUNNER_TEMP/$Name.png",[System.Drawing.Imaging.ImageFormat]::Png)
        return $sheet
    } catch {
        $sheet.Dispose()
        throw
    } finally {
        $graphics.Dispose()
    }
}
function Confirm-WivreInterpolation([string]$Name,[int[]]$Values,[int]$Minimum) {
    $mid = @($Values | Where-Object {$_ -gt $Values[0]+1 -and $_ -lt $Values[-1]-1} | Sort-Object -Unique)
    if ($Values[-1] - $Values[0] -lt $Minimum -or $Values[-1] -ne $Values[-2] -or $Values[-1] -ne $Values[-3]) {
        throw "$Name did not settle, samples $Values"
    }
    if (($animated -and $mid.Count -lt 2) -or (!$animated -and $mid.Count)) {
        throw "Unexpected $Name interpolation for motion=$animated, samples $Values"
    }
    Write-Output "PASS $Name motion=$animated, $($mid.Count) distinct intermediate values, samples $Values"
}
if ($PSBoundParameters.ContainsKey('ProgressBar')) {
    # The no-op fixture pauses after creating its test uninstaller. Exercise
    # its own progress control with a known step, then restore the NSIS value.
    if (!$ProgressBar.ToInt64() -or (Get-Process -Id $ApplicationId).Name -ne 'TestSetup') {throw 'Expected the no-op fixture'}
    $rect = [WivreWindow]::Bounds($ProgressBar)
    $low = [WivreWindow]::NumberMessage($ProgressBar,0x407,[IntPtr]1,[IntPtr]::Zero).ToInt32()
    $high = [WivreWindow]::NumberMessage($ProgressBar,0x407,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()
    $original = [WivreWindow]::NumberMessage($ProgressBar,0x408,[IntPtr]::Zero,[IntPtr]::Zero)
    if ($high -le $low -or $rect.Width -lt 200) {throw 'No measurable fixture progress range'}
    $strip = $null
    try {
        [void][WivreWindow]::NumberMessage($ProgressBar,0x402,[IntPtr]$low,[IntPtr]::Zero)
        Start-Sleep -Milliseconds 320
        $strip = Get-WivreFrames $Window $rect "$Prefix-progress-motion" {
            [void][WivreWindow]::NumberMessage($ProgressBar,0x402,[IntPtr]$high,[IntPtr]::Zero)
        }
        $values = @()
        for ($i=0; $i -lt $count; $i++) {
            $y = $i*$rect.Height + [int]($rect.Height*.5)
            $width = 0
            for ($x=0; $x -lt $rect.Width; $x+=4) {
                if ($strip.GetPixel($x,$y).R -gt 180) { $width+=4 }
            }
            $values += $width
        }
        Confirm-WivreInterpolation 'progress' $values ([int]($rect.Width*.92))
    } finally {
        [void][WivreWindow]::NumberMessage($ProgressBar,0x402,$original,[IntPtr]::Zero)
        if ($strip) { $strip.Dispose() }
    }
    return
}
$button = [WivreWindow]::GetDlgItem($Window,1)
$rect = [WivreWindow]::Bounds($button)
$frame = [WivreWindow]::Bounds($Window)
if ($rect.Width -lt 60 -or $rect.Height -lt 24) {throw 'No setup action under test'}
if (![WivreWindow]::SetCursorPos(($frame.Left+20),($frame.Top+20))) {throw 'No setup cursor'}
Start-Sleep -Milliseconds 350
$strip = Get-WivreFrames $Window $rect "$Prefix-motion" {
    $x = $rect.Left + [int]($rect.Width*.5)
    $y = $rect.Top + [int]($rect.Height*.5)
    if (![WivreWindow]::SetCursorPos($x,$y)) {throw 'Cannot hover setup action'}
}
try {
    $values = @()
    for ($i=0; $i -lt $count; $i++) {
        $values += $strip.GetPixel([int]($rect.Width*.1),($i*$rect.Height+[int]($rect.Height*.5))).G
    }
    Confirm-WivreInterpolation 'hover' $values 30
} finally {
    [void][WivreWindow]::SetCursorPos(($frame.Left+20),($frame.Top+20))
    $strip.Dispose()
}
if (!$animated) {return}

# The folder dialog uses the same entrance as the setup page heading.
$page = [WivreWindow]::FindWindowEx($Window,[IntPtr]::Zero,'#32770',$null)
[void][WivreWindow]::PostMessage([WivreWindow]::GetDlgItem($page,1001),245,[IntPtr]::Zero,[IntPtr]::Zero)
$deadline = [DateTime]::UtcNow.AddSeconds(3)
do {
    $picker = [WivreWindow]::GetLastActivePopup($Window)
    $title = [WivreWindow]::GetDlgItem($picker,4901)
    if ($picker -ne $Window -and $title.ToInt64() -and [WivreWindow]::IsWindowVisible($title) -and
        [WivreWindow]::GetForegroundWindow() -eq $picker) {break}
    if ([DateTime]::UtcNow -ge $deadline) {throw 'No folder entrance to observe'}
    Start-Sleep -Milliseconds 5
} while ($true)
$rect = [WivreWindow]::Bounds($title)
$rect.Width = [int]($rect.Width*.4)
$strip = Get-WivreFrames $picker $rect "$Prefix-entrance" $null
try {
    $values = @()
    for ($i=0; $i -lt $count; $i++) {
        $peak = 0
        for ($y=0; $y -lt $rect.Height; $y+=2) {
            for ($x=0; $x -lt $rect.Width; $x+=2) {
                $peak = [Math]::Max($peak,[int]$strip.GetPixel($x,($i*$rect.Height+$y)).G)
            }
        }
        $values += $peak
    }
    # The compositor may still show the old header on the first refresh.
    $start = 0
    for ($i=1; $i -lt 5; $i++) {
        if ($values[$i] -lt $values[$start]) { $start = $i }
    }
    Confirm-WivreInterpolation 'folder entrance' ($values[$start..($count-1)]) 40
} finally {
    $strip.Dispose()
    [void][WivreWindow]::PostMessage([WivreWindow]::GetDlgItem($picker,2),245,[IntPtr]::Zero,[IntPtr]::Zero)
    Start-Sleep -Milliseconds 300
}
