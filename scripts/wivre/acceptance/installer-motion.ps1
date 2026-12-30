# Sample only the real default button. A static before/after pair cannot
# distinguish a timed transition from a single immediate hover repaint.
param([IntPtr]$Window, [int]$ApplicationId, [string]$Prefix = 'setup')
$ErrorActionPreference = 'Stop'
$animated = [WivreWindow]::GetProp($Window,'WivreMotion').ToInt32() -eq 1
$button = [WivreWindow]::GetDlgItem($Window,1)
$rect = [WivreWindow]::Bounds($button)
$frame = [WivreWindow]::Bounds($Window)
if ($rect.Width -lt 60 -or $rect.Height -lt 24 -or !$frame.Contains($rect) -or
    (Get-Process -Id $ApplicationId).MainWindowHandle -ne $Window) {throw 'No setup action under test'}
if (![WivreWindow]::SetCursorPos(($frame.Left+20),($frame.Top+20))) {throw 'No setup cursor'}
Start-Sleep -Milliseconds 350
$count = 18
$sheet = [System.Drawing.Bitmap]::new($rect.Width,($rect.Height*$count))
$graphics = [System.Drawing.Graphics]::FromImage($sheet)
try {
    $samples = @()
    for ($i=0;$i -lt $count;$i++) {
        if ([WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Setup lost focus during transition'}
        $top = $i * $rect.Height
        $graphics.CopyFromScreen($rect.Location,[System.Drawing.Point]::new(0,$top),$rect.Size)
        $samples += $sheet.GetPixel([int]($rect.Width*.1),($top+[int]($rect.Height*.5))).G
        if ($i -eq 0) {
            $x = $rect.Left + [int]($rect.Width*.5)
            $y = $rect.Top + [int]($rect.Height*.5)
            if (![WivreWindow]::SetCursorPos($x,$y)) {throw 'Cannot hover setup action'}
        }
        Start-Sleep -Milliseconds 16
    }
    $sheet.Save((Join-Path $env:RUNNER_TEMP "$Prefix-motion.png"),[System.Drawing.Imaging.ImageFormat]::Png)
    $mid = @($samples | Where-Object {$_ -gt $samples[0]+1 -and $_ -lt $samples[-1]-1} | Sort-Object -Unique)
    if ($samples[-1] - $samples[0] -lt 30 -or $samples[-1] -ne $samples[-2] -or $samples[-1] -ne $samples[-3]) {
        throw "Hover did not settle, samples $samples"
    }
    if (($animated -and $mid.Count -lt 2) -or (!$animated -and $mid.Count)) {
        throw "Unexpected interpolation for motion=$animated, samples $samples"
    }
    Write-Output "PASS hover motion=$animated, $($mid.Count) distinct intermediate shades, samples $samples"
} finally {
    [void][WivreWindow]::SetCursorPos(($frame.Left+20),($frame.Top+20))
    $graphics.Dispose()
    $sheet.Dispose()
}
