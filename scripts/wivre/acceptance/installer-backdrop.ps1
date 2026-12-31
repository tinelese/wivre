# Put an actual, unlabelled window behind the installer process. It stays
# behind the owner (not between the owner and a modal), including during
# drag, minimize/restore and the 120-frame recording. The two solid ends
# and their gentle transition are painted before the OS composites setup.
if ('WivreBackdrop' -as [type]) {return}
Add-Type -ReferencedAssemblies System.Drawing,System.Windows.Forms -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public sealed class WivreBackdrop : Form {
    private static readonly ManualResetEvent ready=new ManualResetEvent(false);
    private static WivreBackdrop board;
    private static Exception startup;
    private static IntPtr plane;
    private static IntPtr owner;
    private int span;
    private static readonly Color Dark=Color.FromArgb(29,46,67);
    private static readonly Color Light=Color.FromArgb(223,232,242);
    [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr h,uint command);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h,out Rectangle rect);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);

    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern IntPtr GetProp(IntPtr parent,string key);
    public static IntPtr Behind(IntPtr root) {
        IntPtr glass=GetProp(root,"WivreBlurSurface");
        if (glass==IntPtr.Zero) return root;
        if (!IsWindowVisible(glass) || WindowRect(glass)!=WindowRect(root) || GetWindow(root,2)!=glass)
            throw new InvalidOperationException("Windows Composition layer detached from the installer");
        return glass;
    }
    private WivreBackdrop() {
        FormBorderStyle=FormBorderStyle.None;
        ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual;
        Enabled=false;
        AutoScaleMode=AutoScaleMode.None;
        DoubleBuffered=true;
    }
    protected override bool ShowWithoutActivation {get {return true;}}
    protected override CreateParams CreateParams {
        get {
            var p=base.CreateParams;
            p.ExStyle|=0x08000080; // WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW
            return p;
        }
    }
    protected override void OnPaintBackground(PaintEventArgs e) {
        int left=44+span/6,right=44+span*5/6;
        e.Graphics.Clear(Dark);
        if (right<=left) return;
        // Reflect the edge pixel rather than tiling the far (bright) stop
        // onto the first (dark) column at fractional device coordinates.
        using (var transition=new LinearGradientBrush(new Point(left,0),new Point(right,0),Dark,Light)) {
            transition.WrapMode=WrapMode.TileFlipX;
            e.Graphics.FillRectangle(transition,left,0,right-left,ClientSize.Height);
        }
        using (var bright=new SolidBrush(Light))
            e.Graphics.FillRectangle(bright,right,0,Math.Max(0,ClientSize.Width-right),ClientSize.Height);
    }

    private static Rectangle WindowRect(IntPtr h) {
        Rectangle r;
        if (!GetWindowRect(h,out r)) throw new InvalidOperationException("Cannot locate reference surface");
        return Rectangle.FromLTRB(r.X,r.Y,r.Width,r.Height);
    }
    private static void Run() {
        try {
            SetThreadDpiAwarenessContext(new IntPtr(-4));
            using (var surface=new WivreBackdrop()) {
                board=surface;
                plane=surface.Handle;
                ready.Set();
                Application.Run();
            }
        } catch (Exception ex) {startup=ex;ready.Set();}
    }
    public static void Present(IntPtr root,IntPtr target) {
        if (board==null) {
            var thread=new Thread(Run);
            thread.IsBackground=true;
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            if (!ready.WaitOne(5000)) throw new TimeoutException("No reference surface thread");
        }
        if (startup!=null) throw new InvalidOperationException("Reference surface unavailable",startup);
        owner=root;
        var work=Rectangle.Inflate(Screen.FromHandle(target).Bounds,32,32);
        int width=WindowRect(root).Width;
        board.Invoke((Action)delegate {
            board.span=width;
            board.Bounds=work;
            if (!board.Visible) board.Show();
            // Preserve focus, activation and the entire owned popup chain.
            if (!SetWindowPos(plane,Behind(root),work.X,work.Y,work.Width,work.Height,0x0050))
                throw new InvalidOperationException("Cannot place the reference surface");
            board.Refresh();
        });
    }
    // Refuse to save pixels if another window could show through the
    // installer. The material probe owns a different, temporary test plate.
    public static void Require(IntPtr target) { RequirePlate(target,plane); }
    public static void VerifyEnds(Bitmap image) {
        // This is a read-only foreground observation. Allow for the OS
        // window shadow, but require the two real, differently lit ends.
        foreach (int y in new []{1,image.Height-2}) {
            Color dark=image.GetPixel(1,y),light=image.GetPixel(image.Width-2,y);
            if (dark.R>45 || dark.B-dark.R<18 || light.R<135 || light.B-light.R<6 ||
                light.G-dark.G<90) throw new InvalidOperationException("The reference surface is not visible at both ends");
        }
    }
    public static void RequirePlate(IntPtr target,IntPtr plate) {
        Rectangle bounds=WindowRect(target);
        if (!IsWindowVisible(plate) || !WindowRect(plate).Contains(bounds))
            throw new InvalidOperationException("Reference surface does not cover the capture");
        IntPtr last=Behind(owner);
        IntPtr next=GetWindow(target,2);
        for (int i=0;i<256 && next!=IntPtr.Zero;++i) {
            if (next==plate) return;
            if (next!=owner && next!=last && IsWindowVisible(next) && !IsIconic(next) && bounds.IntersectsWith(WindowRect(next)))
                throw new InvalidOperationException("An unrelated window entered the installer capture");
            next=GetWindow(next,2);
        }
        throw new InvalidOperationException("Missing installer reference surface");
    }
}
'@
