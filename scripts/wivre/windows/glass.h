#include <math.h>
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

// Keep the same controls, tab order and dialog ownership in contrast
// themes. Use the system palette for every page, including live changes.
static void readAppearance(HWND root) {
    BOOL animate=FALSE;
    contrastMode=high_contrast();
    followPointer=!contrastMode && SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animate,0) && animate;
    if (followPointer) SetPropW(root,L"WivreMotion",(HANDLE)1);
    else RemovePropW(root,L"WivreMotion");
    if (contrastMode) SetPropW(root,L"WivreContrast",(HANDLE)1);
    else RemovePropW(root,L"WivreContrast");
}

static void logColors(HWND list) {
    COLORREF bg=contrastMode ? GetSysColor(COLOR_WINDOW) : PANEL;
    SetWindowTheme(list,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
    ListView_SetBkColor(list,bg);
    ListView_SetTextBkColor(list,bg);
    ListView_SetTextColor(list,contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : INK);
}

static BOOL CALLBACK refreshChild(HWND h,LPARAM data) {
    RemovePropW(h,L"WivreHover");
    RemovePropW(h,L"WivreLight");
    WCHAR cls[32];
    if (!GetClassNameW(h,cls,ARRAYSIZE(cls))) return TRUE;
    if (!lstrcmpiW(cls,WC_LISTVIEWW)) logColors(h);
    if (!lstrcmpiW(cls,L"LISTBOX")) SetWindowTheme(h,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
    return TRUE;
}

static void updateAppearance(HWND root,HWND window) {
    readAppearance(root);
    EnumChildWindows(window,refreshChild,0);
    RedrawWindow(window,NULL,NULL,RDW_ERASE|RDW_INVALIDATE|RDW_FRAME|RDW_ALLCHILDREN);
}

static HBRUSH fieldMaterial(HDC dc) {
    COLORREF bg=contrastMode ? GetSysColor(COLOR_WINDOW) : PANEL;
    SetBkColor(dc,bg);
    SetTextColor(dc,contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : INK);
    SetDCBrushColor(dc,bg);
    return (HBRUSH)GetStockObject(DC_BRUSH);
}

static HBRUSH material(HWND h,HDC dc) {
    if (contrastMode) {
        SetTextColor(dc,GetSysColor(COLOR_WINDOWTEXT));
        SetBkColor(dc,GetSysColor(COLOR_WINDOW));
        return GetSysColorBrush(COLOR_WINDOW);
    }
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

// The badge sits on a glass lens in the top-right corner of the header.
// Sample the installed artwork in memory. No desktop capture or idle work.
static RECT badgeRect(void) {
    RECT r={px(450),px(14),px(584),px(144)};
    return r;
}

static BOOL lightBadge(HWND h,HDC dc,RECT r) {
    POINT pt;
    if (!GetCursorPos(&pt) || !ScreenToClient(h,&pt)) return FALSE;
    int width=r.right-r.left, height=r.bottom-r.top;
    BITMAPINFO info={0};
    info.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth=width;
    info.bmiHeader.biHeight=-height;
    info.bmiHeader.biPlanes=1;
    info.bmiHeader.biBitCount=32;
    BYTE *data=NULL;
    HDC temp=CreateCompatibleDC(dc);
    if (!temp) return FALSE;
    HBITMAP frame=CreateDIBSection(dc,&info,DIB_RGB_COLORS,(void**)&data,NULL,0);
    if (!frame) { DeleteDC(temp); return FALSE; }
    HGDIOBJ previous=SelectObject(temp,frame);
    RECT local={0,0,width,height};
    SetBrushOrgEx(temp,-r.left,-r.top,NULL);
    FillRect(temp,&local,sheet);
    GdiFlush();
    const double u=max(-1.,min(1.,(pt.x-px(517))/(double)px(154)));
    const double v=max(-1.,min(1.,(pt.y-px(79))/(double)px(82)));
    for (int y=0;y<height;y++) {
        double dy=(y+.5)*130./height-65.;
        for (int x=0;x<width;x++) {
            double dx=(x+.5)*134./width-67.;
            double a=max(0.,fabs(dx)-24.), b=max(0.,fabs(dy)-22.);
            double depth=43.-sqrt(a*a+b*b);
            if (depth<0.) continue;
            double sx=(dx-65.*u)/41., sy=(dy-65.*v)/41.;
            double spot=1./(1.+sx*sx+sy*sy);
            double fringe=(dx+dy*.42-u*45.-v*21.)/14.;
            double light=spot*(15.+100./(1.+depth*depth*.12)) +
                (9.+18./(1.+depth))/(1.+fringe*fringe);
            BYTE *pixel=data+4*(y*width+x);
            for (int c=0;c<3;c++) pixel[c]=(BYTE)min(255.,pixel[c]+light*(.83+c*.085));
        }
    }
    BOOL ok=BitBlt(dc,r.left,r.top,width,height,temp,0,0,SRCCOPY);
    SelectObject(temp,previous);
    DeleteObject(frame);
    DeleteDC(temp);
    return ok;
}

// Shade the rim and refract a sample of the underlying light. Blend the
// silhouette at device resolution to avoid the stepped edge of RoundRect.
static void glassRect(HWND h,HDC dc,RECT r,COLORREF fill,COLORREF edge,BOOL main,BOOL field) {
    const int width=r.right-r.left, height=r.bottom-r.top;
    if (width<=0 || height<=0) return;
    BITMAPINFO info={0};
    info.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth=width;
    info.bmiHeader.biHeight=-height;
    info.bmiHeader.biPlanes=1;
    info.bmiHeader.biBitCount=32;
    BYTE *data=NULL;
    HBITMAP frame=CreateDIBSection(dc,&info,DIB_RGB_COLORS,(void**)&data,NULL,0);
    if (!frame) return;
    HDC temp=CreateCompatibleDC(dc);
    if (!temp) { DeleteObject(frame); return; }
    HGDIOBJ previous=SelectObject(temp,frame);
    if (field) {
        RECT box;
        GetWindowRect(h,&box);
        MapWindowPoints(NULL,GetAncestor(h,GA_ROOT),(POINT*)&box,2);
        SetBrushOrgEx(temp,-box.left,-box.top,NULL);
        FillRect(temp,&r,sheet);
    } else {
        BitBlt(temp,0,0,width,height,dc,r.left,r.top,SRCCOPY);
    }
    GdiFlush();
    const double radius=min(px(field ? 12 : 18),min(width,height)*.5);
    const double line=max(1.,dpi/96.);
    POINT cursor;
    BOOL lit = followPointer && GetPropW(h,L"WivreHover") && GetCursorPos(&cursor) && ScreenToClient(h,&cursor);
    for (int y=0;y<height;y++) {
        double v=(y+.5)/height;
        double dy=max(0.,radius-min(y+.5,height-y-.5));
        double row=field ? 0. : 18*exp(-v*9)+11*exp((v-1)*13)+5*(1-v)-v*8;
        double shine=pow(1.-v,5)*(field ? 15. : 36.);
        for (int x=0;x<width;x++) {
            double dx=max(0.,radius-min(x+.5,width-x-.5));
            double d=radius-sqrt(dx*dx+dy*dy);
            if (d<-.5) continue;
            double alpha=min(1.,d+.5);
            double rim=min(1.,max(0.,line+.5-d));
            double glow=row;
            double spec=shine+12.*exp(-d/2.);
            if (lit) {
                double u=(x+r.left-cursor.x)/max(1.,px(32));
                double spot=1./(1.+u*u*2.);
                glow+=spot*(6.+19.*exp(-d/4.));
                spec+=spot*94.;
            }
            BYTE *pixel=data+4*(y*width+x);
            for (int c=0;c<3;c++) {
                int shift=8*(2-c);
                double tone=((fill>>shift)&255)+glow;
                if (!main && !field) tone=tone*.84+pixel[c]*.16;
                tone=tone*(1-rim)+(((edge>>shift)&255)+spec)*rim;
                double out=alpha*tone+(1-alpha)*pixel[c];
                pixel[c]=(BYTE)max(0.,min(255.,out));
            }
        }
    }
    BitBlt(dc,r.left,r.top,width,height,temp,0,0,SRCCOPY);
    SelectObject(temp,previous);
    DeleteObject(frame);
    DeleteDC(temp);
}

static void pill(HWND h,HDC dc,RECT r,COLORREF fill,COLORREF edge,BOOL main) {
    glassRect(h,dc,r,fill,edge,main,FALSE);
}

static void chooseFolder(HWND page);
static void showLog(HWND page, BOOL visible);

static LRESULT CALLBACK glassPage(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) {
        RemoveWindowSubclass(h,glassPage,key);
    } else {
        switch (msg) {
        case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE:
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
                // Let NSIS populate and scroll its own log on expansion.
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
