// Every child samples the same refracted background in window coordinates.
// A static backdrop does not need a timer, WebView or a GPU.
static HBRUSH sheet;
static HMODULE plugin;
static BOOL chinese;
static int dpi;
static HFONT fonts[4];
static HWND masthead;
static int px(int n) { return MulDiv(n,dpi,96); }
static const WCHAR *tr(const WCHAR *en,const WCHAR *zh) { return chinese ? zh : en; }

static void initFonts(HWND root, RECT work) {
    NONCLIENTMETRICSW ui = { .cbSize = sizeof(ui) };
    LOGFONTW message = {0};
    if (SystemParametersInfoW(SPI_GETNONCLIENTMETRICS,sizeof(ui),&ui,0)) message = ui.lfMessageFont;
    else GetObjectW(GetStockObject(DEFAULT_GUI_FONT),sizeof(message),&message);
    DWORD factor = 100, bytes = sizeof(factor);
    if (RegGetValueW(HKEY_CURRENT_USER,L"Software\\Microsoft\\Accessibility",L"TextScaleFactor",
        RRF_RT_REG_DWORD,NULL,&factor,&bytes) != ERROR_SUCCESS) factor = 100;
    int screen = scale(root,96);
    int preferred = max(MulDiv(abs(message.lfHeight),96,12),MulDiv(screen,min(225,max(100,(int)factor)),100));
    dpi = min(preferred, min((work.right-work.left)*96/636,(work.bottom-work.top)*96/448));
    int sizes[] = {14,15,20,36};
    for (int i=0;i<4;i++) {
        LOGFONTW f=message;
        f.lfHeight=-px(sizes[i]);
        if (i) f.lfWeight=max(f.lfWeight,i==3?FW_BOLD:FW_SEMIBOLD);
        fonts[i]=CreateFontIndirectW(&f);
    }
}

static BOOL initGlass(HWND root) {
    HBITMAP art = LoadBitmapW(plugin,MAKEINTRESOURCEW(101));
    if (!art) return FALSE;
    HDC dc=GetDC(root), src=CreateCompatibleDC(dc), dest=CreateCompatibleDC(dc);
    HBITMAP scaled=CreateCompatibleBitmap(dc,px(620),px(432));
    HGDIOBJ a=SelectObject(src,art), b=SelectObject(dest,scaled);
    SetStretchBltMode(dest,HALFTONE);
    SetBrushOrgEx(dest,0,0,NULL);
    StretchBlt(dest,0,0,px(620),px(432),src,0,0,1240,864,SRCCOPY);
    SelectObject(src,a);
    SelectObject(dest,b);
    sheet=CreatePatternBrush(scaled);
    DeleteObject(art);
    DeleteObject(scaled);
    DeleteDC(src);
    DeleteDC(dest);
    ReleaseDC(root,dc);
    return sheet!=NULL;
}

static HBRUSH material(HWND h,HDC dc) {
    POINT pt={0};
    MapWindowPoints(h,GetAncestor(h,GA_ROOT),&pt,1);
    SetBrushOrgEx(dc,-pt.x,-pt.y,NULL);
    SetTextColor(dc,INK);
    SetBkMode(dc,TRANSPARENT);
    return sheet;
}

static void backdrop(HWND h,HDC dc) {
    RECT r;
    GetClientRect(h,&r);
    FillRect(dc,&r,material(h,dc));
}

// The rounded border and the highlight both respond to focus and pressure.
static void pill(HWND h,HDC dc,RECT r,COLORREF fill,COLORREF edge,BOOL main) {
    int radius=min(r.bottom-r.top,px(32));
    HRGN region=CreateRoundRectRgn(r.left,r.top,r.right+1,r.bottom+1,radius,radius);
    int saved=SaveDC(dc);
    ExtSelectClipRgn(dc,region,RGN_AND);
    for (int y=r.top;y<r.bottom;y++) {
        int u=100*(y-r.top)/max(1,r.bottom-r.top);
        int shine=main ? 28-u/2 : 13-u/5;
        if (u<6) shine+=20;
        if (u>93) shine+=9;
        int red=GetRValue(fill)+shine, green=GetGValue(fill)+shine, blue=GetBValue(fill)+shine;
        SetDCBrushColor(dc,RGB(max(0,min(255,red)),max(0,min(255,green)),max(0,min(255,blue))));
        RECT stripe={r.left,y,r.right,y+1};
        FillRect(dc,&stripe,GetStockObject(DC_BRUSH));
    }
    RestoreDC(dc,saved);
    SetDCBrushColor(dc,edge);
    FrameRgn(dc,region,GetStockObject(DC_BRUSH),max(1,px(1)),max(1,px(1)));
    DeleteObject(region);
}

static void chooseFolder(HWND page);

static LRESULT CALLBACK glassPage(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) {
        RemoveWindowSubclass(h,glassPage,key);
    } else if (!high_contrast()) {
        switch (msg) {
        case WM_ERASEBKGND:
            backdrop(h,(HDC)w);
            return TRUE;
        case WM_CTLCOLORDLG: case WM_CTLCOLORSTATIC: case WM_CTLCOLORBTN:
            return (LRESULT)material((HWND)l,(HDC)w);
        case WM_COMMAND:
            if (ref==1 && LOWORD(w)==1001 && HIWORD(w)==BN_CLICKED) {
                chooseFolder(h);
                return 0;
            }
            break;
        }
    }
    return DefSubclassProc(h,msg,w,l);
}
