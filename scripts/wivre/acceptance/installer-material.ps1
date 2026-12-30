# A region query alone can pass while a DWM surface still fills the corners.
# Put two known colors behind the real fixture, then observe only its bounds.
param([IntPtr]$Window)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted preview only'}
$bounds = [WivreWindow]::Bounds($Window)
$board = [System.Windows.Forms.Form]::new()
$board.FormBorderStyle = 'None'
$board.ShowInTaskbar = $false
$board.StartPosition = 'Manual'
$board.Bounds = $bounds
$board.Enabled = $false
try {
    $board.Show()
    $samples = @()
    foreach ($color in [System.Drawing.Color]::SteelBlue,[System.Drawing.Color]::Goldenrod) {
        $board.BackColor = $color
        $board.Refresh()
        [System.Windows.Forms.Application]::DoEvents()
        if (![WivreWindow]::SetWindowPos($board.Handle,$Window,$bounds.X,$bounds.Y,$bounds.Width,$bounds.Height,0x0050)) {
            throw 'Cannot position material sample'
        }
        [void][WivreWindow]::SetForegroundWindow($Window)
        Start-Sleep -Milliseconds 450
        if ([WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Material sample lost setup focus'}
        $image = [System.Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
        $graphics = [System.Drawing.Graphics]::FromImage($image)
        try {
            $graphics.CopyFromScreen($bounds.Location,[System.Drawing.Point]::Empty,$bounds.Size)
            $image.Save("$env:RUNNER_TEMP/setup-surface-$($color.Name).png",[System.Drawing.Imaging.ImageFormat]::Png)
            # The animated current is confined to the upper right. Sample
            # stationary glass between the header and title for both colors.
            $samples += $image.GetPixel([int]($image.Width*.27),[int]($image.Height*.231))
            foreach ($x in 0,($image.Width-1)) {
                foreach ($y in 0,($image.Height-1)) {
                    $c = $image.GetPixel($x,$y)
                    # A system shadow may dim the sample, but all four corners
                    # must still take their hue from the window behind setup.
                    $delta = $c.B - $c.R
                    if (($color.B - $color.R)*$delta -lt 1800) {throw "Opaque corner $x,$y over $($color.Name), pixel $c"}
                }
            }
        } finally {
            $graphics.Dispose()
            $image.Dispose()
        }
    }
    $difference = [Math]::Abs($samples[0].R-$samples[1].R) + [Math]::Abs($samples[0].B-$samples[1].B)
    $acrylic = [WivreWindow]::GetProp($Window,'WivreAcrylic').ToInt32() -eq 1
    if (($acrylic -and $difference -lt 2) -or (!$acrylic -and $difference -gt 1)) {
        throw "Material does not match its screen response, acrylic=$acrylic, difference=$difference"
    }
    Write-Output "PASS four visible rounded corners over both colors, acrylic=$acrylic, background difference=$difference"
} finally {
    $board.Dispose()
    [void][WivreWindow]::SetForegroundWindow($Window)
}
