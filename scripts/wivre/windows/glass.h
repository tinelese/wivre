// The glass is a Windows backdrop. GDI's native edit, IME, list and caret
// stay inside a narrow opaque rectangle, outside the extended DWM margins.
static HMODULE plugin;
static BOOL chinese, contrastMode, motion;
static int dpi;
static HFONT fonts[4];
static HICON mark;
static HWND masthead;

enum { CAPTION_MIN=4910, CAPTION_CLOSE=4911, FRAME_SHOULDER=36 };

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

// DWMWA_SYSTEMBACKDROP_TYPE was added after the MinGW headers used here.
// Keep the OS blur path distinct from a layered window's constant opacity.
enum { DARK_ATTRIBUTE=20, CORNER_ATTRIBUTE=33, BACKDROP_ATTRIBUTE=38,
       NO_MATERIAL=1, DESKTOP_ACRYLIC=3, COMPAT_ALPHA=218, PICKER_RECHECK=WM_APP+72 };
static BOOL transparencyEnabled(void) {
    DWORD enabled=1, size=sizeof(enabled);
    SYSTEM_POWER_STATUS power;
    // Older SDKs named the SystemStatusFlag byte Reserved1.
    if (contrastMode || (GetSystemPowerStatus(&power) && ((const BYTE*)&power)[3]==1)) return FALSE;
    if (RegGetValueW(HKEY_CURRENT_USER,L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
        L"EnableTransparency",RRF_RT_REG_DWORD,NULL,&enabled,&size)==ERROR_SUCCESS && !enabled) return FALSE;
    return TRUE;
}

// The shoulder and the inner bevel use the same continuous curve.
// Exponent phi squared is between a circular arc and a cubic curve,
// with curvature easing to zero where each edge becomes straight.
#define FRAME_ORDER 2.618033989f
static inline float frameDistance(float x,float y) {
    return powf(powf(x,FRAME_ORDER)+powf(y,FRAME_ORDER),1.0f/FRAME_ORDER);
}
static HRGN frameRegion(int width,int height) {
    int radius=min(px(FRAME_SHOULDER),min(width,height)/2);
    HRGN shape=CreateRectRgn(0,radius,width,height-radius);
    HRGN slice=CreateRectRgn(0,0,0,0);
    if (!shape || !slice) goto failed;
    for (int i=0;i<radius;i++) {
        float v=1-(i+.5f)/radius;
        int inset=(int)(radius*(1-powf(1-powf(v,FRAME_ORDER),1.0f/FRAME_ORDER))+.5f);
        for (int side=0;side<2;side++) {
            int y=side ? height-1-i : i;
            if (!SetRectRgn(slice,inset,y,width-inset,y+1) || CombineRgn(shape,shape,slice,RGN_OR)==ERROR)
                goto failed;
        }
    }
    DeleteObject(slice);
    return shape;
failed:
    if (slice) DeleteObject(slice);
    if (shape) DeleteObject(shape);
    return NULL;
}
static void shapeFrame(HWND h) {
    if (GetPropW(h,L"WivreRegion")) return;
    RECT r;
    GetWindowRect(h,&r);
    HRGN shape=frameRegion(r.right-r.left,r.bottom-r.top);
    if (shape && SetWindowRgn(h,shape,FALSE)) {
        flag(h,L"WivreRegion",TRUE); // USER owns the region now.
    } else {
        if (shape) DeleteObject(shape);
        DWORD rounded=2;
        DwmSetWindowAttribute(h,CORNER_ATTRIBUTE,&rounded,sizeof(rounded));
    }
}

// Only native GDI clients require an opaque island. Never protect the
// entire row of an edit: its rounding, gap and Browse all expose glass.
static MARGINS margins(HWND root) {
    HWND field=(HWND)GetPropW(root,L"WivreField");
    if (!field || !IsWindow(field)) return (MARGINS){-1,-1,-1,-1};
    RECT box,r;
    GetClientRect(root,&box);
    GetClientRect(field,&r);
    MapWindowPoints(field,root,(POINT*)&r,2);
    HWND list=(HWND)GetPropW(root,L"WivrePickerList");
    if (list && IsWindow(list)) {
        // The address, tools and list share a single inset column. DWM
        // exposes one rectangular interior per top-level window.
        RECT items;
        GetWindowRect(list,&items);
        MapWindowPoints(NULL,root,(POINT*)&items,2);
        UnionRect(&r,&r,&items);
    }
    return (MARGINS){r.left,box.right-r.right,r.top,box.bottom-r.bottom};
}
static void setTransmission(HWND h,BOOL enable) {
    LONG ex=GetWindowLongW(h,GWL_EXSTYLE);
    if (enable) {
        if (!(ex&WS_EX_LAYERED)) SetWindowLongW(h,GWL_EXSTYLE,ex|WS_EX_LAYERED);
        BYTE opacity=GetPropW(h,L"WivreMasked") ? 0 : COMPAT_ALPHA;
        if (SetLayeredWindowAttributes(h,0,opacity,LWA_ALPHA) &&
            SetPropW(h,L"WivreTransmission",(HANDLE)(UINT_PTR)COMPAT_ALPHA)) return;
    }
    if ((ex&WS_EX_LAYERED) || enable) {
        SetWindowLongW(h,GWL_EXSTYLE,ex&~WS_EX_LAYERED);
        SetWindowPos(h,NULL,0,0,0,0,SWP_FRAMECHANGED|SWP_NOACTIVATE|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER);
    }
    RemovePropW(h,L"WivreTransmission");
    RemovePropW(h,L"WivreMasked");
}

// This is the same-thread modal directory picker only. Never hide the
// NSIS window, transfer focus or change its enabled state. Suppress just
// the owner's contribution to the composition while the picker is visible.
static void restoreOwner(HWND owner) {
    if (!owner || !RemovePropW(owner,L"WivreMasked")) return;
    if (GetPropW(owner,L"WivreTransmission")) setTransmission(owner,TRUE);
    RedrawWindow(owner,NULL,NULL,RDW_INVALIDATE|RDW_ERASE|RDW_FRAME|RDW_ALLCHILDREN);
}
static void pickerTransmission(HWND dlg,BOOL allow) {
    HWND owner=GetWindow(dlg,GW_OWNER);
    if (allow && (HWND)GetPropW(owner,L"WivreChooser")==dlg && !IsWindowEnabled(owner) &&
        GetPropW(owner,L"WivreTransmission")) {
        setTransmission(dlg,TRUE);
        if (GetPropW(dlg,L"WivreTransmission") && SetPropW(owner,L"WivreMasked",dlg) &&
            SetLayeredWindowAttributes(owner,0,0,LWA_ALPHA)) return;
    }
    setTransmission(dlg,FALSE);
    restoreOwner(owner);
}
static void configureFrame(HWND h) {
    BOOL dark=TRUE;
    BOOL allow=transparencyEnabled();
    // On Server a successful attribute request may still yield an opaque
    // grey surface. Use the supported compositor opacity path there.
    BOOL request=allow && !IsWindowsServer() && !GetSystemMetrics(SM_REMOTESESSION);
    if (!allow || request) setTransmission(h,FALSE);
    MARGINS extend=margins(h);
    DWORD kind=DESKTOP_ACRYLIC;
    DwmSetWindowAttribute(h,DARK_ATTRIBUTE,&dark,sizeof(dark));
    BOOL glass=request && SUCCEEDED(DwmSetWindowAttribute(h,BACKDROP_ATTRIBUTE,&kind,sizeof(kind))) &&
               SUCCEEDED(DwmExtendFrameIntoClientArea(h,&extend));
    if (!glass) {
        MARGINS none={0};
        kind=NO_MATERIAL;
        DwmExtendFrameIntoClientArea(h,&none);
        DwmSetWindowAttribute(h,BACKDROP_ATTRIBUTE,&kind,sizeof(kind));
        if (!GetPropW(h,L"WivrePicker")) setTransmission(h,allow && GetPropW(h,L"WivreMain"));
    }
    if (GetPropW(h,L"WivrePicker")) pickerTransmission(h,allow && !glass);
    // Theme changes may reach an owned dialog before its owner. Reconcile
    // once after both transitions, never by a timer or activation polling.
    HWND picker=(HWND)GetPropW(h,L"WivreChooser");
    if (picker && IsWindow(picker)) PostMessageW(picker,PICKER_RECHECK,0,0);
    flag(h,L"WivreAcrylic",glass);
    shapeFrame(h);
}
static void nativeField(HWND window,HWND field) {
    if (field) SetPropW(window,L"WivreField",field);
    else RemovePropW(window,L"WivreField");
    configureFrame(window);
    RedrawWindow(window,NULL,NULL,RDW_ERASE|RDW_FRAME|RDW_INVALIDATE|RDW_ALLCHILDREN);
}
static RECT workingArea(HWND h) {
    MONITORINFO monitor={.cbSize=sizeof(monitor)};
    if (!GetMonitorInfoW(MonitorFromWindow(h,MONITOR_DEFAULTTONEAREST),&monitor))
        SystemParametersInfoW(SPI_GETWORKAREA,0,&monitor.rcWork,0);
    return monitor.rcWork;
}
static void dialogFrame(HWND dlg,int width,int height) {
    HWND owner=GetParent(dlg);
    RECT r,work=workingArea(owner);
    GetWindowRect(owner,&r);
    int x=max(work.left,min(work.right-px(width),(r.left+r.right-px(width))/2));
    int y=max(work.top,min(work.bottom-px(height),(r.top+r.bottom-px(height))/2));
    SetWindowPos(dlg,HWND_TOP,x,y,px(width),px(height),SWP_NOACTIVATE);
    shapeFrame(dlg);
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
#include "molten.h"

static void paintSurface(HWND h,HDC dc,HPAINTBUFFER buffer) {
    RECT r;
    GetClientRect(h,&r);
    HWND root=GetAncestor(h,GA_ROOT);
    int part=GetDlgCtrlID(h)==FLOW_PANEL && h!=root ? GLASS_CURRENT : GLASS_FACE;
    if (!glassPixels(h,buffer,part,0)) {
        FillRect(dc,&r,contrastMode ? fieldMaterial(dc) : brush(dc,BASE));
        if (buffer) BufferedPaintSetAlpha(buffer,NULL,255);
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
    HPAINTBUFFER buffer=!contrastMode ?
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

static BOOL canClose(HWND h) {
    return !GetPropW(h,L"WivreProgress") || IsWindowEnabled(GetDlgItem(h,IDCANCEL));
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
        case WM_POWERBROADCAST: case WM_DISPLAYCHANGE:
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
        case WM_CLOSE:
            if (!canClose(h)) return 0;
            if (GetPropW(h,L"WivreComplete")) {
                // MUI disables Cancel once the install has succeeded. Let
                // Finish commit shortcut choices without launching the app
                // when the user explicitly closes the installer.
                HWND launch=(HWND)GetPropW(h,L"WivreLaunchCheck");
                if (launch && IsChild(h,launch)) SendMessage(launch,BM_SETCHECK,BST_UNCHECKED,0);
                PostMessageW(GetDlgItem(h,IDOK),BM_CLICK,0,0);
                return 0;
            }
            break;
        case WM_SYSCOMMAND:
            if ((w&0xfff0)==SC_CLOSE && !canClose(h)) return 0;
            break;
        case WM_COMMAND:
            if (LOWORD(w)==CAPTION_MIN && HIWORD(w)==BN_CLICKED) {
                PostMessageW(h,WM_SYSCOMMAND,SC_MINIMIZE,0);
                return 0;
            }
            if (LOWORD(w)==CAPTION_CLOSE && HIWORD(w)==BN_CLICKED) {
                if (canClose(h)) PostMessageW(h,WM_CLOSE,0,0);
                return 0;
            }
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
