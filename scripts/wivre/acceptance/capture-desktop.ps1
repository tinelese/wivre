# Only capture the client area of the Wivre process under test.
param([int]$ApplicationId, [string]$OutputFile, [ValidateSet('launcher','workspace')] [string]$View)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class WivreWindow {
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr handle, out Rectangle rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr handle, ref Point point);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    public static int[] Inspect(Bitmap bitmap) {
        int left = 0, right = 0, run = 0, longest = 0;
        for (int y = 0; y < bitmap.Height; y += 3)
            for (int x = 0; x < bitmap.Width; x += 3) {
                var c = bitmap.GetPixel(x, y);
                if (c.R > 125 && c.R > 1.45 * Math.Max(c.G, c.B)) {
                    if (x < bitmap.Width/2) ++left; else ++right;
                }
            }
        for (int y = 0; y < 18; ++y) {
            int black = 0;
            for (int x = 10; x < bitmap.Width*2/3; ++x) {
                var c = bitmap.GetPixel(x, y);
                if (c.R <= 3 && c.G <= 3 && c.B <= 3) ++black;
            }
            run = black > (bitmap.Width*2/3 - 10)*.94 ? run+1 : 0;
            longest = Math.Max(longest, run);
        }
        return new []{left, right, longest};
    }
}
'@
[void][WivreWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
$limit = [DateTime]::UtcNow.AddSeconds(32)
$placed = [IntPtr]::Zero
$detail = "No visible Wivre window"
while ([DateTime]::UtcNow -lt $limit) {
    Start-Sleep -Milliseconds 500
    $process = Get-Process -Id $ApplicationId
    $handle = $process.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero -or $process.MainWindowTitle -ne 'Wivre') {continue}
    if ($handle -ne $placed) {
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        $width = [Math]::Min($screen.Width - 32, $(if ($View -eq 'launcher') {740} else {1300}))
        $height = [Math]::Min($screen.Height - 32, $(if ($View -eq 'launcher') {560} else {840}))
        [void][WivreWindow]::SetWindowPos($handle, [IntPtr]::Zero, 12, 12, $width, $height, 0x0040)
        [void][WivreWindow]::SetForegroundWindow($handle)
        $placed = $handle
        continue
    }
    if ([WivreWindow]::GetForegroundWindow() -ne $handle) {
        [void][WivreWindow]::SetForegroundWindow($handle)
        continue
    }
    $rect = [System.Drawing.Rectangle]::Empty
    $pt = [System.Drawing.Point]::Empty
    if (-not [WivreWindow]::GetClientRect($handle,[ref]$rect) -or -not [WivreWindow]::ClientToScreen($handle,[ref]$pt)) {continue}
    if ($rect.Width -lt 540 -or $rect.Height -lt 400 -or $pt.X -lt 0 -or $pt.Y -lt 0) {continue}
    $bitmap = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.CopyFromScreen($pt, [System.Drawing.Point]::Empty, $rect.Size)
        $values = [WivreWindow]::Inspect($bitmap)
        $detail = "$View $($rect.Width)x$($rect.Height) red samples $($values[0])/$($values[1]) black rows $($values[2])"
        $painted = if ($View -eq 'launcher') {$values[0] -ge 240 -and $values[1] -ge 240} else {$values[0] -ge 4}
        $bitmap.Save($OutputFile, [System.Drawing.Imaging.ImageFormat]::Png)
        if ($painted -and $values[2] -lt 4) {
            Write-Output "PASS $detail"
            exit 0
        }
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}
throw "Wivre client did not pass rendering checks. $detail"
