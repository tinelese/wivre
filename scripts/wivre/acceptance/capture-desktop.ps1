# Only capture the client area of the Wivre process under test.
param([int]$ApplicationId, [string]$OutputFile, [ValidateSet('launcher','workspace','setup')] [string]$View, [switch]$Contrast)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
if (-not ("WivreWindow" -as [type])) {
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
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
    [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr parent);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string cls,string name);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, System.Text.StringBuilder text);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr GetProp(IntPtr parent,string key);
    [DllImport("kernel32.dll")] public static extern ushort GetUserDefaultUILanguage();
    public static string Address(IntPtr parent, int id) {
        var text = new System.Text.StringBuilder(512);
        SendMessage(GetDlgItem(parent,id),13,(IntPtr)text.Capacity,text);
        return text.ToString();
    }
    [DllImport("user32.dll")] static extern int GetSysColor(int id);
    private static int Rgb(int id) {
        int bgr = GetSysColor(id);
        return (bgr & 255) << 16 | (bgr & 65280) | (bgr >> 16 & 255);
    }
    public static int[] ContrastSamples(Bitmap bitmap) {
        int paper = Rgb(5), ink = Rgb(8), background = 0, text = 0, glass = 0;
        for (int y = 0; y < bitmap.Height; ++y)
            for (int x = 0; x < bitmap.Width; ++x) {
                int c = bitmap.GetPixel(x,y).ToArgb() & 0xffffff;
                if (c == paper) ++background;
                else if (c == ink) ++text;
                else if (c == 0x35272b || c == 0xff7f68) ++glass;
            }
        return new []{ background, text, glass };
    }
    public static bool SetupControls(Bitmap bitmap) {
        int coral = 0, field = 0, paper = 0;
        for (int y = bitmap.Height/2; y < bitmap.Height; ++y)
            for (int x = 0; x < bitmap.Width; ++x) {
                var c = bitmap.GetPixel(x, y);
                if (y > bitmap.Height*85/100 && x > bitmap.Width/2 && c.R > 210 && c.G < 180 && c.B < 150) ++coral;
                if (x < bitmap.Width*2/3 && c.R == 53 && c.G == 39 && c.B == 43) ++field;
                if (c.R > 240 && c.G > 240 && c.B > 240) ++paper;
            }
        return coral > 400 && field > 600 && paper < bitmap.Width * bitmap.Height / 120;
    }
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
}
[void][WivreWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
$limit = [DateTime]::UtcNow.AddSeconds(32)
$placed = [IntPtr]::Zero
$detail = "No visible Wivre window"
while ([DateTime]::UtcNow -lt $limit) {
    Start-Sleep -Milliseconds 500
    $process = Get-Process -Id $ApplicationId
    $handle = $process.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero -or ($View -ne 'setup' -and $process.MainWindowTitle -ne 'Wivre')) {continue}
    if ($View -eq "setup" -and $OutputFile -match '-(browse|running)\.png$') {
        $control = if ($OutputFile.EndsWith("-browse.png")) {5101} else {1}
        $popup = [WivreWindow]::GetLastActivePopup($handle)
        if ($popup -eq $handle -or [WivreWindow]::GetDlgItem($popup,$control) -eq [IntPtr]::Zero) { continue }
        $handle = $popup
    }
    if ($handle -ne $placed) {
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        $width = [Math]::Min($screen.Width - 32, $(if ($View -eq 'launcher') {740} else {1300}))
        $height = [Math]::Min($screen.Height - 32, $(if ($View -eq 'launcher') {560} else {840}))
        [void][WivreWindow]::SetWindowPos($handle, [IntPtr]::Zero, 12, 12, $width, $height, $(if ($View -eq "setup") {0x0041} else {0x0040}))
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
    if (($View -ne "setup" -and ($rect.Width -lt 540 -or $rect.Height -lt 400)) -or $rect.Width -lt 330 -or $rect.Height -lt 180 -or $pt.X -lt 0 -or $pt.Y -lt 0) {continue}
    $bitmap = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.CopyFromScreen($pt, [System.Drawing.Point]::Empty, $rect.Size)
        $values = [WivreWindow]::Inspect($bitmap)
        $detail = "$View $($rect.Width)x$($rect.Height) red samples $($values[0])/$($values[1]) black rows $($values[2])"
        $painted = if ($View -eq 'setup') {$values[1] -ge 8} elseif ($View -eq 'launcher') {$values[0] -ge 240 -and $values[1] -ge 240} else {$values[0] -ge 4}
        if ($Contrast) {
            if ($View -ne 'setup') { throw 'Expected an installer contrast check' }
            $samples = [WivreWindow]::ContrastSamples($bitmap)
            $detail = "system-palette background, text, old fixed colors = $samples"
            $painted = $samples[0] -gt $rect.Width * $rect.Height * .52 -and $samples[1] -gt 150 -and $samples[2] -lt 100
        } elseif ($View -eq 'setup' -and $env:WIVRE_VERIFY_CONTROLS -eq '1') {
            $painted = $painted -and [WivreWindow]::SetupControls($bitmap)
        }
        $bitmap.Save($OutputFile, [System.Drawing.Imaging.ImageFormat]::Png)
        if ($painted -and ($Contrast -or $values[2] -lt 4)) {
            if ($View -eq "workspace") {
                # Use the center of the free title area, well below the 7 DIP fallback.
                $x = $pt.X + [int]($rect.Width * 0.33)
                $y = $pt.Y + 29
                if (-not [WivreWindow]::SetCursorPos($x, $y)) {throw "No desktop cursor"}
                Start-Sleep -Milliseconds 180
                if ([WivreWindow]::GetForegroundWindow() -ne $handle) {continue}
                try {
                    [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
                    foreach ($dx in 8,16,24,32,40,48) {
                        Start-Sleep -Milliseconds 60
                        [void][WivreWindow]::SetCursorPos(($x+$dx),$y)
                    }
                } finally {
                    [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
                }
                Start-Sleep -Milliseconds 250
                $after = [System.Drawing.Point]::Empty
                if (-not [WivreWindow]::ClientToScreen($handle,[ref]$after)) {throw "Window unavailable after drag"}
                $moved = $after.X - $pt.X
                if ($moved -lt 24) {throw "Window did not move from title row at y=29 (delta $moved)"}
                Write-Output "PASS workspace drag moved $moved px at y=29"
            }
            Write-Output "PASS $detail"
            exit 0
        }
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}
throw "Wivre client did not pass rendering checks. $detail"
