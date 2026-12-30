// Theme the existing NSIS controls. Windows retains keyboard, accessibility,
// validation, click and default-button behaviour. No separate window loop.
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <shlwapi.h>
#include <shlobj.h>
#include <strsafe.h>
#include <uxtheme.h>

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

static BOOL followPointer, contrastMode;
#include "glass.h"
#include "widgets.h"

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
    backdrop(h,dc);
    if (GetPropW(h,L"WivreOption")) {
        option(h,dc,r,hot);
        RestoreDC(dc,saved);
        return;
    }
    pill(h,dc,r,fill,border,main);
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
        RemovePropW(h,L"WivreHover");
        RemoveWindowSubclass(h, button, key);
    } else if (!contrastMode) {
        switch (msg) {
        case WM_MOUSEMOVE: {
            TRACKMOUSEEVENT tracking = {sizeof(tracking), TME_LEAVE, h, 0};
            HANDLE last = GetPropW(h,L"WivreHover");
            // Bucket horizontal motion. No repaint timer, and one hover state
            // when Windows animations are disabled.
            HANDLE next = (HANDLE)(INT_PTR)(followPointer ? 1 + LOWORD(l)/max(1,px(4)) : 1);
            if (last!=next && (last || TrackMouseEvent(&tracking))) {
                SetPropW(h, L"WivreHover", next);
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
            RECT r;
            GetClientRect(h,&r);
            HDC buffer=CreateCompatibleDC(dc);
            HBITMAP frame=buffer ? CreateCompatibleBitmap(dc,r.right,r.bottom) : NULL;
            HGDIOBJ old=frame ? SelectObject(buffer,frame) : NULL;
            paint(h,frame ? buffer : dc,main,GetPropW(h,L"WivreHover")!=NULL);
            if (frame) {
                BitBlt(dc,0,0,r.right,r.bottom,buffer,0,0,SRCCOPY);
                SelectObject(buffer,old);
                DeleteObject(frame);
            }
            if (buffer) DeleteDC(buffer);
            EndPaint(h, &ps);
            return 0;
        }
        case WM_PRINTCLIENT:
            paint(h, (HDC)w, main, FALSE);
            return 0;
        case WM_SETFOCUS: case WM_KILLFOCUS: case WM_ENABLE: case WM_SETTEXT:
        case WM_UPDATEUISTATE: case BM_SETCHECK: case BM_SETSTATE: case BM_SETSTYLE:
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
// edit, progress, shortcut options and default actions live.
static void place(HWND h, int x, int y, int w, int height, int font) {
    if (!h) return;
    SetWindowPos(h, NULL, px(x), px(y), px(w), px(height), SWP_NOZORDER | SWP_NOACTIVATE);
    if (font >= 0) SendMessage(h, WM_SETFONT, (WPARAM)fonts[font], TRUE);
}
static LRESULT CALLBACK banner(HWND h, UINT msg, WPARAM w, LPARAM l, UINT_PTR key, DWORD_PTR ref) {
    if (msg == WM_MOUSEMOVE && followPointer) {
        // Repaint only the badge when its reflected light would move.
        HANDLE old = GetPropW(h, L"WivreLight");
        int step = max(1, px(4));
        DWORD x = min(LOWORD(l), px(620)) / step, y = min(HIWORD(l), px(160)) / step;
        HANDLE next = (HANDLE)(UINT_PTR)(1 + MAKELONG(x,y));
        TRACKMOUSEEVENT tracking = {sizeof(tracking), TME_LEAVE, h, 0};
        if (old != next && (old || TrackMouseEvent(&tracking))) {
            SetPropW(h, L"WivreLight", next);
            RECT lens = badgeRect();
            InvalidateRect(h, &lens, FALSE);
        }
    }
    if (msg == WM_MOUSELEAVE) {
        RemovePropW(h, L"WivreLight");
        RECT lens = badgeRect();
        InvalidateRect(h, &lens, FALSE);
    }
    if (msg == WM_LBUTTONDOWN) {
        ReleaseCapture();
        SendMessage(GetParent(h), WM_NCLBUTTONDOWN, HTCAPTION, GetMessagePos());
        return 0;
    }
    if (msg == WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc = BeginPaint(h, &ps);
        RECT lens=badgeRect();
        if (followPointer && GetPropW(h,L"WivreLight") && RectVisible(dc,&lens) && lightBadge(h,dc,lens))
            ExcludeClipRect(dc,lens.left,lens.top,lens.right,lens.bottom);
        backdrop(h,dc);
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : INK);
        SelectObject(dc, fonts[3]);
        TextOutW(dc, px(34), px(42), L"Wivre Desktop", 13);
        WCHAR sub[256];
        int len = GetWindowTextW(h, sub, ARRAYSIZE(sub));
        SelectObject(dc, fonts[1]);
        SetTextColor(dc, contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : CORAL);
        TextOutW(dc, px(36), px(95), sub, len);
        EndPaint(h, &ps);
        return 0;
    }
    if (msg == WM_NCDESTROY) {
        RemovePropW(h, L"WivreLight");
        RemoveWindowSubclass(h, banner, key);
        DeleteObject(sheet);
        for (int i=0; i<4; i++) DeleteObject(fonts[i]);
    }
    return DefSubclassProc(h, msg, w, l);
}
ENTRY(Frame) {
    chinese = (ULONG_PTR)GetPropW(root,L"WivreLang")==2052;
    readAppearance(root);
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
        GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCWSTR)Frame, &plugin)) return;
    RECT work;
    SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0);
    initFonts(root,work);
    if (!initGlass(root)) return;
    SetWindowSubclass(root,glassPage,1,0);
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
    place(GetDlgItem(root,1044),36,164,548,168,-1);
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
    place(page,36,164,548,168,0);
    SetWindowSubclass(page,glassPage,1,GetDlgItem(page,1019) ? 1 : 0);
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
    // Native accessibility proxies associate a text box with its preceding
    // static label. Move only the label so Tab still goes from path to Browse.
    SetWindowPos(caption,GetWindow(path,GW_HWNDPREV),0,0,0,0,SWP_NOACTIVATE|SWP_NOMOVE|SWP_NOSIZE);
    SetWindowSubclass(page,glassPage,1,1);
    place(GetDlgItem(page,1006),0,36,548,24,0);
    SetWindowLongW(path,GWL_EXSTYLE,GetWindowLongW(path,GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
    SetWindowLongW(path,GWL_STYLE,GetWindowLongW(path,GWL_STYLE) & ~WS_BORDER);
    SetWindowPos(path,NULL,0,0,0,0,SWP_FRAMECHANGED|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER);
    place(path,0,68,422,40,0);
    NONCLIENTMETRICSW ui = { .cbSize = sizeof(ui) };
    LOGFONTW applied = {0};
    if (SystemParametersInfoW(SPI_GETNONCLIENTMETRICS,sizeof(ui),&ui,0) &&
        GetObjectW((HFONT)SendMessage(path,WM_GETFONT,0,0),sizeof(applied),&applied) &&
        !lstrcmpiW(applied.lfFaceName,ui.lfMessageFont.lfFaceName) && applied.lfHeight==-px(14))
        SetPropW(root,L"WivreSystemFont",(HANDLE)1);
    inset(path);
    SendMessage(path,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(10),px(10)));
    place(browse,434,68,114,40,0);
    style(browse,FALSE,FALSE);
    place(GetDlgItem(page,1023),0,122,266,44,0);
    place(GetDlgItem(page,1024),274,122,274,44,0);
}
static void showLog(HWND page, BOOL visible) {
    HWND log=GetDlgItem(page,1016), toggle=GetDlgItem(page,1027);
    if (!log || !toggle) return;
    ShowWindow(log,visible ? SW_SHOWNA : SW_HIDE);
    place(GetDlgItem(page,1004),0,visible ? 45 : 64,548,12,-1);
    place(GetDlgItem(page,1006),0,visible ? 61 : 93,548,24,0);
    SetWindowTextW(toggle,visible ? tr(L"Hide &details",L"收起详情") : tr(L"Show &details",L"显示详情"));
    ShowWindow(toggle,SW_SHOWNA);
    if (visible) {
        RECT client;
        GetClientRect(log,&client);
        ListView_SetColumnWidth(log,0,client.right);
    }
    RedrawWindow(page,NULL,NULL,RDW_ERASE|RDW_INVALIDATE|RDW_ALLCHILDREN);
}

ENTRY(Progress) {
    HWND page=layout(root);
    if (!page) return;
    HWND heading=CreateWindowW(L"STATIC",tr(L"Applying changes",L"正在应用更改"),WS_CHILD|WS_VISIBLE,
        0,0,0,0,page,NULL,NULL,NULL);
    place(heading,0,4,386,32,2);
    place(GetDlgItem(page,1006),0,93,548,24,0);
    place(GetDlgItem(page,1004),0,64,548,12,-1);
    SetWindowSubclass(GetDlgItem(page,1004),progressBar,1,0);
    // NSIS fills its own list view as files are written. Keep selection,
    // copying and the keyboard while matching the directory field treatment.
    HWND detail=GetDlgItem(page,1016);
    if (detail) {
        logColors(detail);
        SetWindowLongW(detail,GWL_EXSTYLE,GetWindowLongW(detail,GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
        SetWindowLongW(detail,GWL_STYLE,GetWindowLongW(detail,GWL_STYLE) & ~WS_BORDER);
        place(detail,0,87,548,76,0);
        SetWindowPos(detail,NULL,0,0,0,0,SWP_FRAMECHANGED|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE);
        ListView_SetExtendedListViewStyleEx(detail,LVS_EX_DOUBLEBUFFER,LVS_EX_DOUBLEBUFFER);
        HRGN clip=CreateRoundRectRgn(0,0,px(548)+1,px(76)+1,px(16),px(16));
        if (clip && !SetWindowRgn(detail,clip,TRUE)) DeleteObject(clip);
    }
    HWND toggle=GetDlgItem(page,1027);
    place(toggle,402,0,146,37,0);
    style(toggle,FALSE,FALSE);
    if (detail && toggle) {
        SetWindowSubclass(page,glassPage,1,2);
        showLog(page,(GetWindowLongW(detail,GWL_STYLE) & WS_VISIBLE)!=0);
    }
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
            place(c,0,96+option++*36,548,32,0);
            SetPropW(c,L"WivreOption",(HANDLE)1);
            style(c,FALSE,FALSE);
        }
    }
}
#include "folders.h"

ENTRY(Confirm) {
    HWND page=layout(root);
    if (!page || !vars[9*size]) return;
    // The generated page has a fixed-size static label with no stable ID.
    // Keep the actual NSIS confirmation button and show the same $INSTDIR
    // in a selectable read-only field with the shared glass treatment.
    for (HWND c=GetWindow(page,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) ShowWindow(c,SW_HIDE);
    child(page,L"STATIC",tr(L"Uninstall Wivre Desktop?",L"卸载 Wivre Desktop？"),
        SS_LEFT,4901,0,6,548,34,2);
    child(page,L"STATIC",tr(L"Remove the application files from this folder.",L"将从以下目录移除应用程序文件。"),
        SS_LEFT,4902,0,48,548,37,0);
    HWND location=child(page,L"EDIT",vars+9*size,WS_TABSTOP|ES_READONLY|ES_AUTOHSCROLL,
        4903,0,94,548,42,0);
    inset(location);
    SendMessage(location,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(10),px(10)));
    SendMessage(location,EM_SETSEL,0,0);
}

// The app and uninstaller share this prompt. The worker keeps ownership
// of CloseApp and proceeds only after an affirmative response.
static INT_PTR CALLBACK promptProc(HWND dlg,UINT msg,WPARAM w,LPARAM l) {
    switch (msg) {
    case WM_INITDIALOG: {
        RECT r;
        GetWindowRect(GetParent(dlg),&r);
        SetWindowPos(dlg,HWND_TOP,r.left,r.top,px(620),px(432),SWP_NOACTIVATE);
        DWORD round=2;
        DwmSetWindowAttribute(dlg,33,&round,sizeof(round));
        SetWindowTextW(dlg,L"Wivre Desktop");
        child(dlg,L"STATIC",L"Wivre Desktop",SS_LEFT,0,36,48,398,58,3);
        child(dlg,L"STATIC",tr(L"Wivre is still running",L"Wivre 仍在运行"),SS_LEFT,0,36,182,528,38,2);
        const WCHAR *details=l ?
          tr(L"Save your work first. If Wivre hasn't quit after 10 seconds, setup will force it to close.",
              L"请先保存工作。若 Wivre 在 10 秒内未退出，安装程序将强制关闭它。") :
          tr(L"Close Wivre manually and try again.",L"请手动退出 Wivre 后重试。");
        child(dlg,L"STATIC",details,SS_LEFT,0,36,236,535,80,1);
        if (l) folderButton(dlg,tr(L"Cancel",L"取消"),IDCANCEL,292,360,116,46);
        folderButton(dlg,l ? tr(L"Close and continue",L"关闭并继续"):tr(L"OK",L"知道了"),IDOK,416,360,168,46);
        SetFocus(GetDlgItem(dlg,l ? IDCANCEL:IDOK));
        return FALSE;
    }
    case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE:
        updateAppearance(GetParent(dlg),dlg);
        break;
    case WM_ERASEBKGND: backdrop(dlg,(HDC)w); return TRUE;
    case WM_CTLCOLORSTATIC: return (INT_PTR)material((HWND)l,(HDC)w);
    case WM_CLOSE: EndDialog(dlg,IDCANCEL); return TRUE;
    case WM_COMMAND:
        if (LOWORD(w)==IDOK || LOWORD(w)==IDCANCEL) {
            EndDialog(dlg,LOWORD(w));
            return TRUE;
        }
    }
    return FALSE;
}
ENTRY(Running) {
    BOOL ask=vars[2*size]==L'2';
    int answer;
    if (masthead && sheet) answer=(int)DialogBoxParamW(plugin,MAKEINTRESOURCEW(102),root,promptProc,ask);
    else answer=MessageBoxW(root,ask ? tr(L"Close Wivre and continue?",L"关闭 Wivre 并继续？"):
        tr(L"Quit Wivre and try again.",L"请退出 Wivre 后重试。"),L"Wivre Desktop",ask ? MB_OKCANCEL|MB_DEFBUTTON2 : MB_OK);
    vars[2*size]=answer==IDOK ? L'1':L'0';
    vars[2*size+1]=0;
}
