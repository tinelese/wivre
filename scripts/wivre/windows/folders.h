// Use a modal owned panel so Tab, Esc and screen readers keep their normal
// dialog behavior. Browsing never creates a folder or changes NSIS on cancel.
enum { ADDRESS=5101, UP, OPEN, HOME, PROGRAMS, DRIVES, LIST, NOTE, LIST_TITLE };
typedef struct {
    HWND path;
    WCHAR current[MAX_PATH];
    WCHAR result[MAX_PATH];
    BOOL drives;
} FolderState;

static void folderButton(HWND dlg,const WCHAR *text,int id,int x,int y,int width,int height) {
    HWND c=child(dlg,L"BUTTON",text,WS_TABSTOP|(id==IDOK?BS_DEFPUSHBUTTON:BS_PUSHBUTTON),
        id,x,y,width,height,id==IDOK ? COMMAND : MESSAGE);
    style(c,id==IDOK ? PRIMARY : id==OPEN || id==IDCANCEL ? NEUTRAL : NAVIGATION);
}

static void note(HWND dlg,const WCHAR *message) {
    SetDlgItemTextW(dlg,NOTE,message);
    RedrawWindow(GetDlgItem(dlg,NOTE),NULL,NULL,RDW_ERASE|RDW_INVALIDATE);
}

// On long paths leave the selected leaf in view. Keep the original text
// in the native edit so Home and Ctrl+A still work as expected.
static void revealLeaf(HWND edit,const WCHAR *path) {
    SetWindowTextW(edit,path);
    int end=GetWindowTextLengthW(edit);
    SendMessage(edit,EM_SETSEL,end,end);
    SendMessage(edit,EM_SCROLLCARET,0,0);
}

static void showFolders(HWND dlg,FolderState *s,const WCHAR *path) {
    HWND list=GetDlgItem(dlg,LIST);
    WCHAR full[MAX_PATH], pattern[MAX_PATH];
    DWORD length=GetFullPathNameW(path,ARRAYSIZE(full),full,NULL);
    if (!length || length>=MAX_PATH-2 || !PathIsDirectoryW(full) || !PathCombineW(pattern,full,L"*")) {
        note(dlg,tr(L"Choose an existing folder to open.",L"请选择现有文件夹。"));
        return;
    }
    WIN32_FIND_DATAW entry;
    HANDLE files=FindFirstFileW(pattern,&entry);
    if (files==INVALID_HANDLE_VALUE && GetLastError()!=ERROR_FILE_NOT_FOUND) {
        note(dlg,tr(L"Can’t read this folder.",L"无法读取这个文件夹。"));
        return;
    }
    s->drives=FALSE;
    SetDlgItemTextW(dlg,LIST_TITLE,tr(L"Folders",L"文件夹"));
    StringCchCopyW(s->current,ARRAYSIZE(s->current),full);
    revealLeaf(GetDlgItem(dlg,ADDRESS),full);
    SendMessage(list,WM_SETREDRAW,FALSE,0);
    SendMessage(list,LB_RESETCONTENT,0,0);
    if (files!=INVALID_HANDLE_VALUE) {
        do {
            if (!(entry.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY) ||
                (entry.dwFileAttributes&(FILE_ATTRIBUTE_HIDDEN|FILE_ATTRIBUTE_SYSTEM)) ||
                !lstrcmpW(entry.cFileName,L".") || !lstrcmpW(entry.cFileName,L"..")) continue;
            SendMessageW(list,LB_ADDSTRING,0,(LPARAM)entry.cFileName);
        } while (FindNextFileW(files,&entry));
        FindClose(files);
    }
    SendMessage(list,WM_SETREDRAW,TRUE,0);
    InvalidateRect(list,NULL,TRUE);
    note(dlg,tr(L"Choose a parent folder. Setup adds Wivre to the path.",L"选择上级目录，安装时将自动添加 Wivre 文件夹。"));
}
static void drives(HWND dlg,FolderState *s) {
    HWND list=GetDlgItem(dlg,LIST);
    SendMessage(list,LB_RESETCONTENT,0,0);
    DWORD mask=GetLogicalDrives();
    for (int i=0;i<26;i++) {
        WCHAR name[]={L'A'+i, L':',L'\\',0};
        if ((mask & (1u<<i)) && GetDriveTypeW(name)==DRIVE_FIXED) SendMessageW(list,LB_ADDSTRING,0,(LPARAM)name);
    }
    s->drives=TRUE;
    SetDlgItemTextW(dlg,LIST_TITLE,tr(L"Drives",L"磁盘"));
    SetDlgItemTextW(dlg,ADDRESS,L"");
    note(dlg,tr(L"Choose a drive to browse.",L"选择要浏览的磁盘。"));
}
static void folderItem(DRAWITEMSTRUCT *item) {
    if (item->itemID==(UINT)-1) {
        if (item->itemState&ODS_FOCUS) DrawFocusRect(item->hDC,&item->rcItem);
        return;
    }
    WCHAR label[MAX_PATH];
    SendMessageW(item->hwndItem,LB_GETTEXT,item->itemID,(LPARAM)label);
    RECT r=item->rcItem;
    HDC dc=item->hDC;
    BOOL selected=(item->itemState&ODS_SELECTED)!=0;
    BOOL focused=(item->itemState&ODS_FOCUS)!=0;
    if (contrastMode) {
        FillRect(dc,&r,GetSysColorBrush(selected ? COLOR_HIGHLIGHT : COLOR_WINDOW));
        SetTextColor(dc,GetSysColor(selected ? COLOR_HIGHLIGHTTEXT : COLOR_WINDOWTEXT));
        if (focused) DrawFocusRect(dc,&r);
    } else {
        FillRect(dc,&r,brush(dc,selected ? BUTTON_FACE : PANEL));
        if (focused) FrameRect(dc,&r,brush(dc,ACCENT));
        SetTextColor(dc,INK);
    }
    SetBkMode(dc,TRANSPARENT);
    r.left+=px(12);
    r.right-=px(5);
    DrawTextW(dc,label,-1,&r,DT_SINGLELINE|DT_VCENTER|DT_END_ELLIPSIS|DT_NOPREFIX);
}
// Inside the path and list, Enter explores without confirming a new
// installation path. Tab still reaches the explicit Use folder action.
static LRESULT CALLBACK folderKeys(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,folderKeys,key);
    if (msg==WM_GETDLGCODE && w==VK_RETURN) return DefSubclassProc(h,msg,w,l) | DLGC_WANTMESSAGE;
    if (msg==WM_KEYDOWN && w==VK_RETURN) {
        PostMessageW(GetParent(h),WM_COMMAND,MAKEWPARAM(OPEN,BN_CLICKED),0);
        return 0;
    }
    if (msg==WM_CHAR && w==VK_RETURN) return 0;
    if (msg==WM_SYSKEYDOWN && w==VK_UP && (l & (1L << 29))) {
        PostMessageW(GetParent(h),WM_COMMAND,MAKEWPARAM(UP,BN_CLICKED),0);
        return 0;
    }
    return DefSubclassProc(h,msg,w,l);
}

static INT_PTR CALLBACK folderProc(HWND dlg,UINT msg,WPARAM w,LPARAM l) {
    FolderState *s=(FolderState*)GetWindowLongPtr(dlg,DWLP_USER);
    switch(msg) {
    case WM_INITDIALOG: {
        s=(FolderState*)l;
        SetWindowLongPtr(dlg,DWLP_USER,l);
        flag(dlg,L"WivrePicker",TRUE);
        dialogFrame(dlg,px(78),px(258)-px(78));
        const WCHAR *title=tr(L"Choose a folder",L"选择安装目录");
        SetWindowTextW(dlg,title);
        ribbon(dlg,78);
        label(dlg,title,4901,PAD,14,FLOW_START-PAD,40,TITLE_TEXT);
        label(dlg,tr(L"Folder",L"路径"),4902,PAD,54,FLOW_START-PAD,22,MUTED_TEXT);
        HWND edit=child(dlg,L"EDIT",L"",WS_TABSTOP|ES_AUTOHSCROLL,ADDRESS,PAD,78,444,38,MESSAGE);
        inset(edit);
        SendMessage(edit,EM_SETLIMITTEXT,MAX_PATH-9,0);
        SendMessage(edit,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(6),px(6)));
        folderButton(dlg,tr(L"Open",L"打开"),OPEN,486,78,90,38);
        folderButton(dlg,tr(L"Up",L"上一级"),UP,PAD,126,134,30);
        folderButton(dlg,tr(L"Home",L"用户目录"),HOME,PAD,160,134,30);
        folderButton(dlg,tr(L"Programs",L"应用目录"),PROGRAMS,PAD,194,134,30);
        folderButton(dlg,tr(L"Drives",L"本机磁盘"),DRIVES,PAD,228,134,30);
        // UI Automation obtains a list box name from a preceding label.
        label(dlg,tr(L"Folders",L"文件夹"),LIST_TITLE,182,126,394,22,MUTED_TEXT);
        HWND list=child(dlg,L"LISTBOX",L"",WS_TABSTOP|WS_VSCROLL|LBS_NOTIFY|LBS_SORT|LBS_OWNERDRAWFIXED|
            LBS_HASSTRINGS|LBS_NOINTEGRALHEIGHT,LIST,182,148,394,108,MESSAGE);
        SetWindowSubclass(list,folderKeys,1,0);
        SetWindowSubclass(edit,folderKeys,1,0);
        SetWindowTheme(list,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
        SendMessage(list,LB_SETITEMHEIGHT,0,px(27));
        label(dlg,L"",NOTE,PAD,266,CONTENT,32,MUTED_TEXT);
        folderButton(dlg,tr(L"Cancel",L"取消"),IDCANCEL,SECONDARY_X,ACTION_Y,104,ACTION_HEIGHT);
        folderButton(dlg,tr(L"Use folder",L"选择此目录"),IDOK,PRIMARY_X,ACTION_Y,144,ACTION_HEIGHT);
        WCHAR path[MAX_PATH];
        StringCchCopyW(path,ARRAYSIZE(path),s->current);
        while (!PathIsDirectoryW(path) && !PathIsRootW(path) && PathRemoveFileSpecW(path)) {}
        if (!PathIsDirectoryW(path)) SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,0,path);
        showFolders(dlg,s,path);
        SetFocus(edit);
        SendMessage(edit,EM_SETSEL,0,-1);
        return FALSE;
    }
    case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE: case WM_DWMCOMPOSITIONCHANGED:
        updateAppearance(GetParent(dlg),dlg);
        break;
    case WM_LBUTTONDOWN:
        ReleaseCapture();
        SendMessage(dlg,WM_NCLBUTTONDOWN,HTCAPTION,GetMessagePos());
        return TRUE;
    case WM_ERASEBKGND:
        backdrop(dlg,(HDC)w);
        return TRUE;
    case WM_CTLCOLORSTATIC: return (INT_PTR)material((HWND)l,(HDC)w);
    case WM_CTLCOLORLISTBOX: return (INT_PTR)fieldMaterial((HDC)w);
    case WM_CTLCOLOREDIT: return (INT_PTR)fieldMaterial((HDC)w);
    case WM_MEASUREITEM:
        ((MEASUREITEMSTRUCT*)l)->itemHeight=px(27);
        return TRUE;
    case WM_DRAWITEM:
        folderItem((DRAWITEMSTRUCT*)l);
        return TRUE;
    case WM_CLOSE: EndDialog(dlg,IDCANCEL); return TRUE;
    case WM_COMMAND: {
        if (!s) break;
        WCHAR path[MAX_PATH]={0};
        int command=LOWORD(w);
        if (command==IDCANCEL) { EndDialog(dlg,IDCANCEL); return TRUE; }
        if (command==LIST) {
            if (HIWORD(w)!=LBN_SELCHANGE && HIWORD(w)!=LBN_DBLCLK) break;
            WCHAR name[MAX_PATH];
            int selected=SendDlgItemMessage(dlg,LIST,LB_GETCURSEL,0,0);
            if (selected==LB_ERR) break;
            SendDlgItemMessageW(dlg,LIST,LB_GETTEXT,selected,(LPARAM)name);
            if (!PathCombineW(path,s->drives?NULL:s->current,name)) break;
            revealLeaf(GetDlgItem(dlg,ADDRESS),path);
            if (HIWORD(w)==LBN_DBLCLK) showFolders(dlg,s,path);
            return TRUE;
        }
        if (command==DRIVES) { drives(dlg,s); return TRUE; }
        if (command==HOME || command==PROGRAMS) {
            if (FAILED(SHGetFolderPathW(NULL,command==HOME?CSIDL_PROFILE:CSIDL_LOCAL_APPDATA,NULL,0,path))) break;
            if (command==PROGRAMS) {
                WCHAR installed[MAX_PATH];
                if (PathCombineW(installed,path,L"Programs") && PathIsDirectoryW(installed))
                    StringCchCopyW(path,ARRAYSIZE(path),installed);
            }
        } else if (command==UP) {
            StringCchCopyW(path,ARRAYSIZE(path),s->current);
            if (PathIsRootW(path)) { drives(dlg,s); return TRUE; }
            PathRemoveFileSpecW(path);
        } else if (command==OPEN || command==IDOK) {
            GetDlgItemTextW(dlg,ADDRESS,path,ARRAYSIZE(path));
            if (!path[0] || PathIsRelativeW(path) || !PathIsDirectoryW(path)) {
                note(dlg,tr(L"Enter an existing absolute path.",L"请输入现有文件夹的完整路径。"));
                return TRUE;
            }
            if (command==IDOK) {
                PathRemoveBackslashW(path);
                if (lstrcmpiW(PathFindFileNameW(path),L"Wivre") && !PathAppendW(path,L"Wivre")) {
                    note(dlg,tr(L"The path is too long.",L"路径过长。"));
                    return TRUE;
                }
                StringCchCopyW(s->result,ARRAYSIZE(s->result),path);
                EndDialog(dlg,IDOK);
                return TRUE;
            }
        } else break;
        showFolders(dlg,s,path);
        return TRUE;
    }
    }
    return FALSE;
}

static void chooseFolder(HWND page) {
    FolderState s={.path=GetDlgItem(page,1019)};
    GetWindowTextW(s.path,s.current,ARRAYSIZE(s.current));
    if (DialogBoxParamW(plugin,MAKEINTRESOURCEW(102),GetAncestor(page,GA_ROOT),folderProc,(LPARAM)&s)==IDOK) {
        SetFocus(s.path);
        revealLeaf(s.path,s.result);
    } else SetFocus(GetDlgItem(page,1001));
}
