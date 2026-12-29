// Theme the existing NSIS controls. Windows retains keyboard, accessibility,
// validation, click and default-button behaviour. No separate window loop.
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>

#define BASE RGB(23,15,19)
#define INK RGB(255,244,237)
#define PANEL RGB(53,39,43)
#define CORAL RGB(255,127,104)

static BOOL high_contrast(void) {
    HIGHCONTRASTW mode = { .cbSize = sizeof(mode) };
    return SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof(mode), &mode, 0) &&
           (mode.dwFlags & HCF_HIGHCONTRASTON);
}

static int scale(HWND h, int n) {
    HDC dc = GetDC(h);
    int dpi = GetDeviceCaps(dc, LOGPIXELSY);
    ReleaseDC(h, dc);
    return MulDiv(n, dpi, 96);
}

static void paint(HWND h, HDC dc, BOOL main, BOOL hot) {
    RECT r;
    GetClientRect(h, &r);
    BOOL enabled = IsWindowEnabled(h);
    BOOL down = (SendMessage(h, BM_GETSTATE, 0, 0) & BST_PUSHED) != 0;
    BOOL focused = GetFocus() == h;
    COLORREF fill = !enabled ? RGB(45,35,40) :
        main ? (down ? RGB(237,96,78) : hot ? RGB(255,157,132) : CORAL)
             : (down ? RGB(90,56,55) : hot ? RGB(77,52,56) : PANEL);
    COLORREF border = focused && enabled ? INK : main && enabled ? fill : RGB(103,81,86);
    int saved = SaveDC(dc);
    SelectObject(dc, GetStockObject(DC_BRUSH));
    SelectObject(dc, GetStockObject(DC_PEN));
    SetDCBrushColor(dc, BASE);
    FillRect(dc, &r, GetStockObject(DC_BRUSH));
    SetDCBrushColor(dc, fill);
    SetDCPenColor(dc, border);
    int corner = scale(h, 14);
    RoundRect(dc, 0, 0, r.right, r.bottom, corner, corner);
    WCHAR label[256];
    GetWindowTextW(h, label, ARRAYSIZE(label));
    HFONT font = (HFONT)SendMessage(h, WM_GETFONT, 0, 0);
    if (font) SelectObject(dc, font);
    SetTextColor(dc, !enabled ? RGB(184,168,172) : main ? BASE : INK);
    SetBkMode(dc, TRANSPARENT);
    UINT flags = DT_CENTER | DT_VCENTER | DT_SINGLELINE;
    if (SendMessage(h, WM_QUERYUISTATE, 0, 0) & UISF_HIDEACCEL) flags |= DT_HIDEPREFIX;
    if (down) OffsetRect(&r, 0, 1);
    DrawTextW(dc, label, -1, &r, flags);
    RestoreDC(dc, saved);
}

static LRESULT CALLBACK button(HWND h, UINT msg, WPARAM w, LPARAM l, UINT_PTR key, DWORD_PTR main) {
    if (msg == WM_NCDESTROY) {
        RemoveWindowSubclass(h, button, key);
    } else if (!high_contrast()) {
        switch (msg) {
        case WM_MOUSEMOVE: {
            TRACKMOUSEEVENT tracking = {sizeof(tracking), TME_LEAVE, h, 0};
            if (!GetPropW(h, L"WivreHover") && TrackMouseEvent(&tracking)) {
                SetPropW(h, L"WivreHover", (HANDLE)1);
                InvalidateRect(h, NULL, FALSE);
            }
            break;
        }
        case WM_MOUSELEAVE:
            RemovePropW(h, L"WivreHover");
            InvalidateRect(h, NULL, FALSE);
            break;
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT: {
            PAINTSTRUCT ps;
            HDC dc = BeginPaint(h, &ps);
            paint(h, dc, main, GetPropW(h, L"WivreHover") != NULL);
            EndPaint(h, &ps);
            return 0;
        }
        case WM_PRINTCLIENT:
            paint(h, (HDC)w, main, FALSE);
            return 0;
        case WM_SETFOCUS: case WM_KILLFOCUS: case WM_ENABLE: case WM_SETTEXT:
        case WM_UPDATEUISTATE: case BM_SETSTATE: case BM_SETSTYLE:
            InvalidateRect(h, NULL, FALSE);
            break;
        }
    }
    return DefSubclassProc(h, msg, w, l);
}

static void style(HWND h, BOOL main, BOOL taller) {
    if (!h) return;
    SetWindowSubclass(h, button, 1, main);
    if (taller) {
        RECT r;
        GetWindowRect(h, &r);
        MapWindowPoints(NULL, GetParent(h), (POINT*)&r, 2);
        int extra = scale(h, 8);
        SetWindowPos(h, NULL, r.left, r.top - extra/2, r.right-r.left, r.bottom-r.top+extra,
                     SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

// Unicode NSIS invokes cdecl plug-ins with five parameters, no stack values.
#define ENTRY(name) __declspec(dllexport) void __cdecl name(HWND root, int size, WCHAR *vars, void **stack, void *extra)
// A single canvas for location, installation and completion. Keep the NSIS
// edit, progress, shell picker, shortcut options and default actions live.
static int dpi;
static HFONT fonts[4];
static HBITMAP artwork;
static HWND masthead;
static int px(int n) { return MulDiv(n, dpi, 96); }
static void place(HWND h, int x, int y, int w, int height, int font) {
    if (!h) return;
    SetWindowPos(h, NULL, px(x), px(y), px(w), px(height), SWP_NOZORDER | SWP_NOACTIVATE);
    if (font >= 0) SendMessage(h, WM_SETFONT, (WPARAM)fonts[font], TRUE);
}
static LRESULT CALLBACK banner(HWND h, UINT msg, WPARAM w, LPARAM l, UINT_PTR key, DWORD_PTR ref) {
    if (msg == WM_LBUTTONDOWN) {
        ReleaseCapture();
        SendMessage(GetParent(h), WM_NCLBUTTONDOWN, HTCAPTION, GetMessagePos());
        return 0;
    }
    if (msg == WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc = BeginPaint(h, &ps);
        HDC image = CreateCompatibleDC(dc);
        HGDIOBJ prev = SelectObject(image, artwork);
        SetStretchBltMode(dc, HALFTONE);
        SetBrushOrgEx(dc, 0, 0, NULL);
        StretchBlt(dc, 0, 0, px(620), px(160), image, 0, 0, 1240, 320, SRCCOPY);
        SelectObject(image, prev);
        DeleteDC(image);
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, INK);
        SelectObject(dc, fonts[3]);
        TextOutW(dc, px(34), px(42), L"Wivre Desktop", 13);
        WCHAR sub[256];
        int len = GetWindowTextW(h, sub, ARRAYSIZE(sub));
        SelectObject(dc, fonts[1]);
        SetTextColor(dc, CORAL);
        TextOutW(dc, px(36), px(95), sub, len);
        EndPaint(h, &ps);
        return 0;
    }
    if (msg == WM_NCDESTROY) {
        RemoveWindowSubclass(h, banner, key);
        DeleteObject(artwork);
        for (int i=0; i<4; i++) DeleteObject(fonts[i]);
    }
    return DefSubclassProc(h, msg, w, l);
}
ENTRY(Frame) {
    if (high_contrast()) return;
    HMODULE dll;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
        GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCWSTR)Frame, &dll)) return;
    artwork = LoadBitmapW(dll, MAKEINTRESOURCEW(101));
    if (!artwork) return;
    RECT work;
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    dpi = min(scale(root,96), min((work.right-work.left)*96/636, (work.bottom-work.top)*96/448));
    int sizes[] = {14, 16, 20, 36};
    for (int i=0; i<4; i++) fonts[i] = CreateFontW(-px(sizes[i]),0,0,0,i?600:400,
        FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY,DEFAULT_PITCH,L"Segoe UI");
    SetWindowLongW(root, GWL_STYLE, (GetWindowLongW(root, GWL_STYLE) & ~(WS_CAPTION|WS_BORDER|WS_DLGFRAME)) | WS_POPUP);
    SetWindowLongW(root, GWL_EXSTYLE, GetWindowLongW(root,GWL_EXSTYLE) & ~(WS_EX_DLGMODALFRAME|WS_EX_WINDOWEDGE));
    SetWindowPos(root, NULL, (work.left+work.right-px(620))/2, (work.top+work.bottom-px(432))/2,
        px(620), px(432), SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
    DWORD round = 2;
    DwmSetWindowAttribute(root, 33, &round, sizeof(round));
    for (HWND c=GetWindow(root,GW_CHILD); c; c=GetWindow(c,GW_HWNDNEXT)) {
        WCHAR name[24];
        GetClassNameW(c,name,ARRAYSIZE(name));
        if (!lstrcmpiW(name,L"Static") && GetDlgCtrlID(c)!=1044) place(c,0,0,0,0,-1);
    }
    place(GetDlgItem(root,1044),36,178,548,170,-1);
    masthead = CreateWindowW(L"STATIC", L"Wivre", WS_CHILD|WS_VISIBLE|SS_NOTIFY,
        0,0,px(620),px(160),root,(HMENU)4905,NULL,NULL);
    SetWindowSubclass(masthead,banner,1,0);
    style(GetDlgItem(root,IDOK),TRUE,FALSE);
    style(GetDlgItem(root,IDCANCEL),FALSE,FALSE);
    style(GetDlgItem(root,3),FALSE,FALSE);
}

static HWND layout(HWND root) {
    if (!masthead) return NULL;
    HWND page = (HWND)GetPropW(root,L"WivreFinish");
    if (!page) page = FindWindowExW(root, NULL, L"#32770", NULL);
    place(page,36,178,548,170,0);
    place(GetDlgItem(root,IDOK),422,360,162,46,1);
    place(GetDlgItem(root,IDCANCEL),292,360,116,46,1);
    place(GetDlgItem(root,3),0,0,0,0,1);
    SetWindowPos(masthead, HWND_TOP,0,0,px(620),px(160),SWP_SHOWWINDOW|SWP_NOACTIVATE);
    return page;
}
ENTRY(Location) {
    HWND page = layout(root);
    if (!page) return;
    HWND path=GetDlgItem(page,1019), box=GetDlgItem(page,1020), browse=GetDlgItem(page,1001);
    WCHAR title[256];
    GetWindowTextW(box,title,ARRAYSIZE(title));
    place(box,0,0,0,0,-1);
    HWND caption = CreateWindowW(L"STATIC",title,WS_CHILD|WS_VISIBLE|SS_LEFT,
        0,0,0,0,page,(HMENU)4901,NULL,NULL);
    place(caption,0,4,548,29,2);
    place(GetDlgItem(page,1006),0,36,548,24,0);
    SetWindowLongW(path,GWL_EXSTYLE,GetWindowLongW(path,GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
    SetWindowLongW(path,GWL_STYLE,GetWindowLongW(path,GWL_STYLE) & ~WS_BORDER);
    SetWindowPos(path,NULL,0,0,0,0,SWP_FRAMECHANGED|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER);
    place(path,0,72,422,32,0);
    SendMessage(path,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(10),px(10)));
    place(browse,434,68,114,40,0);
    style(browse,FALSE,FALSE);
    place(GetDlgItem(page,1023),0,122,266,44,0);
    place(GetDlgItem(page,1024),274,122,274,44,0);
}
ENTRY(Progress) {
    HWND page=layout(root);
    if (!page) return;
    place(GetDlgItem(page,1006),0,4,548,26,0);
    place(GetDlgItem(page,1004),0,37,548,12,-1);
    place(GetDlgItem(page,1016),0,60,548,106,0);
    place(GetDlgItem(page,1027),0,66,180,40,0);
    style(GetDlgItem(page,1027),FALSE,FALSE);
}
ENTRY(Finish) {
    HWND page=layout(root);
    if (!page) return;
    place(GetDlgItem(root,IDCANCEL),0,0,0,0,1);
    int label=0, option=0;
    for (HWND c=GetWindow(page,GW_CHILD); c; c=GetWindow(c,GW_HWNDNEXT)) {
        WCHAR name[24];
        GetClassNameW(c,name,ARRAYSIZE(name));
        if (!lstrcmpiW(name,L"Static")) {
            if ((GetWindowLongW(c,GWL_STYLE)&SS_TYPEMASK)==SS_BITMAP) place(c,0,0,0,0,-1);
            else if (label++==0) place(c,0,0,548,50,2);
            else place(c,0,50,548,48,0);
        } else if (!lstrcmpiW(name,L"Button")) {
            place(c,0,100+option++*34,548,32,1);
        }
    }
}
