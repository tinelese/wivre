// Each active transition belongs to one HWND. Stop ticking as soon as it
// settles, on destruction or when Windows turns off client-area animation.
enum { TICK=0x5756, FULL=1000 };
typedef struct {
    DWORD start, duration;
    int from, value, target;
} Transition;

static int transitionValue(const Transition *t,DWORD now) {
    DWORD elapsed=now-t->start;
    if (!motion || elapsed>=t->duration) return t->target;
    int left=(int)(t->duration-elapsed);
    return t->target+MulDiv(t->from-t->target,left*left,t->duration*t->duration);
}
static LRESULT CALLBACK transitionProc(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    Transition *t=(Transition*)ref;
    if (msg==WM_TIMER && w==TICK) {
        t->value=transitionValue(t,GetTickCount());
        if (t->value==t->target) {
            KillTimer(h,TICK);
            t->duration=0;
        }
        InvalidateRect(h,NULL,FALSE);
        return 0;
    }
    if (msg==WM_NCDESTROY) {
        KillTimer(h,TICK);
        RemoveWindowSubclass(h,transitionProc,key);
        HeapFree(GetProcessHeap(),0,t);
    }
    return DefSubclassProc(h,msg,w,l);
}
static int animate(HWND h,int target,DWORD duration) {
    DWORD_PTR ref=0;
    if (!GetWindowSubclass(h,transitionProc,1,&ref)) {
        if (!motion) return target;
        Transition *t=HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(*t));
        if (!t) return target;
        if (!SetWindowSubclass(h,transitionProc,1,(DWORD_PTR)t)) {
            HeapFree(GetProcessHeap(),0,t);
            return target;
        }
        ref=(DWORD_PTR)t;
    }
    Transition *t=(Transition*)ref;
    if (!motion) {
        KillTimer(h,TICK);
        t->duration=0;
        t->value=t->target=target;
    } else if (t->target!=target) {
        // NSIS can send successive file updates faster than WM_TIMER.
        // Retarget from the current position without postponing the next tick.
        DWORD now=GetTickCount();
        BOOL ticking=t->duration!=0;
        t->value=transitionValue(t,now);
        t->from=t->value;
        t->start=now;
        t->target=target;
        if (ticking || SetTimer(h,TICK,16,NULL)) t->duration=duration;
        else t->value=target;
    }
    return t->value;
}
static COLORREF mix(COLORREF a,COLORREF b,int t) {
    return RGB(GetRValue(a)+MulDiv(GetRValue(b)-GetRValue(a),t,FULL),
               GetGValue(a)+MulDiv(GetGValue(b)-GetGValue(a),t,FULL),
               GetBValue(a)+MulDiv(GetBValue(b)-GetBValue(a),t,FULL));
}

// DrawThemeTextEx supplies premultiplied text on the DWM surface. Preserve
// the original STATIC windows and their names for UI Automation.
static void caption(HWND h,HDC dc,RECT r,COLORREF color,UINT flags,BOOL composited) {
    WCHAR text[1024];
    GetWindowTextW(h,text,ARRAYSIZE(text));
    HFONT font=(HFONT)SendMessageW(h,WM_GETFONT,0,0);
    if (font) SelectObject(dc,font);
    SetTextColor(dc,color);
    SetBkMode(dc,TRANSPARENT);
    if (composited) {
        HTHEME theme=OpenThemeData(h,L"WINDOW");
        if (theme) {
            DTTOPTS options={.dwSize=sizeof(options),.dwFlags=DTT_COMPOSITED|DTT_TEXTCOLOR,.crText=color};
            HRESULT result=DrawThemeTextEx(theme,dc,0,0,text,-1,flags,&r,&options);
            CloseThemeData(theme);
            if (SUCCEEDED(result)) return;
        }
    }
    DrawTextW(dc,text,-1,&r,flags);
}

enum { NORMAL_TEXT, MUTED_TEXT, TITLE_TEXT, BRAND_TEXT, STATUS_TEXT, CURRENT_TEXT };
static LRESULT CALLBACK labelProc(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR role) {
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,labelProc,key);
    if (msg==WM_ERASEBKGND) return TRUE;
    if (msg==WM_LBUTTONDOWN && (role==BRAND_TEXT || role==TITLE_TEXT || role==CURRENT_TEXT)) {
        ReleaseCapture();
        SendMessageW(GetAncestor(h,GA_ROOT),WM_NCLBUTTONDOWN,HTCAPTION,GetMessagePos());
        return 0;
    }
    if (msg==WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc=BeginPaint(h,&ps), surface=NULL;
        RECT r;
        GetClientRect(h,&r);
        HPAINTBUFFER buffer=BeginBufferedPaint(dc,&r,BPBF_TOPDOWNDIB,NULL,&surface);
        if (!buffer) surface=dc;
        int saved=SaveDC(surface);
        paintSurface(h,surface,buffer);
        COLORREF color=(role==MUTED_TEXT || role==STATUS_TEXT) ? MUTED : INK;
        UINT flags=DT_LEFT|DT_WORDBREAK|DT_NOPREFIX;
        if (role==BRAND_TEXT) {
            if (!contrastMode && mark) {
                DrawIconEx(surface,px(PAD),px(20),mark,px(40),px(40),0,NULL,DI_NORMAL);
                r.left=px(PAD+52);
            } else r.left=px(PAD);
            flags=DT_SINGLELINE|DT_VCENTER|DT_NOPREFIX;
        } else if (role==TITLE_TEXT) {
            int reveal=animate(h,FULL,220);
            color=mix(BASE,INK,reveal);
            r.top+=MulDiv(px(7),FULL-reveal,FULL);
        } else if (role==STATUS_TEXT) {
            flags=DT_LEFT|DT_SINGLELINE|DT_PATH_ELLIPSIS|DT_NOPREFIX;
        }
        if (contrastMode) color=GetSysColor(COLOR_WINDOWTEXT);
        if (role!=CURRENT_TEXT) caption(h,surface,r,color,flags,buffer && GetPropW(GetAncestor(h,GA_ROOT),L"WivreAcrylic"));
        RestoreDC(surface,saved);
        if (buffer) EndBufferedPaint(buffer,TRUE);
        EndPaint(h,&ps);
        return 0;
    }
    if (msg==WM_SETTEXT) {
        LRESULT result=DefSubclassProc(h,msg,w,l);
        InvalidateRect(h,NULL,FALSE);
        return result;
    }
    return DefSubclassProc(h,msg,w,l);
}
static void labelStyle(HWND h,int role) {
    if (h) SetWindowSubclass(h,labelProc,1,role);
}

// Only the non-client inset is custom. Keep native caret, IME and selection.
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
        FillRect(dc,&r,fieldMaterial(dc));
        if (contrastMode) {
            FrameRect(dc,&r,GetSysColorBrush(COLOR_WINDOWTEXT));
            if (GetFocus()==h) {
                InflateRect(&r,-2,-2);
                FrameRect(dc,&r,GetSysColorBrush(COLOR_HIGHLIGHT));
            }
        } else {
            BOOL focus=GetFocus()==h;
            r.top=r.bottom-max(1,px(focus ? 2 : 1));
            FillRect(dc,&r,brush(dc,focus ? ACCENT : EDGE));
        }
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

static void option(HWND h,HDC dc,RECT r,int hot,HPAINTBUFFER buffer) {
    BOOL checked=SendMessage(h,BM_GETCHECK,0,0)==BST_CHECKED;
    RECT box={0,px(6),px(18),px(24)};
    paintSurface(h,dc,buffer);
    FillRect(dc,&box,brush(dc,checked ? ACCENT : PANEL));
    if (!checked || GetFocus()==h) FrameRect(dc,&box,brush(dc,GetFocus()==h ? INK : MUTED));
    if (checked) {
        HPEN pen=CreatePen(PS_SOLID,max(2,px(2)),BASE);
        HGDIOBJ old=SelectObject(dc,pen);
        POINT tick[]={{px(4),px(15)},{px(8),px(19)},{px(14),px(11)}};
        Polyline(dc,tick,ARRAYSIZE(tick));
        SelectObject(dc,old);
        DeleteObject(pen);
    }
    if (buffer) BufferedPaintSetAlpha(buffer,&box,255);
    r.left=px(30);
    UINT flags=DT_LEFT|DT_VCENTER|DT_SINGLELINE;
    if (SendMessage(h,WM_QUERYUISTATE,0,0)&UISF_HIDEACCEL) flags|=DT_HIDEPREFIX;
    caption(h,dc,r,mix(INK,ACCENT,hot),flags,buffer && GetPropW(GetAncestor(h,GA_ROOT),L"WivreAcrylic"));
}

enum { NEUTRAL, PRIMARY, OPTION, NAVIGATION };
static void paintButton(HWND h,HDC dc,int role) {
    RECT r;
    GetClientRect(h,&r);
    HDC surface=NULL;
    HPAINTBUFFER buffer=BeginBufferedPaint(dc,&r,BPBF_TOPDOWNDIB,NULL,&surface);
    if (!buffer) surface=dc;
    int saved=SaveDC(surface);
    BOOL enabled=IsWindowEnabled(h);
    BOOL down=(SendMessage(h,BM_GETSTATE,0,0)&BST_PUSHED)!=0;
    BOOL focused=GetFocus()==h;
    int hot=animate(h,enabled && GetPropW(h,L"WivreHover") ? FULL : 0,180);
    if (role==OPTION) {
        option(h,surface,r,hot,buffer);
    } else {
        COLORREF fill=role==PRIMARY ? mix(ACCENT,RGB(255,173,149),hot)
            : mix(role==NAVIGATION ? BASE : BUTTON_FACE,RGB(104,54,56),hot);
        if (down) fill=role==PRIMARY ? RGB(235,108,81) : PANEL;
        if (!enabled) fill=PANEL;
        FillRect(surface,&r,brush(surface,fill));
        if (focused && enabled) {
            RECT border=r;
            InflateRect(&border,-px(2),-px(2));
            FrameRect(surface,&border,brush(surface,role==PRIMARY ? BASE : INK));
        }
        UINT flags=DT_VCENTER|DT_SINGLELINE;
        if (role==NAVIGATION) r.left+=px(12);
        else flags|=DT_CENTER;
        if (SendMessage(h,WM_QUERYUISTATE,0,0)&UISF_HIDEACCEL) flags|=DT_HIDEPREFIX;
        if (down) OffsetRect(&r,0,1);
        caption(h,surface,r,!enabled ? MUTED : role==PRIMARY ? BASE : INK,flags,FALSE);
        if (buffer) BufferedPaintSetAlpha(buffer,NULL,255);
    }
    RestoreDC(surface,saved);
    if (buffer) EndBufferedPaint(buffer,TRUE);
}

// NSIS may re-enable either command after an error. Restore that command
// immediately without overriding its enabled state, text or default action.
static void progressCommand(HWND h,BOOL enabled) {
    if (!h || (GetDlgCtrlID(h)!=IDOK && GetDlgCtrlID(h)!=IDCANCEL) || !GetPropW(GetParent(h),L"WivreProgress")) return;
    int width=GetDlgCtrlID(h)==IDOK ? 144 : 104;
    SetWindowPos(h,NULL,0,0,enabled ? px(width) : 0,enabled ? px(ACTION_HEIGHT) : 0,
        SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE);
}

static LRESULT CALLBACK button(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR role) {
    if (msg==WM_ENABLE) progressCommand(h,(BOOL)w);
    if (msg==WM_NCDESTROY) {
        RemovePropW(h,L"WivreHover");
        RemoveWindowSubclass(h,button,key);
    } else if (msg==WM_MOUSELEAVE) {
        RemovePropW(h,L"WivreHover");
        InvalidateRect(h,NULL,FALSE);
    } else if (!contrastMode) {
        switch (msg) {
        case WM_MOUSEMOVE:
            if (!GetPropW(h,L"WivreHover")) {
                TRACKMOUSEEVENT tracking={sizeof(tracking),TME_LEAVE,h,0};
                if (TrackMouseEvent(&tracking)) {
                    flag(h,L"WivreHover",TRUE);
                    InvalidateRect(h,NULL,FALSE);
                }
            }
            break;
        case WM_ERASEBKGND: return TRUE;
        case WM_PAINT: {
            PAINTSTRUCT ps;
            HDC dc=BeginPaint(h,&ps);
            paintButton(h,dc,role);
            EndPaint(h,&ps);
            return 0;
        }
        case WM_PRINTCLIENT:
            paintButton(h,(HDC)w,role);
            return 0;
        case WM_SETFOCUS: case WM_KILLFOCUS: case WM_ENABLE: case WM_SETTEXT:
        case WM_UPDATEUISTATE: case BM_SETCHECK: case BM_SETSTATE: case BM_SETSTYLE:
            InvalidateRect(h,NULL,FALSE);
            break;
        }
    }
    return DefSubclassProc(h,msg,w,l);
}
static void style(HWND h,int role) {
    if (h) SetWindowSubclass(h,button,1,role);
}

static LRESULT CALLBACK progressBar(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) {
        Flow *flow=flowFor(GetAncestor(h,GA_ROOT));
        if (flow && flow->gauge==h) flow->gauge=NULL;
        RemoveWindowSubclass(h,progressBar,key);
    }
    if (msg==WM_ERASEBKGND) return 1;
    if (msg==WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc=BeginPaint(h,&ps),surface=NULL;
        RECT r;
        GetClientRect(h,&r);
        HPAINTBUFFER buffer=BeginBufferedPaint(dc,&r,BPBF_TOPDOWNDIB,NULL,&surface);
        if (!buffer) surface=dc;
        int now=(int)SendMessage(h,PBM_GETPOS,0,0), low=(int)SendMessage(h,PBM_GETRANGE,TRUE,0);
        int high=(int)SendMessage(h,PBM_GETRANGE,FALSE,0);
        int target=high>low ? MulDiv(min(high,max(low,now))-low,FULL,high-low) : 0;
        int value=animate(h,target,160);
        if (!glassPixels(h,buffer,GLASS_PROGRESS,value)) {
            FillRect(surface,&r,brush(surface,contrastMode ? GetSysColor(COLOR_WINDOW) : BASE));
            r.top+=px(15);
            r.bottom-=px(15);
            if (contrastMode) {
                FrameRect(surface,&r,GetSysColorBrush(COLOR_WINDOWTEXT));
                InflateRect(&r,-1,-1);
            } else FillRect(surface,&r,brush(surface,EDGE));
            if (value>0) {
                r.right=r.left+MulDiv(value,r.right-r.left,FULL);
                FillRect(surface,&r,brush(surface,contrastMode ? GetSysColor(COLOR_HIGHLIGHT) : ACCENT));
            }
            if (buffer) BufferedPaintSetAlpha(buffer,NULL,255);
        }
        if (buffer) EndBufferedPaint(buffer,TRUE);
        EndPaint(h,&ps);
        return 0;
    }
    return DefSubclassProc(h,msg,w,l);
}
