# Move the pointer over the setup window. Compare only the badge, never the
# blinking caret, the changing free-space label or any other application.
param([IntPtr]$Window, [int]$ApplicationId, [string]$Prefix = 'setup')
$ErrorActionPreference = 'Stop'
$bounds = [System.Drawing.Rectangle]::Empty
$pt = [System.Drawing.Point]::Empty
if (![WivreWindow]::GetClientRect($Window,[ref]$bounds) -or ![WivreWindow]::ClientToScreen($Window,[ref]$pt)) {
    throw 'Setup is not visible'
}
$animated = [WivreWindow]::GetProp($Window,'WivreMotion').ToInt32() -eq 1
$files = @()
foreach ($edge in 'left','right') {
    $x = $pt.X + [int]($bounds.Width * $(if ($edge -eq 'left') {0.15} else {0.93}))
    $y = $pt.Y + [int]($bounds.Height * 0.11)
    if (![WivreWindow]::SetCursorPos($x,$y)) { throw 'No pointer over setup' }
    $file = Join-Path $env:RUNNER_TEMP "$Prefix-light-$edge.png"
    & "$PSScriptRoot/capture-desktop.ps1" -ApplicationId $ApplicationId -OutputFile $file -View setup
    $files += $file
}
$left = [System.Drawing.Bitmap]::new($files[0])
$right = [System.Drawing.Bitmap]::new($files[1])
try {
    $changed = 0
    for ($y=[int]($left.Height*0.05); $y -lt $left.Height*0.30; $y+=3) {
        for ($x=[int]($left.Width*0.735); $x -lt $left.Width*0.93; $x+=3) {
            if ($left.GetPixel($x,$y).ToArgb() -ne $right.GetPixel($x,$y).ToArgb()) { $changed++ }
        }
    }
    if (($animated -and $changed -lt 50) -or (!$animated -and $changed)) { throw "Unexpected badge movement ($animated, $changed)" }
    Write-Output "PASS setup badge follows animation preference ($animated, $changed changed samples)"
} finally {
    $left.Dispose()
    $right.Dispose()
}
