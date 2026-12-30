// The glass is a Windows backdrop. GDI's native edit, IME, list and caret
// stay inside a narrow opaque rectangle, outside the extended DWM margins.
static HMODULE plugin;
static BOOL chinese, contrastMode, motion;
static int dpi;
static HFONT fonts[4];
static HICON mark;
static HWND masthead;

enum {
    WIDTH = 608, HEIGHT = 364, PAD = 32, CONTENT = WIDTH - 2 * PAD,
    BODY = 88, LINE = 278, ACTION_Y = 302, ACTION_HEIGHT = 38,
    PRIMARY_X = 432, SECONDARY_X = 316
};
enum { MESSAGE, COMMAND, HEADING, BRAND };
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
    dpi = min(preferred, min((work.right-work.left)*96/(WIDTH+24),(work.bottom-work.top)*96/(HEIGHT+24)));
    int sizes[] = {14,14,24,17};
    for (int i=0;i<4;i++) {
        LOGFONTW f=message;
        f.lfHeight=-px(sizes[i]);
        if (i) f.lfWeight=max(f.lfWeight,FW_SEMIBOLD);
        fonts[i]=CreateFontIndirectW(&f);
    }
    mark=LoadImageW(plugin,MAKEINTRESOURCEW(101),IMAGE_ICON,px(40),px(40),LR_DEFAULTCOLOR);
}

static void flag(HWND h,const WCHAR *name,BOOL set) {
    if (set) SetPropW(h,name,(HANDLE)1);
    else RemovePropW(h,name);
}
static void readAppearance(HWND root) {
    BOOL animate=FALSE;
    contrastMode=high_contrast();
    motion=!contrastMode && SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animate,0) && animate;
    flag(root,L"WivreMotion",motion);
    flag(root,L"WivreContrast",contrastMode);
}

// Numeric constants keep the x86 NSIS plug-in buildable on older MinGW SDKs.
enum { DARK_ATTRIBUTE=20, CORNER_ATTRIBUTE=33, BACKDROP_ATTRIBUTE=38,
       ROUND_FRAME=2, NO_MATERIAL=1, DESKTOP_ACRYLIC=3 };
static BOOL transparencyEnabled(void) {
    DWORD enabled=1, size=sizeof(enabled);
    // Server can accept the attribute, yet draw an opaque grey rectangle
    // behind the entire clipped window. Use the solid rounded surface there.
    if (contrastMode || IsWindowsServer() || GetSystemMetrics(SM_REMOTESESSION)) return FALSE;
    if (RegGetValueW(HKEY_CURRENT_USER,L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
        L"EnableTransparency",RRF_RT_REG_DWORD,NULL,&enabled,&size)==ERROR_SUCCESS && !enabled) return FALSE;
    return TRUE;
}

static MARGINS margins(HWND h) {
    DWORD band=(DWORD)(ULONG_PTR)GetPropW(h,L"WivreNativeRows");
    if (!band) return (MARGINS){-1,-1,-1,-1};
    // Use the actual pixels occupied by native controls, also at fractional DPI.
    return (MARGINS){px(PAD),px(WIDTH)-px(PAD)-px(CONTENT),LOWORD(band),px(HEIGHT)-HIWORD(band)};
}
static void configureFrame(HWND h) {
    BOOL dark=TRUE;
    DWORD kind=DESKTOP_ACRYLIC,corner=ROUND_FRAME;
    MARGINS extend=margins(h);
    // Clear any previous solid-mode clipping before requesting DWM corners.
    // DwmIsCompositionEnabled can report false based on the NSIS manifest.
    // The compositor calls below test the actual capabilities instead.
    BOOL request=transparencyEnabled();
    if (request && GetPropW(h,L"WivreRegion")) {
        if (SetWindowRgn(h,NULL,FALSE)) RemovePropW(h,L"WivreRegion");
        else request=FALSE;
    }
    BOOL glass=request &&
        SUCCEEDED(DwmSetWindowAttribute(h,CORNER_ATTRIBUTE,&corner,sizeof(corner))) &&
        SUCCEEDED(DwmSetWindowAttribute(h,DARK_ATTRIBUTE,&dark,sizeof(dark))) &&
        SUCCEEDED(DwmSetWindowAttribute(h,BACKDROP_ATTRIBUTE,&kind,sizeof(kind))) &&
        SUCCEEDED(DwmExtendFrameIntoClientArea(h,&extend));
    if (!glass) {
        MARGINS none={0};
        kind=NO_MATERIAL;
        DwmExtendFrameIntoClientArea(h,&none);
        DwmSetWindowAttribute(h,BACKDROP_ATTRIBUTE,&kind,sizeof(kind));
        if (!GetPropW(h,L"WivreRegion")) {
            HRGN shape=CreateRoundRectRgn(0,0,px(WIDTH)+1,px(HEIGHT)+1,px(26),px(26));
            if (shape && !SetWindowRgn(h,shape,TRUE)) DeleteObject(shape);
            else if (shape) flag(h,L"WivreRegion",TRUE);
        }
    }
    flag(h,L"WivreAcrylic",glass);
}
static void nativeRows(HWND window,int top,int height) {
    if (height) SetPropW(window,L"WivreNativeRows",(HANDLE)(UINT_PTR)MAKELONG(top,top+height));
    else RemovePropW(window,L"WivreNativeRows");
    configureFrame(window);
    InvalidateRect(window,NULL,TRUE);
}
static void dialogFrame(HWND dlg,int top,int height) {
    RECT r;
    GetWindowRect(GetParent(dlg),&r);
    SetWindowPos(dlg,HWND_TOP,r.left,r.top,px(WIDTH),px(HEIGHT),SWP_NOACTIVATE);
    nativeRows(dlg,top,height);
}

static HBRUSH brush(HDC dc,COLORREF color) {
    SetDCBrushColor(dc,color);
    return (HBRUSH)GetStockObject(DC_BRUSH);
}
static HBRUSH fieldMaterial(HDC dc) {
    COLORREF bg=contrastMode ? GetSysColor(COLOR_WINDOW) : PANEL;
    SetBkColor(dc,bg);
    SetTextColor(dc,contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : INK);
    return brush(dc,bg);
}
static HBRUSH material(HWND h,HDC dc) {
    if (contrastMode) return fieldMaterial(dc);
    SetTextColor(dc,INK);
    SetBkMode(dc,TRANSPARENT);
    // In an extended DWM frame a cleared GDI pixel is transparent.
    // The normal paint path applies the translucent tint in a 32-bit buffer.
    if (GetPropW(GetAncestor(h,GA_ROOT),L"WivreAcrylic")) return (HBRUSH)GetStockObject(BLACK_BRUSH);
    return brush(dc,BASE);
}
static void paintSurface(HWND h,HDC dc,HPAINTBUFFER buffer) {
    RECT r;
    GetClientRect(h,&r);
    HWND root=GetAncestor(h,GA_ROOT);
    BOOL glass=GetPropW(root,L"WivreAcrylic")!=NULL;
    if (glass && buffer) {
        // A premultiplied graphite tint keeps muted text legible even over
        // a bright desktop. Leave the blur and its imagery entirely to DWM.
        FillRect(dc,&r,brush(dc,RGB(7,9,12)));
        BufferedPaintSetAlpha(buffer,NULL,112);
    } else FillRect(dc,&r,material(h,dc));
    if (glass && GetPropW(root,L"WivreNativeRows")) {
        MARGINS m=margins(root);
        RECT band={m.cxLeftWidth,m.cyTopHeight,px(WIDTH)-m.cxRightWidth,px(HEIGHT)-m.cyBottomHeight};
        MapWindowPoints(root,h,(POINT*)&band,2);
        if (IntersectRect(&band,&r,&band)) {
            FillRect(dc,&band,brush(dc,BASE));
            if (buffer) BufferedPaintSetAlpha(buffer,&band,255);
        }
    }
    if (h==root && !GetPropW(h,L"WivrePicker")) {
        RECT rule={px(PAD),px(LINE),px(PAD)+px(CONTENT),px(LINE)+1};
        FillRect(dc,&rule,brush(dc,contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : EDGE));
        if (buffer) BufferedPaintSetAlpha(buffer,&rule,255);
    }
}
static void backdrop(HWND h,HDC dc) {
    RECT r;
    GetClientRect(h,&r);
    HDC surface=NULL;
    HPAINTBUFFER buffer=GetPropW(GetAncestor(h,GA_ROOT),L"WivreAcrylic") ?
        BeginBufferedPaint(dc,&r,BPBF_TOPDOWNDIB,NULL,&surface) : NULL;
    paintSurface(h,buffer ? surface : dc,buffer);
    if (buffer) EndBufferedPaint(buffer,TRUE);
}

static void logColors(HWND list) {
    COLORREF bg=contrastMode ? GetSysColor(COLOR_WINDOW) : PANEL;
    SetWindowTheme(list,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
    ListView_SetBkColor(list,bg);
    ListView_SetTextBkColor(list,bg);
    ListView_SetTextColor(list,contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : INK);
}

static BOOL CALLBACK refreshChild(HWND h,LPARAM data) {
    WCHAR cls[32];
    if (!GetClassNameW(h,cls,ARRAYSIZE(cls))) return TRUE;
    if (!lstrcmpiW(cls,WC_LISTVIEWW)) logColors(h);
    if (!lstrcmpiW(cls,L"LISTBOX")) SetWindowTheme(h,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
    return TRUE;
}
static void updateAppearance(HWND root,HWND window) {
    readAppearance(root);
    configureFrame(window);
    EnumChildWindows(window,refreshChild,0);
    RedrawWindow(window,NULL,NULL,RDW_ERASE|RDW_INVALIDATE|RDW_FRAME|RDW_ALLCHILDREN);
}

static void chooseFolder(HWND page);
static void showLog(HWND page, BOOL visible);
static LRESULT CALLBACK glassPage(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) {
        RemoveWindowSubclass(h,glassPage,key);
        if (GetAncestor(h,GA_ROOT)==h) {
            if (mark) DestroyIcon(mark);
            for (int i=0;i<4;i++) DeleteObject(fonts[i]);
            BufferedPaintUnInit();
        }
    } else {
        switch (msg) {
        case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE: case WM_DWMCOMPOSITIONCHANGED:
            if (GetAncestor(h,GA_ROOT)==h) updateAppearance(h,h);
            break;
        case WM_ERASEBKGND:
            backdrop(h,(HDC)w);
            return TRUE;
        case WM_CTLCOLOREDIT:
            return (LRESULT)fieldMaterial((HDC)w);
        case WM_CTLCOLORDLG: case WM_CTLCOLORSTATIC: case WM_CTLCOLORBTN:
            if (GetDlgCtrlID((HWND)l)==4903) return (LRESULT)fieldMaterial((HDC)w);
            return (LRESULT)material((HWND)l,(HDC)w);
        case WM_COMMAND:
            if (ref==2 && LOWORD(w)==1027 && HIWORD(w)==BN_CLICKED) {
                BOOL visible=IsWindowVisible(GetDlgItem(h,1016));
                if (!visible) DefSubclassProc(h,msg,w,l);
                showLog(h,!visible);
                SetFocus(GetDlgItem(h,1027));
                return 0;
            }
            if (ref==1 && LOWORD(w)==1001 && HIWORD(w)==BN_CLICKED) {
                chooseFolder(h);
                return 0;
            }
            break;
        }
    }
    return DefSubclassProc(h,msg,w,l);
}
