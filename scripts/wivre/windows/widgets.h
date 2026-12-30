// Preserve native caret, IME, selection, and accessibility in the path field.
static LRESULT CALLBACK insetEdit(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,insetEdit,key);
    if (msg==WM_NCCALCSIZE) {
        LRESULT result=DefSubclassProc(h,msg,w,l);
        RECT *r=(RECT*)l;
        r->top+=px(8);
        r->bottom-=px(5);
        r->left+=px(4);
        r->right-=px(4);
        return result;
    }
    if (msg==WM_NCPAINT) {
        RECT r;
        GetWindowRect(h,&r);
        OffsetRect(&r,-r.left,-r.top);
        HDC dc=GetWindowDC(h);
        ExcludeClipRect(dc,px(4),px(8),r.right-px(4),r.bottom-px(5));
        // Exclude the live caret and IME. Blend the inset and its outer
        // corners against the same glass as the chooser and command buttons.
        if (contrastMode) {
            FillRect(dc,&r,GetSysColorBrush(COLOR_WINDOW));
            FrameRect(dc,&r,GetSysColorBrush(COLOR_WINDOWTEXT));
            if (GetFocus()==h) {
                InflateRect(&r,-2,-2);
                FrameRect(dc,&r,GetSysColorBrush(COLOR_HIGHLIGHT));
            }
        } else glassRect(h,dc,r,PANEL,GetFocus()==h ? CORAL : RGB(100,77,87),FALSE,TRUE);
        ReleaseDC(h,dc);
        return 0;
    }
    if (msg==WM_SETFOCUS || msg==WM_KILLFOCUS) {
        LRESULT result=DefSubclassProc(h,msg,w,l);
        RedrawWindow(h,NULL,NULL,RDW_FRAME|RDW_INVALIDATE);
        return result;
    }
    return DefSubclassProc(h,msg,w,l);
}
static void inset(HWND h) {
    SetWindowSubclass(h,insetEdit,1,0);
    SetWindowPos(h,NULL,0,0,0,0,SWP_NOACTIVATE|SWP_NOMOVE|SWP_NOSIZE|SWP_NOZORDER|SWP_FRAMECHANGED);
}

static void option(HWND h,HDC dc,RECT r,BOOL hot) {
    BOOL checked = SendMessage(h,BM_GETCHECK,0,0)==BST_CHECKED;
    RECT track={px(1),px(5),px(39),px(27)};
    pill(h,dc,track,checked?CORAL:PANEL,GetFocus()==h ? INK:RGB(129,95,103),checked);
    RECT thumb={checked?px(20):px(4),px(8),checked?px(36):px(20),px(24)};
    pill(h,dc,thumb,checked?PANEL:INK,checked?PANEL:INK,FALSE);
    WCHAR label[256];
    GetWindowTextW(h,label,ARRAYSIZE(label));
    SetBkMode(dc,TRANSPARENT);
    SelectObject(dc,fonts[0]);
    SetTextColor(dc,hot ? CORAL:INK);
    r.left+=px(52);
    DrawTextW(dc,label,-1,&r,DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_HIDEPREFIX);
}

static LRESULT CALLBACK progressBar(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,progressBar,key);
    if (msg==WM_ERASEBKGND) return 1;
    if (msg==WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc=BeginPaint(h,&ps);
        RECT r;
        GetClientRect(h,&r);
        int now=(int)SendMessage(h,PBM_GETPOS,0,0), low=(int)SendMessage(h,PBM_GETRANGE,TRUE,0);
        int high=(int)SendMessage(h,PBM_GETRANGE,FALSE,0);
        backdrop(h,dc);
        if (contrastMode) {
            FrameRect(dc,&r,GetSysColorBrush(COLOR_WINDOWTEXT));
            InflateRect(&r,-2,-2);
            if (now>low && high>low) {
                r.right=r.left+MulDiv(now-low,r.right-r.left,high-low);
                FillRect(dc,&r,GetSysColorBrush(COLOR_HIGHLIGHT));
            }
        } else {
            pill(h,dc,r,PANEL,RGB(104,75,81),FALSE);
            if (now>low && high>low) {
                r.right=max(px(12),MulDiv(now-low,r.right,high-low));
                pill(h,dc,r,RGB(250,87,65),CORAL,TRUE);
            }
        }
        EndPaint(h,&ps);
        return 0;
    }
    return DefSubclassProc(h,msg,w,l);
}
