// This modal owns its history and selection. Only explicit creation writes a
// directory. NSIS keeps the original path until the user accepts the preview.
enum { ADDRESS=5101, UP, OPEN, HOME, PROGRAMS, DRIVES, LIST, NOTE, LIST_TITLE,
       GO_BACK, GO_FORWARD, DESKTOP_PLACE, DOWNLOAD_PLACE, DOCUMENT_PLACE,
       NEW_FOLDER, USE_CURRENT, DESTINATION, ADDRESS_TITLE, FOCUS_ADDRESS };
enum { HISTORY_LIMIT=32 };
typedef struct {
    HWND path;
    WCHAR current[MAX_PATH], selected[MAX_PATH], result[MAX_PATH];
    WCHAR history[HISTORY_LIMIT][MAX_PATH];
    int count, cursor;
    BOOL editing, creating, updating;
} FolderState;

static HWND folderButton(HWND dlg,const WCHAR *text,int id,int x,int y,int width,int height) {
    HWND c=child(dlg,L"BUTTON",text,WS_TABSTOP|(id==IDOK?BS_DEFPUSHBUTTON:BS_PUSHBUTTON),
        id,x,y,width,height,id==IDOK ? COMMAND : MESSAGE);
    int role=NEUTRAL;
    if (id==IDOK) role=PRIMARY;
    if (id==UP) role=UP_COMMAND;
    if (id==GO_BACK) role=BACK_COMMAND;
    if (id==GO_FORWARD) role=FORWARD_COMMAND;
    if (id==HOME || id==PROGRAMS || id==DRIVES || id==DESKTOP_PLACE ||
        id==DOCUMENT_PLACE || id==DOWNLOAD_PLACE) role=NAVIGATION;
    style(c,role);
    return c;
}
static void note(HWND dlg,const WCHAR *message) {
    SetDlgItemTextW(dlg,NOTE,message);
    RedrawWindow(GetDlgItem(dlg,NOTE),NULL,NULL,RDW_ERASE|RDW_INVALIDATE);
}
static void revealLeaf(HWND edit,const WCHAR *path) {
    SetWindowTextW(edit,path);
    int end=GetWindowTextLengthW(edit);
    SendMessage(edit,EM_SETSEL,end,end);
    SendMessage(edit,EM_SCROLLCARET,0,0);
}
static void setAddress(HWND dlg,FolderState *s,const WCHAR *value) {
    s->updating=TRUE;
    revealLeaf(GetDlgItem(dlg,ADDRESS),value);
    s->updating=FALSE;
    s->editing=FALSE;
}

// Accept an absolute filesystem location, never a process-relative drive
// or device namespace. Do not silently select the truncated part of a paste.
static BOOL fullFolder(const WCHAR *path,WCHAR full[MAX_PATH]) {
    if (!path || !path[0]) return FALSE;
    BOOL drive=PathGetDriveNumberW(path)>=0 && (path[2]==L'\\' || path[2]==L'/');
    BOOL unc=PathIsUNCW(path) && path[2]!=L'.' && path[2]!=L'?';
    if ((!drive && !unc) || wcspbrk(path,L"\"<>|*?") || wcschr(path+(drive ? 2 : 0),L':')) return FALSE;
    DWORD length=GetFullPathNameW(path,MAX_PATH,full,NULL);
    if (!length || length>=MAX_PATH) return FALSE;
    PathRemoveBackslashW(full);
    return TRUE;
}
static BOOL addressText(HWND dlg,WCHAR path[MAX_PATH]) {
    HWND edit=GetDlgItem(dlg,ADDRESS);
    return GetWindowTextLengthW(edit)<MAX_PATH && GetWindowTextW(edit,path,MAX_PATH)>0;
}
static BOOL chosenFolder(HWND dlg,FolderState *s,WCHAR full[MAX_PATH]) {
    WCHAR text[MAX_PATH];
    if (s->editing) return addressText(dlg,text) && fullFolder(text,full);
    return fullFolder(*s->selected ? s->selected : s->current,full);
}
static BOOL installPath(const WCHAR *folder,WCHAR target[MAX_PATH]) {
    if (!fullFolder(folder,target)) return FALSE;
    if (!lstrcmpiW(PathFindFileNameW(target),L"Wivre")) return TRUE;
    return lstrlenW(target)+6<MAX_PATH && PathAppendW(target,L"Wivre");
}

static void previewFolder(HWND dlg,FolderState *s) {
    WCHAR full[MAX_PATH],target[MAX_PATH];
    BOOL here=*s->current!=0;
    BOOL selected=*s->selected!=0;
    BOOL ready=!s->creating && chosenFolder(dlg,s,full) && installPath(full,target);
    SetDlgItemTextW(dlg,DESTINATION,ready ? target : s->creating ? s->current : L"");
    SetDlgItemTextW(dlg,IDOK,selected ? tr(L"Use selected",L"使用所选目录") :
        s->editing ? tr(L"Use address",L"使用此路径") : tr(L"Use this folder",L"选择当前目录"));
    if (s->creating) note(dlg,tr(L"Create a folder in",L"将在下列目录中新建文件夹"));
    else if (ready) note(dlg,tr(L"Install to",L"实际安装路径"));
    else if (!here && !s->editing) note(dlg,tr(L"Choose a drive to browse.",L"请选择要浏览的磁盘。"));
    else note(dlg,tr(L"Enter a full path that fits the installer.",L"请输入长度合适的完整路径。"));
    EnableWindow(GetDlgItem(dlg,IDOK),ready);
    ShowWindow(GetDlgItem(dlg,USE_CURRENT),here && selected && !s->creating ? SW_SHOWNA : SW_HIDE);
    EnableWindow(GetDlgItem(dlg,GO_BACK),!s->creating && s->cursor>0);
    EnableWindow(GetDlgItem(dlg,GO_FORWARD),!s->creating && s->cursor+1<s->count);
    EnableWindow(GetDlgItem(dlg,UP),here && !s->creating);
    EnableWindow(GetDlgItem(dlg,NEW_FOLDER),here && !s->editing);
    EnableWindow(GetDlgItem(dlg,OPEN),s->creating || here || selected || s->editing);
}

static void rememberFolder(FolderState *s,const WCHAR *full,int historyIndex) {
    if (historyIndex>=0) {
        s->cursor=historyIndex;
        return;
    }
    if (s->count && !lstrcmpiW(s->history[s->cursor],full)) return;
    if (s->count && s->cursor==HISTORY_LIMIT-1) {
        MoveMemory(s->history,s->history+1,(HISTORY_LIMIT-1)*sizeof(s->history[0]));
        s->cursor--;
    }
    if (s->count) ++s->cursor;
    s->count=s->cursor+1;
    StringCchCopyW(s->history[s->cursor],MAX_PATH,full);
}

// An empty history entry is the drive view. Commit navigation only after
// opening succeeds, so a missing drive never corrupts Back or Forward.
static BOOL showFolders(HWND dlg,FolderState *s,const WCHAR *path,int historyIndex) {
    HWND list=GetDlgItem(dlg,LIST);
    WCHAR full[MAX_PATH]={0},pattern[MAX_PATH];
    WIN32_FIND_DATAW entry;
    HANDLE files=INVALID_HANDLE_VALUE;
    if (*path) {
        if (!fullFolder(path,full) || lstrlenW(full)>=MAX_PATH-2 || !PathIsDirectoryW(full) ||
            !PathCombineW(pattern,full,L"*")) {
            note(dlg,tr(L"Enter an existing, accessible folder.",L"请输入现有且可访问的目录。"));
            return FALSE;
        }
        files=FindFirstFileW(pattern,&entry);
        if (files==INVALID_HANDLE_VALUE && GetLastError()!=ERROR_FILE_NOT_FOUND) {
            note(dlg,tr(L"Can't read this folder.",L"无法读取这个目录。"));
            return FALSE;
        }
    }
    rememberFolder(s,full,historyIndex);
    StringCchCopyW(s->current,MAX_PATH,full);
    s->selected[0]=0;
    setAddress(dlg,s,full);
    SetDlgItemTextW(dlg,LIST_TITLE,*full ? tr(L"Folders",L"文件夹") : tr(L"Drives",L"磁盘"));
    SendMessage(list,WM_SETREDRAW,FALSE,0);
    SendMessage(list,LB_RESETCONTENT,0,0);
    if (!*full) {
        DWORD mask=GetLogicalDrives();
        for (int i=0;i<26;i++) {
            WCHAR name[]={L'A'+i,L':',L'\\',0};
            if (mask & (1u<<i)) SendMessageW(list,LB_ADDSTRING,0,(LPARAM)name);
        }
    } else if (files!=INVALID_HANDLE_VALUE) {
        do {
            if (!(entry.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY) ||
                (entry.dwFileAttributes&(FILE_ATTRIBUTE_HIDDEN|FILE_ATTRIBUTE_SYSTEM)) ||
                !lstrcmpW(entry.cFileName,L".") || !lstrcmpW(entry.cFileName,L"..")) continue;
            SendMessageW(list,LB_ADDSTRING,0,(LPARAM)entry.cFileName);
        } while (FindNextFileW(files,&entry));
        FindClose(files);
    }
    if (*full && SendMessage(list,LB_GETCOUNT,0,0)==0)
        SetDlgItemTextW(dlg,LIST_TITLE,tr(L"No subfolders",L"没有子文件夹"));
    SendMessage(list,WM_SETREDRAW,TRUE,0);
    InvalidateRect(list,NULL,TRUE);
    previewFolder(dlg,s);
    // A navigation button can become disabled when history reaches its
    // first or last entry. Keep keyboard navigation within the dialog.
    if (GetFocus()!=list) SetFocus(GetDlgItem(dlg,ADDRESS));
    return TRUE;
}

static void folderItem(DRAWITEMSTRUCT *item) {
    if (item->itemID==(UINT)-1) {
        if (item->itemState&ODS_FOCUS) DrawFocusRect(item->hDC,&item->rcItem);
        return;
    }
    WCHAR label[MAX_PATH];
    if (SendMessageW(item->hwndItem,LB_GETTEXT,item->itemID,(LPARAM)label)==LB_ERR) return;
    RECT r=item->rcItem;
    HDC dc=item->hDC;
    BOOL selected=(item->itemState&ODS_SELECTED)!=0;
    BOOL focused=(item->itemState&ODS_FOCUS)!=0;
    if (contrastMode) {
        FillRect(dc,&r,GetSysColorBrush(selected ? COLOR_HIGHLIGHT : COLOR_WINDOW));
        SetTextColor(dc,GetSysColor(selected ? COLOR_HIGHLIGHTTEXT : COLOR_WINDOWTEXT));
        if (focused) DrawFocusRect(dc,&r);
        r.left+=px(12);
    } else {
        FillRect(dc,&r,brush(dc,selected ? RGB(98,44,43) : PANEL));
        if (focused) FrameRect(dc,&r,brush(dc,ACCENT));
        int saved=SaveDC(dc);
        SetViewportOrgEx(dc,r.left,r.top,NULL);
        folderSymbol(dc,r.bottom-r.top,selected);
        RestoreDC(dc,saved);
        SetTextColor(dc,INK);
        r.left+=px(40);
    }
    SetBkMode(dc,TRANSPARENT);
    r.right-=px(6);
    DrawTextW(dc,label,-1,&r,DT_SINGLELINE|DT_VCENTER|DT_END_ELLIPSIS|DT_NOPREFIX);
}

static void creationMode(HWND dlg,FolderState *s,BOOL active) {
    s->creating=active;
    s->selected[0]=0;
    SendDlgItemMessage(dlg,LIST,LB_SETCURSEL,(WPARAM)-1,0);
    SetDlgItemTextW(dlg,ADDRESS_TITLE,active ? tr(L"New folder name",L"新文件夹名称") : tr(L"Folder",L"路径"));
    SetDlgItemTextW(dlg,OPEN,active ? tr(L"Create",L"创建") : tr(L"Open",L"打开"));
    SetDlgItemTextW(dlg,NEW_FOLDER,active ? tr(L"Stop creating",L"取消新建") : tr(L"New folder",L"新建文件夹"));
    const int suspend[]={HOME,PROGRAMS,DRIVES,DESKTOP_PLACE,DOWNLOAD_PLACE,DOCUMENT_PLACE,LIST};
    for (int i=0;i<(int)ARRAYSIZE(suspend);i++) EnableWindow(GetDlgItem(dlg,suspend[i]),!active);
    setAddress(dlg,s,active ? L"" : s->current);
    previewFolder(dlg,s);
    SetFocus(GetDlgItem(dlg,ADDRESS));
}
static BOOL validLeaf(const WCHAR *name) {
    int length=lstrlenW(name);
    if (!length || length>255 || name[length-1]==L'.' || name[length-1]==L' ' ||
        wcspbrk(name,L"\\/\"<>:*?|")) return FALSE;
    for (int i=0;i<length;i++) if (name[i]<32) return FALSE;
    // Win32 reserves these device names even with an extension.
    WCHAR stem[MAX_PATH];
    StringCchCopyW(stem,MAX_PATH,name);
    WCHAR *extension=wcschr(stem,L'.');
    if (extension) *extension=0;
    PathRemoveBlanksW(stem);
    if (!lstrcmpiW(stem,L"CON") || !lstrcmpiW(stem,L"NUL") || !lstrcmpiW(stem,L"PRN") ||
        !lstrcmpiW(stem,L"AUX") || !lstrcmpiW(stem,L"CONIN$") || !lstrcmpiW(stem,L"CONOUT$")) return FALSE;
    if (lstrlenW(stem)==4 && wcschr(L"0123456789¹²³",stem[3]) &&
        (!StrCmpNIW(stem,L"LPT",3) || !StrCmpNIW(stem,L"COM",3))) return FALSE;
    return TRUE;
}
static void makeFolder(HWND dlg,FolderState *s) {
    WCHAR name[MAX_PATH],path[MAX_PATH],target[MAX_PATH];
    if (!addressText(dlg,name) || !validLeaf(name)) {
        note(dlg,tr(L"Enter a valid folder name without a path.",L"请输入有效文件夹名称，不能包含路径。"));
        return;
    }
    if (lstrlenW(name)+lstrlenW(s->current)+1>=MAX_PATH || !PathCombineW(path,s->current,name) ||
        !installPath(path,target)) {
        note(dlg,tr(L"The new path is too long.",L"新路径过长。"));
        return;
    }
    if (!CreateDirectoryW(path,NULL)) {
        DWORD error=GetLastError();
        note(dlg,error==ERROR_ALREADY_EXISTS || error==ERROR_FILE_EXISTS ?
            tr(L"That name is taken. Choose another.",L"名称已被占用，请更换。") :
            tr(L"Cannot create a folder at this location.",L"无法在此处新建文件夹。"));
        return;
    }
    creationMode(dlg,s,FALSE);
    showFolders(dlg,s,path,-1);
}

// These shortcuts follow focus across all native buttons, the edit and the
// list. Enter in the edit or list explores; confirmation stays explicit.
static LRESULT CALLBACK folderKeys(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    int id=GetDlgCtrlID(h);
    BOOL explore=id==ADDRESS || id==LIST;
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,folderKeys,key);
    if (msg==WM_GETDLGCODE && w==VK_RETURN && explore) return DefSubclassProc(h,msg,w,l) | DLGC_WANTMESSAGE;
    if (msg==WM_CHAR && w==VK_RETURN && explore) return 0;
    int action=0;
    if (msg==WM_KEYDOWN) {
        if (w==VK_RETURN && explore) action=OPEN;
        else if (w==VK_BACK && id==LIST) action=UP;
        else if (GetKeyState(VK_CONTROL)&0x8000) {
            if (w=='L') action=FOCUS_ADDRESS;
            else if (w=='N' && (GetKeyState(VK_SHIFT)&0x8000)) action=NEW_FOLDER;
        }
    }
    if (msg==WM_SYSKEYDOWN && (l & (1L<<29))) {
        if (w==VK_UP) action=UP;
        if (w==VK_LEFT) action=GO_BACK;
        if (w==VK_RIGHT) action=GO_FORWARD;
        if (w=='D') action=FOCUS_ADDRESS;
    }
    if (action) {
        PostMessageW(GetParent(h),WM_COMMAND,MAKEWPARAM(action,BN_CLICKED),0);
        return 0;
    }
    return DefSubclassProc(h,msg,w,l);
}

static BOOL shortcutPath(int command,WCHAR path[MAX_PATH]) {
    int id=CSIDL_PROFILE;
    if (command==DESKTOP_PLACE) id=CSIDL_DESKTOPDIRECTORY;
    if (command==DOCUMENT_PLACE) id=CSIDL_PERSONAL;
    if (command==PROGRAMS) id=CSIDL_LOCAL_APPDATA;
    if (command==DOWNLOAD_PLACE) {
        PWSTR downloads=NULL;
        HRESULT hr=SHGetKnownFolderPath(&FOLDERID_Downloads,0,NULL,&downloads);
        if (SUCCEEDED(hr)) hr=StringCchCopyW(path,MAX_PATH,downloads);
        CoTaskMemFree(downloads);
        return SUCCEEDED(hr);
    }
    if (FAILED(SHGetFolderPathW(NULL,id,NULL,0,path))) return FALSE;
    if (command==PROGRAMS) {
        WCHAR apps[MAX_PATH];
        if (PathCombineW(apps,path,L"Programs") && PathIsDirectoryW(apps)) StringCchCopyW(path,MAX_PATH,apps);
    }
    return TRUE;
}
static void buildBrowser(HWND dlg,FolderState *s) {
    RECT work=workingArea(GetParent(dlg));
    int width=min(772,(work.right-work.left-px(20))*96/dpi);
    int height=min(532,(work.bottom-work.top-px(20))*96/dpi);
    int left=166,right=width-24,foot=height-58;
    flag(dlg,L"WivrePicker",TRUE);
    dialogFrame(dlg,width,height);
    const WCHAR *title=tr(L"Choose a folder",L"选择安装目录");
    SetWindowTextW(dlg,title);
    ribbon(dlg,width,42,FALSE);
    label(dlg,title,4901,24,9,FLOW_START-24,36,TITLE_TEXT);
    folderButton(dlg,tr(L"Back",L"后退"),GO_BACK,24,64,38,38);
    folderButton(dlg,tr(L"Forward",L"前进"),GO_FORWARD,69,64,38,38);
    folderButton(dlg,tr(L"Up",L"上一级"),UP,114,64,38,38);
    // Names for the standard Edit and List UIA providers come from the
    // directly preceding STATIC in dialog order.
    label(dlg,tr(L"Folder",L"路径"),ADDRESS_TITLE,left,43,right-left,20,MUTED_TEXT);
    HWND edit=child(dlg,L"EDIT",L"",WS_TABSTOP|ES_AUTOHSCROLL,ADDRESS,left,64,right-left,38,MESSAGE);
    inset(edit);
    SendMessage(edit,EM_SETLIMITTEXT,1023,0);
    SendMessage(edit,EM_SETMARGINS,EC_LEFTMARGIN|EC_RIGHTMARGIN,MAKELPARAM(px(6),px(6)));
    folderButton(dlg,tr(L"Open",L"打开"),OPEN,right-84,110,84,32);
    folderButton(dlg,tr(L"New folder",L"新建文件夹"),NEW_FOLDER,right-222,110,130,32);
    int step=min(39,(height-230)/6),buttonHeight=step-2;
    folderButton(dlg,tr(L"Home",L"用户目录"),HOME,24,112,130,buttonHeight);
    folderButton(dlg,tr(L"Desktop",L"桌面"),DESKTOP_PLACE,24,112+step,130,buttonHeight);
    folderButton(dlg,tr(L"Downloads",L"下载"),DOWNLOAD_PLACE,24,112+step*2,130,buttonHeight);
    folderButton(dlg,tr(L"Documents",L"文档"),DOCUMENT_PLACE,24,112+step*3,130,buttonHeight);
    folderButton(dlg,tr(L"Programs",L"应用目录"),PROGRAMS,24,112+step*4,130,buttonHeight);
    folderButton(dlg,tr(L"Drives",L"本机磁盘"),DRIVES,24,112+step*5,130,buttonHeight);
    label(dlg,tr(L"Folders",L"文件夹"),LIST_TITLE,left+6,116,right-left-242,24,MUTED_TEXT);
    HWND list=child(dlg,L"LISTBOX",L"",WS_TABSTOP|WS_VSCROLL|LBS_NOTIFY|LBS_SORT|LBS_OWNERDRAWFIXED|
        LBS_HASSTRINGS|LBS_NOINTEGRALHEIGHT,LIST,left,150,right-left,height-268,MESSAGE);
    SetWindowTheme(list,contrastMode ? NULL : L"DarkMode_Explorer",NULL);
    SendMessage(list,LB_SETITEMHEIGHT,0,px(30));
    label(dlg,L"",NOTE,24,height-110,width-48,21,MUTED_TEXT);
    label(dlg,L"",DESTINATION,24,height-89,width-48,23,STATUS_TEXT);
    folderButton(dlg,tr(L"Use current folder",L"选择当前目录"),USE_CURRENT,24,foot,175,ACTION_HEIGHT);
    folderButton(dlg,tr(L"Cancel",L"取消"),IDCANCEL,right-274,foot,104,ACTION_HEIGHT);
    folderButton(dlg,tr(L"Use this folder",L"选择当前目录"),IDOK,right-158,foot,158,ACTION_HEIGHT);
    for (HWND c=GetWindow(dlg,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) {
        if (GetWindowLongW(c,GWL_STYLE)&WS_TABSTOP) SetWindowSubclass(c,folderKeys,1,0);
    }
    SetPropW(dlg,L"WivrePickerList",list);
    if (edit && list && GetDlgItem(dlg,IDOK) && GetDlgItem(dlg,IDCANCEL))
        SetPropW(GetWindow(dlg,GW_OWNER),L"WivreChooser",dlg);
    else {
        EndDialog(dlg,IDCANCEL);
        return;
    }
    nativeField(dlg,edit);
    WCHAR path[MAX_PATH];
    StringCchCopyW(path,MAX_PATH,s->current);
    s->current[0]=0;
    while (*path && !PathIsDirectoryW(path) && !PathIsRootW(path) && PathRemoveFileSpecW(path)) {}
    if (!*path || !PathIsDirectoryW(path)) SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,0,path);
    if (!showFolders(dlg,s,path,-1)) showFolders(dlg,s,L"",-1);
    // Open on the actual folder name. Ctrl+L and Alt+D still select the
    // whole path, without preselecting it when the dialog first appears.
    SetFocus(edit);
    int end=GetWindowTextLengthW(edit);
    SendMessage(edit,EM_SETSEL,end,end);
    SendMessage(edit,EM_SCROLLCARET,0,0);
}

static void folderCommand(HWND dlg,FolderState *s,int command,int event) {
    WCHAR path[MAX_PATH]={0};
    if (command==FOCUS_ADDRESS) {
        SetFocus(GetDlgItem(dlg,ADDRESS));
        SendDlgItemMessage(dlg,ADDRESS,EM_SETSEL,0,-1);
        return;
    }
    if (command==CAPTION_CLOSE || (command==IDCANCEL && !s->creating)) {
        EndDialog(dlg,IDCANCEL);
        return;
    }
    if (s->creating) {
        if (command==NEW_FOLDER || command==IDCANCEL) creationMode(dlg,s,FALSE);
        if (command==OPEN) makeFolder(dlg,s);
        return;
    }
    if (command==ADDRESS && event==EN_CHANGE && !s->updating) {
        s->editing=TRUE;
        s->selected[0]=0;
        SendDlgItemMessage(dlg,LIST,LB_SETCURSEL,(WPARAM)-1,0);
        previewFolder(dlg,s);
        return;
    }
    if (command==LIST) {
        if (event!=LBN_SELCHANGE && event!=LBN_DBLCLK) return;
        int index=SendDlgItemMessage(dlg,LIST,LB_GETCURSEL,0,0);
        if (s->editing) setAddress(dlg,s,s->current);
        s->selected[0]=0;
        if (index!=LB_ERR) {
            WCHAR name[MAX_PATH];
            if (SendDlgItemMessageW(dlg,LIST,LB_GETTEXT,index,(LPARAM)name)==LB_ERR ||
                !PathCombineW(path,*s->current ? s->current : NULL,name)) {
                EnableWindow(GetDlgItem(dlg,IDOK),FALSE);
                SetDlgItemTextW(dlg,DESTINATION,L"");
                note(dlg,tr(L"The path is too long.",L"路径过长。"));
                return;
            }
            StringCchCopyW(s->selected,MAX_PATH,path);
        }
        previewFolder(dlg,s);
        if (event==LBN_DBLCLK && *s->selected) showFolders(dlg,s,s->selected,-1);
        return;
    }
    if (command==GO_BACK || command==GO_FORWARD) {
        int index=s->cursor+(command==GO_BACK ? -1 : 1);
        if (index>=0 && index<s->count) showFolders(dlg,s,s->history[index],index);
        return;
    }
    if (command==NEW_FOLDER) {
        if (*s->current && !s->editing) creationMode(dlg,s,TRUE);
        return;
    }
    if (command==DRIVES) {
        showFolders(dlg,s,L"",-1);
        return;
    }
    if (command==HOME || command==PROGRAMS || command==DESKTOP_PLACE ||
        command==DOWNLOAD_PLACE || command==DOCUMENT_PLACE) {
        if (!shortcutPath(command,path)) {
            note(dlg,tr(L"Location unavailable.",L"此位置不可用。"));
            return;
        }
    } else if (command==UP) {
        if (!*s->current) return;
        StringCchCopyW(path,MAX_PATH,s->current);
        if (PathIsRootW(path) || !PathRemoveFileSpecW(path)) path[0]=0;
    } else if (command==OPEN || command==IDOK || command==USE_CURRENT) {
        BOOL valid=command==USE_CURRENT ? fullFolder(s->current,path) : chosenFolder(dlg,s,path);
        if (!valid || !PathIsDirectoryW(path)) {
            note(dlg,tr(L"Enter an existing absolute path.",L"请输入现有文件夹的完整路径。"));
            return;
        }
        if (command!=OPEN) {
            if (!installPath(path,s->result)) {
                note(dlg,tr(L"The path is too long.",L"路径过长。"));
                return;
            }
            EndDialog(dlg,IDOK);
            return;
        }
    } else return;
    showFolders(dlg,s,path,-1);
}

static INT_PTR CALLBACK folderProc(HWND dlg,UINT msg,WPARAM w,LPARAM l) {
    FolderState *s=(FolderState*)GetWindowLongPtr(dlg,DWLP_USER);
    switch(msg) {
    case WM_INITDIALOG:
        s=(FolderState*)l;
        SetWindowLongPtr(dlg,DWLP_USER,l);
        s->updating=TRUE;
        buildBrowser(dlg,s);
        return FALSE;
    case WM_SHOWWINDOW:
        if (w && s) PostMessageW(dlg,PICKER_RECHECK,0,0);
        break;
    case PICKER_RECHECK: {
        // The dialog was just painted. Only reconcile a late owner
        // disable or theme change; a second full theme pass here would
        // starve the first title and ribbon frames.
        HWND owner=GetWindow(dlg,GW_OWNER);
        BOOL layered=GetPropW(owner,L"WivreTransmission") && !GetPropW(dlg,L"WivreAcrylic") &&
            !IsWindowEnabled(owner) && transparencyEnabled();
        if (layered!=(GetPropW(dlg,L"WivreTransmission")!=NULL) ||
            layered!=((HWND)GetPropW(owner,L"WivreMasked")==dlg)) {
            pickerTransmission(dlg,layered);
            RedrawWindow(dlg,NULL,NULL,RDW_ERASE|RDW_INVALIDATE|RDW_FRAME|RDW_ALLCHILDREN);
        }
        return TRUE;
    }
    case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE: case WM_DWMCOMPOSITIONCHANGED:
    case WM_POWERBROADCAST: case WM_DISPLAYCHANGE:
        updateAppearance(GetWindow(dlg,GW_OWNER),dlg);
        break;
    case WM_DESTROY: {
        HWND owner=GetWindow(dlg,GW_OWNER);
        if ((HWND)GetPropW(owner,L"WivreChooser")==dlg) RemovePropW(owner,L"WivreChooser");
        restoreOwner(owner);
        break;
    }
    case WM_LBUTTONDOWN:
        ReleaseCapture();
        SendMessage(dlg,WM_NCLBUTTONDOWN,HTCAPTION,GetMessagePos());
        return TRUE;
    case WM_ERASEBKGND:
        backdrop(dlg,(HDC)w);
        return TRUE;
    case WM_CTLCOLORSTATIC: return (INT_PTR)material((HWND)l,(HDC)w);
    case WM_CTLCOLORLISTBOX: case WM_CTLCOLOREDIT: return (INT_PTR)fieldMaterial((HDC)w);
    case WM_MEASUREITEM:
        ((MEASUREITEMSTRUCT*)l)->itemHeight=px(30);
        return TRUE;
    case WM_DRAWITEM:
        folderItem((DRAWITEMSTRUCT*)l);
        return TRUE;
    case WM_CLOSE: EndDialog(dlg,IDCANCEL); return TRUE;
    case WM_COMMAND:
        if (s) folderCommand(dlg,s,LOWORD(w),HIWORD(w));
        return TRUE;
    }
    return FALSE;
}

static void chooseFolder(HWND page) {
    FolderState s={.path=GetDlgItem(page,1019)};
    if (GetWindowTextLengthW(s.path)<MAX_PATH) GetWindowTextW(s.path,s.current,MAX_PATH);
    HWND owner=GetAncestor(page,GA_ROOT);
    INT_PTR answer=DialogBoxParamW(plugin,MAKEINTRESOURCEW(102),owner,folderProc,(LPARAM)&s);
    // Fallback for creation or teardown failure, including a lost owner
    // relation during WM_DESTROY. Both cleanup operations are idempotent.
    RemovePropW(owner,L"WivreChooser");
    restoreOwner(owner);
    if (answer==IDOK) {
        SetFocus(s.path);
        revealLeaf(s.path,s.result);
    } else SetFocus(GetDlgItem(page,1001));
}
