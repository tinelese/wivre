// Keep the NSIS windows and their native input, validation, accessibility,
// default buttons and worker. Only presentation and layout belong here.
#define COBJMACROS
#define UNICODE
#define _UNICODE
#include <math.h>
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <shlwapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <strsafe.h>
#include <uxtheme.h>
#include <versionhelpers.h>

#define BASE RGB(36,14,18)
#define INK RGB(255,246,243)
#define MUTED RGB(233,208,205)
#define PANEL RGB(43,27,31)
#define BUTTON_FACE RGB(77,41,44)
#define EDGE RGB(105,60,58)
#define ACCENT RGB(255,132,104)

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

#include "glass.h"
#include "widgets.h"

// Unicode NSIS invokes cdecl plug-ins with five parameters, no stack values.
#define ENTRY(name) __declspec(dllexport) void __cdecl name(HWND root, int size, WCHAR *vars, void **stack, void *extra)

static void place(HWND h,int x,int y,int width,int height,int font) {
    if (!h) return;
    SetWindowPos(h,NULL,px(x),px(y),px(width),px(height),SWP_NOZORDER|SWP_NOACTIVATE);
    if (font>=0) SendMessage(h,WM_SETFONT,(WPARAM)fonts[font],TRUE);
}
static HWND child(HWND dlg,const WCHAR *type,const WCHAR *title,DWORD bits,int id,int x,int y,int w,int height,int font) {
    HWND c=CreateWindowExW(0,type,title,WS_CHILD|WS_VISIBLE|bits,0,0,0,0,dlg,(HMENU)(INT_PTR)id,plugin,NULL);
    place(c,x,y,w,height,font);
    return c;
}
static HWND label(HWND dlg,const WCHAR *text,int id,int x,int y,int w,int height,int role) {
    HWND h=child(dlg,L"STATIC",text,SS_LEFT|SS_NOPREFIX,id,x,y,w,height,role==TITLE_TEXT ? HEADING : MESSAGE);
    labelStyle(h,role);
    return h;
}
static void ribbon(HWND h,int width,int height,BOOL mainWindow) {
    // Reserve the hit rectangles as well as the captions. The animated
    // child never receives a click intended for the title commands.
    int end=width-(mainWindow ? 108 : 64);
    HWND pane=child(h,L"STATIC",L"",SS_NOTIFY,FLOW_PANEL,FLOW_START,0,end-FLOW_START,height,-1);
    if (pane) {
        labelStyle(pane,CURRENT_TEXT);
        attachFlow(h,pane);
    }
    if (mainWindow) {
        HWND minimize=child(h,L"BUTTON",tr(L"Minimize",L"最小化"),WS_TABSTOP|BS_PUSHBUTTON,
            CAPTION_MIN,width-104,10,40,34,MESSAGE);
        style(minimize,MIN_COMMAND);
    }
    HWND close=child(h,L"BUTTON",tr(L"Close",L"关闭"),WS_TABSTOP|BS_PUSHBUTTON,
        CAPTION_CLOSE,width-60,10,40,34,MESSAGE);
    style(close,CLOSE_COMMAND);
}
static HWND brand(HWND h,BOOL mainWindow) {
    ribbon(h,WIDTH,80,mainWindow);
    HWND title=child(h,L"STATIC",L"Wivre Desktop",SS_NOTIFY,4905,0,0,FLOW_START,80,BRAND);
    labelStyle(title,BRAND_TEXT);
    return title;
}

ENTRY(Frame) {
    chinese=(ULONG_PTR)GetPropW(root,L"WivreLang")==2052;
    readAppearance(root);
    flag(root,L"WivreMain",TRUE);
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
        GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,(LPCWSTR)Frame,&plugin)) return;
    RECT work=workingArea(root);
    initFonts(root,work);
    BufferedPaintInit();
    SetWindowSubclass(root,glassPage,1,0);
    SetWindowLongW(root,GWL_STYLE,(GetWindowLongW(root,GWL_STYLE) & ~(WS_CAPTION|WS_BORDER|WS_DLGFRAME)) |
        WS_POPUP|WS_SYSMENU|WS_MINIMIZEBOX|WS_CLIPCHILDREN);
    SetWindowLongW(root,GWL_EXSTYLE,GetWindowLongW(root,GWL_EXSTYLE) & ~(WS_EX_DLGMODALFRAME|WS_EX_WINDOWEDGE));
    SetWindowPos(root,NULL,(work.left+work.right-px(WIDTH))/2,(work.top+work.bottom-px(HEIGHT))/2,
        px(WIDTH),px(HEIGHT),SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
    for (HWND c=GetWindow(root,GW_CHILD); c; c=GetWindow(c,GW_HWNDNEXT)) {
        WCHAR name[24];
        GetClassNameW(c,name,ARRAYSIZE(name));
        if (!lstrcmpiW(name,L"Static") && GetDlgCtrlID(c)!=1044) place(c,0,0,0,0,-1);
    }
    place(GetDlgItem(root,1044),PAD,BODY,CONTENT,LINE-BODY,-1);
    masthead=brand(root,TRUE);
    style(GetDlgItem(root,IDOK),PRIMARY);
    style(GetDlgItem(root,IDCANCEL),NEUTRAL);
    style(GetDlgItem(root,3),NEUTRAL);
    // NSIS attaches the Composition helper immediately after Frame. Publish
    // both the final outline and opacity before its first visibility check.
    configureFrame(root);
}

static HWND layout(HWND root) {
    if (!masthead) return NULL;
    HWND page=(HWND)GetPropW(root,L"WivreFinish");
    if (!page) page=FindWindowExW(root,NULL,L"#32770",NULL);
    if (!page) return NULL;
    RemovePropW(root,L"WivreProgress");
    EnableWindow(GetDlgItem(root,CAPTION_CLOSE),TRUE);
    place(page,PAD,BODY,CONTENT,LINE-BODY,MESSAGE);
    SetWindowLongW(page,GWL_STYLE,GetWindowLongW(page,GWL_STYLE)|WS_CLIPCHILDREN);
    SetWindowSubclass(page,glassPage,1,0);
    place(GetDlgItem(root,IDOK),PRIMARY_X,ACTION_Y,144,ACTION_HEIGHT,COMMAND);
    place(GetDlgItem(root,IDCANCEL),SECONDARY_X,ACTION_Y,104,ACTION_HEIGHT,MESSAGE);
    place(GetDlgItem(root,3),0,0,0,0,COMMAND);
    SetWindowPos(masthead,HWND_TOP,0,0,px(FLOW_START),px(80),SWP_SHOWWINDOW|SWP_NOACTIVATE);
    return page;
}

ENTRY(Location) {
    HWND page=layout(root);
    if (!page) return;
    HWND path=GetDlgItem(page,1019),box=GetDlgItem(page,1020),browse=GetDlgItem(page,1001);
    WCHAR title[256];
    GetWindowTextW(box,title,ARRAYSIZE(title));
    place(box,0,0,0,0,-1);
    HWND caption=label(page,title,4901,0,0,CONTENT,40,TITLE_TEXT);
    // Associate the native edit with its preceding label without moving
    // the input or changing the keyboard order from path to Browse.
    SetWindowPos(caption,GetWindow(path,GW_HWNDPREV),0,0,0,0,SWP_NOACTIVATE|SWP_NOMOVE|SWP_NOSIZE);
    SetWindowSubclass(page,glassPage,1,1);
    place(GetDlgItem(page,1006),0,40,CONTENT,28,MESSAGE);
    labelStyle(GetDlgItem(page,1006),MUTED_TEXT);
    SetWindowLongW(path,GWL_EXSTYLE,GetWindowLongW(path,GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
    SetWindowLongW(path,GWL_STYLE,GetWindowLongW(path,GWL_STYLE) & ~WS_BORDER);
    place(path,0,79,424,42,MESSAGE);
    NONCLIENTMETRICSW ui={.cbSize=sizeof(ui)};
    LOGFONTW applied={0};
    if (SystemParametersInfoW(SPI_GETNONCLIENTMETRICS,sizeof(ui),&ui,0) &&
        GetObjectW((HFONT)SendMessage(path,WM_GETFONT,0,0),sizeof(applied),&applied) &&
        !lstrcmpiW(applied.lfFaceName,ui.lfMessageFont.lfFaceName) && applied.lfHeight==-px(14))
        flag(root,L"WivreSystemFont",TRUE);
    inset(path);
    SendMessage(path,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(8),px(8)));
    place(browse,434,79,110,42,MESSAGE);
    style(browse,NEUTRAL);
    place(GetDlgItem(page,1023),0,137,256,44,MESSAGE);
    place(GetDlgItem(page,1024),264,137,280,44,MESSAGE);
    labelStyle(GetDlgItem(page,1023),MUTED_TEXT);
    labelStyle(GetDlgItem(page,1024),MUTED_TEXT);
    refreshFrame(root);
}

static void showLog(HWND page,BOOL visible) {
    HWND log=GetDlgItem(page,1016),toggle=GetDlgItem(page,1027);
    if (!log || !toggle) return;
    ShowWindow(GetDlgItem(page,1006),visible ? SW_HIDE : SW_SHOWNA);
    ShowWindow(log,visible ? SW_SHOWNA : SW_HIDE);
    SetWindowTextW(toggle,visible ? tr(L"Hide &details",L"收起详情") : tr(L"Show &details",L"显示详情"));
    ShowWindow(toggle,SW_SHOWNA);
    if (visible) {
        RECT client;
        GetClientRect(log,&client);
        ListView_SetColumnWidth(log,0,client.right);
    }
    refreshFrame(GetAncestor(page,GA_ROOT));
    RedrawWindow(page,NULL,NULL,RDW_ERASE|RDW_INVALIDATE|RDW_ALLCHILDREN);
}

// Keep the real details button on its original NSIS page. Extend only
// its lower left corner into the footer, leaving the host commands clear.
static void placeDetails(HWND page,HWND toggle) {
    int y=px(ACTION_Y)-px(BODY);
    HRGN body=CreateRectRgn(0,0,px(CONTENT),px(LINE)-px(BODY));
    HRGN action=CreateRectRgn(0,y,px(144),y+px(ACTION_HEIGHT));
    BOOL footer=body && action && CombineRgn(body,body,action,RGN_OR)!=ERROR &&
        SetWindowRgn(page,body,FALSE);
    if (action) DeleteObject(action);
    if (footer) {
        SetWindowPos(page,NULL,0,0,px(CONTENT),y+px(ACTION_HEIGHT),SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE);
        SetWindowPos(toggle,NULL,0,y,px(144),px(ACTION_HEIGHT),SWP_NOZORDER|SWP_NOACTIVATE);
        SendMessage(toggle,WM_SETFONT,(WPARAM)fonts[MESSAGE],TRUE);
    } else {
        if (body) DeleteObject(body);
        place(toggle,410,0,134,34,MESSAGE);
    }
    style(toggle,NEUTRAL);
}
ENTRY(Progress) {
    HWND page=layout(root);
    if (!page) return;
    flag(root,L"WivreProgress",TRUE);
    progressCommand(GetDlgItem(root,IDOK),IsWindowEnabled(GetDlgItem(root,IDOK)));
    progressCommand(GetDlgItem(root,IDCANCEL),IsWindowEnabled(GetDlgItem(root,IDCANCEL)));
    label(page,GetPropW(root,L"WivreUninstall") ? tr(L"Uninstalling Wivre",L"正在卸载 Wivre") :
        tr(L"Installing Wivre",L"正在安装 Wivre"),4901,0,0,390,40,TITLE_TEXT);
    place(GetDlgItem(page,1006),0,80,CONTENT,24,MESSAGE);
    labelStyle(GetDlgItem(page,1006),STATUS_TEXT);
    HWND gauge=GetDlgItem(page,1004);
    place(gauge,0,40,CONTENT,BAND_HEIGHT,-1);
    if (gauge && SetWindowSubclass(gauge,progressBar,1,0)) {
        Flow *flow=flowFor(root);
        if (flow) flow->gauge=gauge;
    }
    HWND detail=GetDlgItem(page,1016),toggle=GetDlgItem(page,1027);
    if (detail) {
        logColors(detail);
        SetWindowLongW(detail,GWL_EXSTYLE,GetWindowLongW(detail,GWL_EXSTYLE) & ~WS_EX_CLIENTEDGE);
        SetWindowLongW(detail,GWL_STYLE,GetWindowLongW(detail,GWL_STYLE) & ~WS_BORDER);
        place(detail,0,80,CONTENT,100,MESSAGE);
        SetWindowPos(detail,NULL,0,0,0,0,SWP_FRAMECHANGED|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE);
        ListView_SetExtendedListViewStyleEx(detail,LVS_EX_DOUBLEBUFFER,LVS_EX_DOUBLEBUFFER);
    }
    if (detail && toggle) {
        placeDetails(page,toggle);
        SetWindowSubclass(page,glassPage,1,2);
        showLog(page,(GetWindowLongW(detail,GWL_STYLE)&WS_VISIBLE)!=0);
    } else refreshFrame(root);
}
ENTRY(Finish) {
    HWND page=layout(root);
    if (!page) return;
    flag(root,L"WivreComplete",TRUE);
    place(GetDlgItem(root,IDCANCEL),0,0,0,0,COMMAND);
    int line=0,option=0;
    for (HWND c=GetWindow(page,GW_CHILD); c; c=GetWindow(c,GW_HWNDNEXT)) {
        WCHAR name[24];
        GetClassNameW(c,name,ARRAYSIZE(name));
        if (!lstrcmpiW(name,L"Static")) {
            if ((GetWindowLongW(c,GWL_STYLE)&SS_TYPEMASK)==SS_BITMAP) place(c,0,0,0,0,-1);
            else if (line++==0) {
                place(c,0,0,CONTENT,40,HEADING);
                labelStyle(c,TITLE_TEXT);
            } else {
                place(c,0,40,CONTENT,48,MESSAGE);
                labelStyle(c,MUTED_TEXT);
            }
        } else if (!lstrcmpiW(name,L"Button")) {
            place(c,0,91+option++*36,CONTENT,30,MESSAGE);
            style(c,OPTION);
        }
    }
    refreshFrame(root);
}
#include "folders.h"

ENTRY(Confirm) {
    HWND page=layout(root);
    if (!page || !vars[9*size]) return;
    flag(root,L"WivreUninstall",TRUE);
    // The generated page has a fixed-size static label with no stable ID.
    // Retain its actual NSIS confirmation button and selectable $INSTDIR.
    for (HWND c=GetWindow(page,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) ShowWindow(c,SW_HIDE);
    label(page,tr(L"Uninstall Wivre Desktop?",L"卸载 Wivre Desktop？"),4901,0,0,CONTENT,40,TITLE_TEXT);
    label(page,tr(L"Remove the application files from this folder.",L"将从以下目录移除应用程序文件。"),
        4902,0,40,CONTENT,30,MUTED_TEXT);
    HWND location=child(page,L"EDIT",vars+9*size,WS_TABSTOP|ES_READONLY|ES_AUTOHSCROLL,
        4903,0,79,CONTENT,40,MESSAGE);
    inset(location);
    SendMessage(location,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(8),px(8)));
    SendMessage(location,EM_SETSEL,0,0);
    refreshFrame(root);
}

// The worker keeps ownership of CloseApp. Proceed only after an affirmative response.
static INT_PTR CALLBACK promptProc(HWND dlg,UINT msg,WPARAM w,LPARAM l) {
    switch (msg) {
    case WM_INITDIALOG: {
        dialogFrame(dlg,WIDTH,HEIGHT);
        refreshFrame(dlg);
        SetWindowTextW(dlg,L"Wivre Desktop");
        brand(dlg,FALSE);
        label(dlg,tr(L"Wivre is still running",L"Wivre 仍在运行"),4901,PAD,BODY,CONTENT,40,TITLE_TEXT);
        const WCHAR *details=l ?
          tr(L"Save your work first. If Wivre hasn't quit after 10 seconds, setup will force it to close.",
              L"请先保存工作。若 Wivre 在 10 秒内未退出，安装程序将强制关闭它。") :
          tr(L"Close Wivre manually and try again.",L"请手动退出 Wivre 后重试。");
        label(dlg,details,4902,PAD,BODY+46,CONTENT,86,NORMAL_TEXT);
        if (l) style(child(dlg,L"BUTTON",tr(L"Cancel",L"取消"),WS_TABSTOP|BS_PUSHBUTTON,
            IDCANCEL,292,ACTION_Y,104,ACTION_HEIGHT,MESSAGE),NEUTRAL);
        style(child(dlg,L"BUTTON",l ? tr(L"Close and continue",L"关闭并继续"):tr(L"OK",L"知道了"),
            WS_TABSTOP|BS_DEFPUSHBUTTON,IDOK,408,ACTION_Y,168,ACTION_HEIGHT,COMMAND),PRIMARY);
        SetFocus(GetDlgItem(dlg,l ? IDCANCEL:IDOK));
        return FALSE;
    }
    case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE: case WM_DWMCOMPOSITIONCHANGED: case WM_POWERBROADCAST:
        updateAppearance(GetParent(dlg),dlg);
        break;
    case WM_ERASEBKGND: backdrop(dlg,(HDC)w); return TRUE;
    case WM_CTLCOLORSTATIC: return (INT_PTR)material((HWND)l,(HDC)w);
    case WM_CLOSE: EndDialog(dlg,IDCANCEL); return TRUE;
    case WM_COMMAND:
        if (LOWORD(w)==CAPTION_CLOSE) { EndDialog(dlg,IDCANCEL); return TRUE; }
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
    if (masthead) {
        // NSIS invokes this prompt from its worker thread.
        BufferedPaintInit();
        answer=(int)DialogBoxParamW(plugin,MAKEINTRESOURCEW(102),root,promptProc,ask);
        BufferedPaintUnInit();
    } else answer=MessageBoxW(root,ask ? tr(L"Close Wivre and continue?",L"关闭 Wivre 并继续？"):
        tr(L"Quit Wivre and try again.",L"请退出 Wivre 后重试。"),L"Wivre Desktop",ask ? MB_OKCANCEL|MB_DEFBUTTON2 : MB_OK);
    vars[2*size]=answer==IDOK ? L'1':L'0';
    vars[2*size+1]=0;
}
