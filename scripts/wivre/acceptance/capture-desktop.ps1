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
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint kind);

    // A system theme change can deny the new setup process foreground
    // activation. Use one ordinary click on an unobstructed caption, only
    // on the tagged installer in a disposable visible desktop session.
    public static bool FocusSetupCaption(IntPtr setup) {
        if (Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT")!="github-hosted" ||
            GetProp(setup,"WivreMain")==IntPtr.Zero || !IsWindowEnabled(setup) ||
            !IsWindowVisible(setup) || GetLastActivePopup(setup)!=setup) return false;
        Rectangle area;
        if (!GetClientRect(setup,out area) || area.Width<330 || area.Height<180) return false;
        Point p=new Point(area.Width/2, area.Height/10);
        if (!ClientToScreen(setup,ref p)) return false;
        // After Windows applies a contrast theme a system surface can
        // briefly cover the test window. Bring only our test caption into
        // view and restore normal stacking before taking any measurements.
        const uint keepBounds = 0x13; // NOSIZE, NOMOVE, NOACTIVATE
        bool obscured=GetAncestor(WindowFromPoint(p),2)!=setup;
        if (obscured && !SetWindowPos(setup,new IntPtr(-1),0,0,0,0,keepBounds)) return false;
        try {
            if (GetAncestor(WindowFromPoint(p),2)!=setup || !SetCursorPos(p.X,p.Y) ||
                GetAncestor(WindowFromPoint(p),2)!=setup || !IsWindowEnabled(setup)) return false;
            mouse_event(2,0,0,0,UIntPtr.Zero);
            mouse_event(4,0,0,0,UIntPtr.Zero);
            return true;
        } finally {
            if (obscured && !SetWindowPos(setup,new IntPtr(-2),0,0,0,0,keepBounds))
                throw new InvalidOperationException("Could not restore ordinary setup window stacking");
            SetCursorPos(3,3);
        }
    }
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
    [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr parent);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string cls,string name);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll",EntryPoint="SendMessageW")] public static extern IntPtr NumberMessage(IntPtr h, int msg, IntPtr value, IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, System.Text.StringBuilder text);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr GetProp(IntPtr parent,string key);
    [DllImport("kernel32.dll")] public static extern ushort GetUserDefaultUILanguage();
    public static string Address(IntPtr parent, int id) {
        var text = new System.Text.StringBuilder(512);
        SendMessage(GetDlgItem(parent,id),13,(IntPtr)text.Capacity,text);
        return text.ToString();
    }
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h, out Rectangle rect);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
    [DllImport("user32.dll")] private static extern bool GetLayeredWindowAttributes(IntPtr h,out uint key,out byte opacity,out uint flags);
    [DllImport("user32.dll",EntryPoint="SendMessageW",CharSet=CharSet.Unicode)] private static extern IntPtr SetText(IntPtr h,int msg,IntPtr w,string text);
    public static void Edit(IntPtr h,string text) {
        if (h==IntPtr.Zero || SetText(h,12,IntPtr.Zero,text)==IntPtr.Zero)
            throw new InvalidOperationException("Could not enter a path in the active folder edit");
    }
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int command);
    [DllImport("user32.dll")] private static extern int GetWindowRgn(IntPtr h, IntPtr region);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);
    [DllImport("gdi32.dll")] private static extern bool PtInRegion(IntPtr region, int x, int y);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr obj);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr h, uint id, out int value, int size);
    public static Rectangle Bounds(IntPtr h) {
        Rectangle r;
        if (!GetWindowRect(h, out r)) throw new InvalidOperationException("No window bounds");
        return new Rectangle(r.X, r.Y, r.Width - r.X, r.Height - r.Y);
    }
    public static int Opacity(IntPtr h) {
        uint key,flags;
        byte opacity;
        return GetLayeredWindowAttributes(h,out key,out opacity,out flags) && flags==2 ? opacity : -1;
    }
    private delegate bool ChildProbe(IntPtr h,IntPtr lparam);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr h,ChildProbe visit,IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr h,System.Text.StringBuilder cls,int count);
    private static string ClassName(IntPtr h) {
        var cls=new System.Text.StringBuilder(128);
        GetClassName(h,cls,cls.Capacity);
        return cls.ToString();
    }
    public static bool NativeFolder(IntPtr main,IntPtr popup) {
        if (popup==IntPtr.Zero || popup==main || GetLastActivePopup(main)!=popup ||
            GetProp(main,"WivreChooser")==IntPtr.Zero || !IsWindowVisible(popup) || IsWindowEnabled(main) ||
            ClassName(popup)!="#32770" || !IsWindowVisible(GetDlgItem(popup,1)) ||
            !IsWindowVisible(GetDlgItem(popup,2))) return false;
        bool view=false;
        EnumChildWindows(popup,delegate(IntPtr h,IntPtr data) {
            string cls=ClassName(h);
            if (IsWindowVisible(h) && (cls=="SHELLDLL_DefView" || cls=="DUIViewWndClassName")) view=true;
            return !view;
        },IntPtr.Zero);
        return view;
    }
    public static void VerifyPicker(IntPtr main,IntPtr popup) {
        if (!NativeFolder(main,popup) || GetForegroundWindow()!=popup || Opacity(main)==0)
            throw new InvalidOperationException("Expected the Windows Shell folder dialog and a visible disabled owner");
    }
    public static void VerifyOwner(IntPtr main,int expected) {
        if (Opacity(main)!=expected ||
            GetProp(main,"WivreChooser")!=IntPtr.Zero || !IsWindowEnabled(main))
            throw new InvalidOperationException("Closing the picker did not restore the original owner");
    }
    public static string FrameStyle(IntPtr h, bool contrast) {
        bool frost = GetProp(h,"WivreBlurSurface")!=IntPtr.Zero;
        int kind;
        if (DwmGetWindowAttribute(h,38,out kind,4)==0 && kind!=1)
            throw new InvalidOperationException("Rectangular DWM backdrop is still enabled");
        string style="solid";
        int transmission=GetProp(h,"WivreTransmission").ToInt32();
        if (transmission!=0) {
            uint key,flags;
            byte opacity;
            if (contrast || transmission!=218 || !GetLayeredWindowAttributes(h,out key,out opacity,out flags) ||
                opacity!=transmission || flags!=2) throw new InvalidOperationException("Wrong compositor opacity");
            style="compositor opacity "+opacity+(frost ? "/255 with a clipped host brush" : "/255, no blur");
        }
        if (GetProp(h,"WivreMain")!=IntPtr.Zero && GetProp(h,"WivreGlassPlugin")==IntPtr.Zero)
            throw new InvalidOperationException("Missing Windows Composition plug-in");
        if (frost && transmission==0) throw new InvalidOperationException("Unexpected glass on an opaque surface");
        if (GetProp(h,"WivreRegion") == IntPtr.Zero) {
            if (DwmGetWindowAttribute(h,33,out kind,4) != 0 || kind != 2)
                throw new InvalidOperationException("No window rounding");
            return style + ", DWM rounding requested";
        }
        IntPtr region = CreateRectRgn(0,0,0,0);
        try {
            Rectangle box = Bounds(h);
            if (GetWindowRgn(h,region) != 3 || !PtInRegion(region,box.Width/2,box.Height/2) ||
                PtInRegion(region,0,0) || PtInRegion(region,box.Width-1,0) ||
                PtInRegion(region,0,box.Height-1) || PtInRegion(region,box.Width-1,box.Height-1))
                throw new InvalidOperationException("Expected four clipped corners and an intact center");
            // Check the whole shoulder at the current scale. An ordinary
            // round rect or a four-pixel corner notch fails this test.
            const double order=2.618033989;
            int radius=(int)Math.Round(36.0*box.Width/608.0,MidpointRounding.AwayFromZero);
            for (int y=0;y<radius;++y) {
                double v=1-(y+.5)/radius;
                int x=(int)(radius*(1-Math.Pow(1-Math.Pow(v,order),1/order))+.5);
                foreach (int side in new []{y,box.Height-1-y}) {
                    if (!PtInRegion(region,x+1,side) || !PtInRegion(region,box.Width-2-x,side) ||
                        (x>=2 && (PtInRegion(region,x-2,side) || PtInRegion(region,box.Width+1-x,side))))
                        throw new InvalidOperationException("Discontinuous installer shoulder");
                }
            }
            return style + ", four clipped corners";
        } finally {
            DeleteObject(region);
        }
    }
    public static int CheckCorners(IntPtr window,Bitmap frame,Color plate) {
        IntPtr region=CreateRectRgn(0,0,0,0);
        try {
            if (GetWindowRgn(window,region)!=3) throw new InvalidOperationException("Missing installer shape");
            int samples=0;
            int limit=(int)Math.Ceiling(37.0*frame.Width/608.0);
            for (int dy=0;dy<limit;++dy) for (int dx=0;dx<limit;++dx) {
                foreach (int x in new[]{dx,frame.Width-1-dx}) foreach (int y in new[]{dy,frame.Height-1-dy}) {
                    if (PtInRegion(region,x,y)) continue;
                    Color c=frame.GetPixel(x,y);
                    if (Math.Abs(c.R-plate.R)>3 || Math.Abs(c.G-plate.G)>3 || Math.Abs(c.B-plate.B)>3)
                        throw new InvalidOperationException("Unexpected frame outside the clip at "+x+","+y+" over "+plate+" found "+c);
                    ++samples;
                }
            }
            if (samples<100) throw new InvalidOperationException("Insufficient rounded edge samples");
            return samples;
        } finally { DeleteObject(region); }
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
                else if (c == 0x2b1b1f || c == 0xff8468 || c == 0x240e12) ++glass;
            }
        return new []{ background, text, glass };
    }
    private static bool FieldChannel(int observed,int foreground,int opacity) {
        if (opacity==0) return observed==foreground;
        int lo=foreground*opacity/255;
        return observed>=lo && observed<=lo+256-opacity;
    }
    public static int[] SetupSamples(Bitmap bitmap,IntPtr window) {
        int opacity=GetProp(window,"WivreTransmission").ToInt32();
        int accent = 0, field = 0, action = 0, ink = 0;
        for (int y = 0; y < bitmap.Height; ++y)
            for (int x = 0; x < bitmap.Width; ++x) {
                var c = bitmap.GetPixel(x, y);
                if (c.R >= 152 && c.R - c.G >= 68 && c.B < 149 && y > bitmap.Height/4) {
                    ++accent;
                    if (y > bitmap.Height*8/10 && x > bitmap.Width*7/10) ++action;
                }
                if (x < bitmap.Width*2/3 && y > bitmap.Height*4/10 && y < bitmap.Height*6/10 &&
                    x>=bitmap.Width*32/608 && y>=bitmap.Height*167/364 && y<bitmap.Height*209/364 &&
                    FieldChannel(c.R,43,opacity) && FieldChannel(c.G,27,opacity) && FieldChannel(c.B,31,opacity)) ++field;
                if (c.R > 158 && c.G > 158 && c.B > 158 && y < bitmap.Height*3/4) ++ink;
            }
        return new []{accent,field,action,ink};
    }
    public static Point ContinuePosition(Bitmap image) {
        int first = image.Height, last = 0, left = image.Width, right = 0;
        for (int y = image.Height/2; y < image.Height-25; ++y) {
            int matches = 0, start = image.Width, end = 0;
            for (int x = image.Width/2; x < image.Width-25; ++x) {
                var c = image.GetPixel(x,y);
                if (c.R >= 140 && c.R > 1.6 * Math.Max(c.G,c.B)) {
                    start = Math.Min(start,x);
                    end = x;
                    ++matches;
                }
            }
            if (matches < 105) continue;
            first = Math.Min(first,y);
            last = y;
            left = Math.Min(left,start);
            right = Math.Max(right,end);
        }
        if (last-first < 22 || last-first > 70 || right-left > 330) return Point.Empty;
        return new Point((left+right)/2,(first+last)/2);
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
# This WebView does not expose a UI Automation subtree on the hosted server.
# Check for the centered mode dialog, then locate its next primary action in
# the actual client pixels. Use real mouse input on the isolated test profile.
function Select-WivreAction([IntPtr]$Window, [System.Drawing.Point]$Origin, [int]$X, [int]$Y) {
    $where = [System.Drawing.Point]::new(($Origin.X + $X),($Origin.Y + $Y))
    if (![WivreWindow]::Bounds($Window).Contains($where) -or ![WivreWindow]::SetCursorPos($where.X,$where.Y)) {
        throw 'Workspace choice is outside the application'
    }
    Start-Sleep -Milliseconds 170
    if ([WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Workspace lost focus before choosing a mode'}
    [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 1350
}
function Open-WivrePersonalWorkspace([IntPtr]$Window, $Origin, $Screen, $Image) {
    $x = [int]($Image.Width / 2 - 150)
    $y = [int]($Image.Height / 2 + 42)
    if ($Image.GetPixel($x,$y).R -lt 200 -or $Image.GetPixel(130,70).R -gt 190) {
        throw 'Expected a centered workspace choice over a dimmed desktop'
    }
    Select-WivreAction $Window $Origin $x $y
    $Screen.CopyFromScreen($Origin,[System.Drawing.Point]::Empty,$Image.Size)
    $action = [WivreWindow]::ContinuePosition($Image)
    if ($action.IsEmpty) {throw 'Device confirmation is not visible'}
    Select-WivreAction $Window $Origin $action.X $action.Y
    $Screen.CopyFromScreen($Origin,[System.Drawing.Point]::Empty,$Image.Size)
    if ($Image.GetPixel(130,70).R -lt 195 -or $Image.GetPixel(316,25).R -lt 195) {
        throw 'Expected the workspace with the modal backdrop removed'
    }
    Write-Output 'PASS selected Personal, confirmed the device and reached the workspace'
}
# The hosted desktop can be narrower than the wide layout. Keep the right
# edge visible and verify the actual client width before sending any input.
function Confirm-WivreWorkspaceWindow([IntPtr]$Window) {
    $original = [WivreWindow]::Bounds($Window)
    $bounds = [System.Drawing.Rectangle]::Empty
    $origin = [System.Drawing.Point]::Empty
    $work = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    if (![WivreWindow]::GetClientRect($Window,[ref]$bounds)) {throw 'Missing workspace bounds'}
    $border = $original.Width - $bounds.Width
    try {
        foreach ($target in 976,1320) {
            $outer = $target + $border
            $left = $work.Right - $outer - 12
            # DefWindowProc limits the default tracking width to the desktop.
            # Suppress WM_WINDOWPOSCHANGING only for off-screen fixture sizing.
            # Pointer input, hit tests and the subsequent drag are unmodified.
            $place = if ($outer -gt $work.Width) { 0x0440 } else { 0x0040 }
            foreach ($ratio in 0.50,0.33) {
                if (![WivreWindow]::SetWindowPos($Window,[IntPtr]::Zero,$left,$original.Y,$outer,$original.Height,$place)) {
                    throw "Could not resize the workspace to $target"
                }
                Start-Sleep -Milliseconds 600
                $origin = [System.Drawing.Point]::Empty
                if (![WivreWindow]::GetClientRect($Window,[ref]$bounds) -or
                    ![WivreWindow]::ClientToScreen($Window,[ref]$origin) -or $bounds.Width -ne $target) {
                    throw "Requested client width $target, got $($bounds.Width), desktop $($work.Width)"
                }
                $x = $origin.X + [int]($target * $ratio)
                $y = $origin.Y + 29
                if (!$work.Contains($x,$y) -or !$work.Contains(($x+48),$y) -or ![WivreWindow]::SetCursorPos($x,$y)) {
                    throw "Requested drag point is outside the desktop at $target x $ratio"
                }
                Start-Sleep -Milliseconds 150
                if ([WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Workspace lost focus before drag'}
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
                if (![WivreWindow]::ClientToScreen($Window,[ref]$after)) {throw 'Window unavailable after drag'}
                $moved = $after.X - $origin.X
                if ($moved -lt 24 -or $moved -gt 56 -or [Math]::Abs($after.Y - $origin.Y) -gt 3) {
                    throw "Window did not follow horizontal drag at width $target, x=$ratio, y=29 (delta $moved)"
                }
                # Finishing a drag can clamp off-screen windows to the system
                # tracking width. Reapply the fixture size before the next click.
                if (![WivreWindow]::SetWindowPos($Window,[IntPtr]::Zero,$left,$original.Y,$outer,$original.Height,$place)) {
                    throw 'Could not restore the workspace after drag'
                }
                Write-Output "PASS workspace width $target, x=$ratio, y=29 moved $moved px"
            }
            Start-Sleep -Milliseconds 300
            $restored = [System.Drawing.Point]::Empty
            if (![WivreWindow]::ClientToScreen($Window,[ref]$restored) -or $restored -ne $origin) {
                throw 'Workspace position did not restore'
            }
            if (![WivreWindow]::GetClientRect($Window,[ref]$bounds) -or $bounds.Width -ne $target) {
                throw "Client width before minimize at $target is $($bounds.Width)"
            }
            # TitleBarHidden has three 46 DIP Windows caption buttons.
            $x = $origin.X + $target - [int](115 * [WivreWindow]::GetDpiForWindow($Window) / 96)
            if (!$work.Contains($x,$y) -or ![WivreWindow]::SetCursorPos($x,$y)) {throw 'Minimize is outside the desktop'}
            Start-Sleep -Milliseconds 180
            if ([WivreWindow]::GetForegroundWindow() -ne $Window) {throw 'Workspace lost focus before minimize'}
            [WivreWindow]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
            [WivreWindow]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
            for ($i=0; $i -lt 20 -and ![WivreWindow]::IsIconic($Window); $i++) {Start-Sleep -Milliseconds 100}
            if (![WivreWindow]::IsIconic($Window)) {throw "Minimize click did not reach its button at width $target"}
            [void][WivreWindow]::ShowWindow($Window,9)
            [void][WivreWindow]::SetForegroundWindow($Window)
            Start-Sleep -Milliseconds 500
            if ([WivreWindow]::IsIconic($Window) -or ![WivreWindow]::IsWindowVisible($Window)) {
                throw "Workspace did not restore at width $target"
            }
            Write-Output "PASS workspace width $target minimized by click and restored"
        }
    } finally {
        if ([WivreWindow]::IsIconic($Window)) { [void][WivreWindow]::ShowWindow($Window,9) }
        [void][WivreWindow]::SetWindowPos($Window,[IntPtr]::Zero,$original.X,$original.Y,$original.Width,$original.Height,0x0040)
    }
}
[void][WivreWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
if ($View -eq 'setup') { & "$PSScriptRoot/installer-backdrop.ps1" }
$limit = [DateTime]::UtcNow.AddSeconds(32)
$placed = [IntPtr]::Zero
$stage = Split-Path $OutputFile -Leaf
$detail = "waiting for first visible window"
$previousWait = ""
$activatedSetup = $false
$placeReference = $false
Write-Output "Inspecting $stage, app=$ApplicationId, view=$View, contrast=$Contrast"
while ([DateTime]::UtcNow -lt $limit) {
    Start-Sleep -Milliseconds 500
    if ($previousWait -ne $detail) {
        Write-Output "Waiting for $stage, $detail"
        $previousWait = $detail
    }
    $process = Get-Process -Id $ApplicationId
    $handle = $process.MainWindowHandle
    $detail = "main=$handle, responding=$($process.Responding)"
    if ($handle -eq [IntPtr]::Zero -or ($View -ne 'setup' -and $process.MainWindowTitle -ne 'Wivre')) {continue}
    if ($View -eq "setup" -and $OutputFile -match '-(browse|running)\.png$') {
        $popup = [WivreWindow]::GetLastActivePopup($handle)
        $detail = "main=$handle, active popup=$popup"
        if ($popup -eq $handle -or [WivreWindow]::GetDlgItem($popup,1) -eq [IntPtr]::Zero) { continue }
        if ($OutputFile.EndsWith("-browse.png") -and ![WivreWindow]::NativeFolder($handle,$popup)) {continue}
        $handle = $popup
    }
    $detail = "placing window=$handle"
    if ($handle -ne $placed) {
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        $width = [Math]::Min($screen.Width - 32, $(if ($View -eq 'launcher') {740} else {1300}))
        $height = [Math]::Min($screen.Height - 32, $(if ($View -eq 'launcher') {560} else {840}))
        [void][WivreWindow]::SetWindowPos($handle, [IntPtr]::Zero, 12, 12, $width, $height, $(if ($View -eq "setup") {0x0041} else {0x0040}))
        if ($View -eq 'setup') {
            $placeReference = $true
            # Leave actions neutral after the previous real click. The
            # separate hover and drag probes position their own pointer.
            [void][WivreWindow]::SetCursorPos(3,3)
        }
        [void][WivreWindow]::SetForegroundWindow($handle)
        $placed = $handle
        continue
    }
    if ([WivreWindow]::GetForegroundWindow() -ne $handle) {
        $detail = "waiting for focus on window=$handle, active popup=$([WivreWindow]::GetLastActivePopup($handle)), visible=$([WivreWindow]::IsWindowVisible($handle))"
        $placeReference = $View -eq 'setup'
        [void][WivreWindow]::SetForegroundWindow($handle)
        if (!$activatedSetup -and $View -eq 'setup' -and $handle -eq $process.MainWindowHandle -and
            [WivreWindow]::GetForegroundWindow() -ne $handle) {
            $activatedSetup = [WivreWindow]::FocusSetupCaption($handle)
            if ($activatedSetup) { Write-Output "Activated $stage with one verified caption click" }
        }
        continue
    }
    $rect = [System.Drawing.Rectangle]::Empty
    $pt = [System.Drawing.Point]::Empty
    if ($placeReference) {
        # Acquiring the foreground reorders a top-level window. Place the
        # reference immediately behind the active owner *after* that change.
        [WivreBackdrop]::Present($process.MainWindowHandle,$handle)
        $placeReference = $false
        continue
    }
    if ($View -eq "setup" -and $OutputFile.EndsWith("-browse.png")) {
        # The Common Item Dialog owns its title, colors, Explorer pane and buttons.
        [WivreWindow]::VerifyPicker($process.MainWindowHandle,$handle)
        $box=[WivreWindow]::Bounds($handle)
        if ($box.Width -lt 320 -or $box.Height -lt 200 -or !$screen.Contains($box)) {
            throw "Windows folder dialog outside the capture area $box"
        }
        [WivreBackdrop]::Require($handle)
        $bitmap=[Drawing.Bitmap]::new($box.Width,$box.Height)
        $graphics=[Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($box.Location,[Drawing.Point]::Empty,$box.Size)
            $bitmap.Save($OutputFile,[Drawing.Imaging.ImageFormat]::Png)
        } finally { $graphics.Dispose(); $bitmap.Dispose() }
        Write-Output "PASS native Windows shell view, select and cancel actions, modal ownership, $box"
        exit 0
    }
    $detail = "waiting for client area of window=$handle"
    if (-not [WivreWindow]::GetClientRect($handle,[ref]$rect) -or -not [WivreWindow]::ClientToScreen($handle,[ref]$pt)) {continue}
    $detail = "client area of window=$handle at $pt, $rect"
    if (($View -ne "setup" -and ($rect.Width -lt 540 -or $rect.Height -lt 400)) -or $rect.Width -lt 330 -or $rect.Height -lt 180 -or $pt.X -lt 0 -or $pt.Y -lt 0) {continue}
    $bitmap = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        if ($View -eq 'setup') { [WivreBackdrop]::Require($handle) }
        $graphics.CopyFromScreen($pt, [System.Drawing.Point]::Empty, $rect.Size)
        if ($View -eq 'setup' -and ($handle -eq $process.MainWindowHandle -or
            [WivreWindow]::Opacity($process.MainWindowHandle) -eq 0)) {
            [WivreBackdrop]::VerifyEnds($bitmap)
        }
        $values = [WivreWindow]::Inspect($bitmap)
        $detail = "$View $($rect.Width)x$($rect.Height) red samples $($values[0])/$($values[1]) black rows $($values[2])"
        $painted = if ($View -eq 'launcher') {$values[0] -ge 240 -and $values[1] -ge 240} else {$values[0] -ge 4}
        if ($View -eq 'setup') {
            $style = [WivreWindow]::FrameStyle($handle,[bool]$Contrast)
        }
        if ($Contrast) {
            if ($View -ne 'setup') { throw 'Expected an installer contrast check' }
            $samples = [WivreWindow]::ContrastSamples($bitmap)
            $detail = "$style, system-palette background, text, fixed colors = $samples"
            $painted = $samples[0] -gt $rect.Width * $rect.Height * .52 -and $samples[1] -gt 150 -and $samples[2] -lt 100
        } elseif ($View -eq 'setup') {
            $samples = [WivreWindow]::SetupSamples($bitmap,$handle)
            $area = $rect.Width * $rect.Height
            $detail = "$style, accent, field, action, ink = $samples, black rows $($values[2])"
            $painted = $samples[0] -gt 80 -and $samples[0] -lt $area * .065 -and $samples[3] -gt 180
            if ($env:WIVRE_VERIFY_CONTROLS -eq '1') {
                $painted = $painted -and $samples[1] -gt $area * .024 -and $samples[2] -gt $area * .013
            }
        }
        $bitmap.Save($OutputFile, [System.Drawing.Imaging.ImageFormat]::Png)
        if ($painted -and ($Contrast -or $values[2] -lt 4)) {
            if ($View -eq "workspace") {
                if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Personal workspace needs an isolated runner'}
                Open-WivrePersonalWorkspace $handle $pt $graphics $bitmap
                $graphics.CopyFromScreen($pt, [System.Drawing.Point]::Empty, $rect.Size)
                $bitmap.Save((Join-Path (Split-Path $OutputFile) 'windows-personal.png'), [System.Drawing.Imaging.ImageFormat]::Png)
                Confirm-WivreWorkspaceWindow $handle
            }
            Write-Output "PASS $detail"
            exit 0
        }
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}
throw "Wivre client did not pass rendering checks for $stage. $detail"
