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

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern IntPtr GetLastActivePopup(IntPtr h);
    [DllImport("user32.dll")] private static extern IntPtr GetDlgItem(IntPtr h,int id);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr h,int msg,IntPtr w,IntPtr l);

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
            if (!SetWindowPos(plane,root,work.X,work.Y,work.Width,work.Height,0x0050))
                throw new InvalidOperationException("Cannot place the reference surface");
            board.Refresh();
        });
    }
    // Refuse to save pixels if another window could show through the
    // installer. The material probe owns a different, temporary test plate.
    public static void Require(IntPtr target) { RequirePlate(target,plane); }
    // Arm the screen sampler before sending BM_CLICK. The first frames
    // previously went by during PowerShell dispatch, popup discovery and
    // bitmap setup. Every value comes from an unmodified screen sample.
    public static int[] ObservePicker(IntPtr root,IntPtr browse,int[] elapsed,string path) {
        Require(root);
        var clock=System.Diagnostics.Stopwatch.StartNew();
        if (GetForegroundWindow()!=root || !PostMessage(browse,245,IntPtr.Zero,IntPtr.Zero))
            throw new InvalidOperationException("Cannot open the folder picker");
        IntPtr popup,title;
        do {
            popup=GetLastActivePopup(root);
            title=popup==root ? IntPtr.Zero : GetDlgItem(popup,4901);
            if (title!=IntPtr.Zero && IsWindowVisible(title) && GetForegroundWindow()==popup) break;
            if (clock.ElapsedMilliseconds>=3000) throw new TimeoutException("No active folder title");
            Thread.Sleep(1);
        } while (true);
        Rectangle box=WindowRect(title);
        if (!WindowRect(popup).Contains(box)) throw new InvalidOperationException("Folder title outside picker");
        box.Width=(int)Math.Round(box.Width*.4);
        var peaks=new int[elapsed.Length];
        using (var sheet=new Bitmap(box.Width,box.Height*elapsed.Length)) {
            using (var graphics=Graphics.FromImage(sheet)) {
                for (int i=0;i<elapsed.Length;++i) {
                    if (GetForegroundWindow()!=popup || WindowRect(title).Location!=box.Location)
                        throw new InvalidOperationException("Folder moved during entrance");
                    Require(popup);
                    graphics.CopyFromScreen(box.Location,new Point(0,i*box.Height),box.Size);
                    elapsed[i]=(int)clock.ElapsedMilliseconds;
                    if (i+1<elapsed.Length) Thread.Sleep(i<elapsed.Length-10 ? 4 : 35);
                }
            }
            sheet.Save(path,System.Drawing.Imaging.ImageFormat.Png);
            for (int i=0;i<peaks.Length;++i)
                for (int y=0;y<box.Height;y+=2)
                    for (int x=0;x<box.Width;x+=2)
                        peaks[i]=Math.Max(peaks[i],(int)sheet.GetPixel(x,i*box.Height+y).G);
        }
        return peaks;
    }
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
        IntPtr next=GetWindow(target,2);
        for (int i=0;i<256 && next!=IntPtr.Zero;++i) {
            if (next==plate) return;
            if (next!=owner && IsWindowVisible(next) && !IsIconic(next) && bounds.IntersectsWith(WindowRect(next)))
                throw new InvalidOperationException("An unrelated window entered the installer capture");
            next=GetWindow(next,2);
        }
        throw new InvalidOperationException("Missing installer reference surface");
    }
}
'@
