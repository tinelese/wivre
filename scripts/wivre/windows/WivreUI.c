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
ENTRY(Frame) {
    if (high_contrast()) return;
    BOOL dark = TRUE;
    DwmSetWindowAttribute(root, 20, &dark, sizeof(dark));
    COLORREF color = BASE;
    DwmSetWindowAttribute(root, 35, &color, sizeof(color));
    style(GetDlgItem(root, IDOK), TRUE, TRUE);
    style(GetDlgItem(root, IDCANCEL), FALSE, TRUE);
    style(GetDlgItem(root, 3), FALSE, TRUE);
}
ENTRY(Location) {
    if (high_contrast()) return;
    HWND page = FindWindowExW(root, NULL, L"#32770", NULL);
    HWND path = GetDlgItem(page, 1019);
    if (!page || !path) return;
    HWND box = GetDlgItem(page, 1020);
    // Convert the etched group into a flat, labelled field. Keep the actual edit.
    RECT r;
    GetWindowRect(box, &r);
    MapWindowPoints(NULL, page, (POINT*)&r, 2);
    ShowWindow(box, SW_HIDE);
    WCHAR title[256];
    GetWindowTextW(box, title, ARRAYSIZE(title));
    HWND label = GetDlgItem(page, 1006);
    HWND caption = CreateWindowW(L"STATIC", title, WS_CHILD | WS_VISIBLE | SS_LEFT,
        r.left, r.top-scale(page, 10), r.right-r.left, scale(page, 20), page, NULL, NULL, NULL);
    SendMessage(caption, WM_SETFONT, SendMessage(label, WM_GETFONT, 0, 0), TRUE);
    SetWindowLongW(caption, GWL_ID, 4901);
    SetWindowLongW(path, GWL_EXSTYLE, GetWindowLongW(path, GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
    SetWindowLongW(path, GWL_STYLE, GetWindowLongW(path, GWL_STYLE) & ~WS_BORDER);
    RECT p;
    GetWindowRect(path, &p);
    MapWindowPoints(NULL, page, (POINT*)&p, 2);
    SetWindowPos(path, NULL, r.left, p.top, p.right-r.left, p.bottom-p.top,
                 SWP_FRAMECHANGED | SWP_NOZORDER | SWP_NOACTIVATE);
    SendMessage(path, EM_SETMARGINS, EC_LEFTMARGIN | EC_RIGHTMARGIN, MAKELPARAM(scale(path, 6), scale(path, 6)));
    style(GetDlgItem(page, 1001), FALSE, TRUE);
}
ENTRY(Progress) {
    if (!high_contrast()) style(GetDlgItem(FindWindowExW(root, NULL, L"#32770", NULL), 1027), FALSE, FALSE);
}
