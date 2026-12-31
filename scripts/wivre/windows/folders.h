// Use the Windows Common Item Dialog. NSIS owns the edit and performs the
// same path and free-space validation for typed and selected destinations.
static BOOL folderPath(const WCHAR *path,WCHAR full[MAX_PATH]) {
    if (!path || lstrlenW(path)<3) return FALSE;
    BOOL drive=PathGetDriveNumberW(path)>=0 && (path[2]==L'\\' || path[2]==L'/');
    BOOL unc=PathIsUNCW(path) && path[2]!=L'.' && path[2]!=L'?';
    if ((!drive && !unc) || wcspbrk(path,L"\"<>|*?") || wcschr(path+(drive ? 2 : 0),L':')) return FALSE;
    DWORD length=GetFullPathNameW(path,MAX_PATH,full,NULL);
    if (!length || length>=MAX_PATH) return FALSE;
    PathRemoveBackslashW(full);
    return TRUE;
}
static BOOL installPath(const WCHAR *folder,WCHAR target[MAX_PATH]) {
    if (!folderPath(folder,target)) return FALSE;
    if (!lstrcmpiW(PathFindFileNameW(target),L"Wivre")) return TRUE;
    return lstrlenW(target)+6<MAX_PATH && PathAppendW(target,L"Wivre");
}

static void initialFolder(IFileOpenDialog *dialog,HWND edit) {
    WCHAR typed[MAX_PATH],path[MAX_PATH];
    if (GetWindowTextLengthW(edit)>=MAX_PATH || !GetWindowTextW(edit,typed,MAX_PATH) ||
        !folderPath(typed,path)) return;
    // A new installation normally has no Wivre subdirectory yet.
    while (!PathIsDirectoryW(path)) {
        if (PathIsRootW(path) || !PathRemoveFileSpecW(path) || !path[0]) return;
    }
    IShellItem *start=NULL;
    if (SUCCEEDED(SHCreateItemFromParsingName(path,NULL,&IID_IShellItem,(void**)&start))) {
        IFileOpenDialog_SetFolder(dialog,start);
        IShellItem_Release(start);
    }
}

static HRESULT pickDirectory(HWND owner,HWND edit,WCHAR target[MAX_PATH]) {
    IFileOpenDialog *dialog=NULL;
    HRESULT hr=CoCreateInstance(&CLSID_FileOpenDialog,NULL,CLSCTX_INPROC_SERVER,
        &IID_IFileOpenDialog,(void**)&dialog);
    if (FAILED(hr)) return hr;
    FILEOPENDIALOGOPTIONS options=0;
    hr=IFileOpenDialog_GetOptions(dialog,&options);
    if (SUCCEEDED(hr)) hr=IFileOpenDialog_SetOptions(dialog,options |
        FOS_PICKFOLDERS|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST|FOS_NOCHANGEDIR|FOS_DONTADDTORECENT);
    if (SUCCEEDED(hr)) {
        IFileOpenDialog_SetTitle(dialog,tr(L"Choose the installation folder",L"选择安装目录"));
        initialFolder(dialog,edit);
        hr=IFileOpenDialog_Show(dialog,owner);
    }
    IShellItem *item=NULL;
    if (SUCCEEDED(hr)) hr=IFileOpenDialog_GetResult(dialog,&item);
    if (SUCCEEDED(hr)) {
        PWSTR path=NULL;
        hr=IShellItem_GetDisplayName(item,SIGDN_FILESYSPATH,&path);
        if (SUCCEEDED(hr) && (!installPath(path,target) ||
            lstrlenW(target)>(int)SendMessageW(edit,EM_GETLIMITTEXT,0,0))) {
            hr=HRESULT_FROM_WIN32(ERROR_FILENAME_EXCED_RANGE);
        }
        CoTaskMemFree(path);
        IShellItem_Release(item);
    }
    IFileOpenDialog_Release(dialog);
    return hr;
}

static void chooseFolder(HWND page) {
    HWND owner=GetAncestor(page,GA_ROOT),edit=GetDlgItem(page,1019);
    if (!edit || !IsWindowEnabled(owner) || GetPropW(owner,L"WivreChooser")) return;
    flag(owner,L"WivreChooser",TRUE);
    WCHAR target[MAX_PATH]={0};
    HRESULT hr=CoInitializeEx(NULL,COINIT_APARTMENTTHREADED|COINIT_DISABLE_OLE1DDE);
    if (SUCCEEDED(hr)) {
        hr=pickDirectory(owner,edit,target);
        CoUninitialize();
    }
    RemovePropW(owner,L"WivreChooser");
    if (!IsWindow(edit)) return;
    if (SUCCEEDED(hr) && target[0]) {
        SetWindowTextW(edit,target);
        SetFocus(edit);
        int end=GetWindowTextLengthW(edit);
        SendMessageW(edit,EM_SETSEL,end,end);
        SendMessageW(edit,EM_SCROLLCARET,0,0);
    } else {
        if (FAILED(hr) && hr!=HRESULT_FROM_WIN32(ERROR_CANCELLED)) {
            MessageBoxW(owner,hr==HRESULT_FROM_WIN32(ERROR_FILENAME_EXCED_RANGE) ?
                tr(L"Choose a shorter installation path.",L"请选择更短的安装路径。") :
                tr(L"Could not open this folder. Enter a path in the installer.",L"无法打开此文件夹。请在安装程序中输入路径。"),
                L"Wivre Desktop",MB_OK|MB_ICONWARNING);
        }
        SetFocus(GetDlgItem(page,1001));
    }
}
