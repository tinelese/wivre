// Each active transition belongs to one HWND. Stop ticking as soon as it
// settles, on destruction or when Windows turns off client-area animation.
enum { TICK=0x5756, FULL=1000 };
typedef struct {
    DWORD start, duration;
    int from, value, target;
    BOOL startOnShow;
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
        // NSIS paints child controls while the parent dialog is being built.
        // Count the heading entrance from the first visible frame, after the
        // modal window has finished changing its compositor and owner state.
        DWORD now=GetTickCount();
        if (t->startOnShow && motion) {
            if (!IsWindowVisible(h)) return 0;
            t->startOnShow=FALSE;
            t->start=now;
        }
        t->value=transitionValue(t,now);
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
            DWORD_PTR ref=0;
            BOOL first=!GetWindowSubclass(h,transitionProc,1,&ref);
            int reveal=animate(h,FULL,300);
            if (first && GetWindowSubclass(h,transitionProc,1,&ref))
                ((Transition*)ref)->startOnShow=TRUE;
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

// Common light model for the inset text field, quiet actions, and the
// positive action. Use the parent coordinates for the exposed glass at
// each corner. Preserve the native HWND hit area and keyboard focus.
enum { NEUTRAL, PRIMARY, OPTION, NAVIGATION, TEXT_FIELD, MIN_COMMAND, CLOSE_COMMAND,
       BACK_COMMAND, FORWARD_COMMAND, UP_COMMAND };
static inline float cornerDistance(float x,float y,float width,float height,float radius) {
    float a=min(x,width-x),b=min(y,height-y);
    if (a>=radius || b>=radius) return min(a,b);
    a-=radius;
    b-=radius;
    return radius-sqrtf(a*a+b*b);
}
static BOOL controlGlass(HWND h,HPAINTBUFFER buffer,RECT r,int role,int hot,BOOL down,BOOL focus,BOOL enabled) {
    RGBQUAD *bits=NULL;
    int stride=0;
    if (!buffer || contrastMode || FAILED(GetBufferedPaintBits(buffer,&bits,&stride)) ||
        !bits || stride<r.right) return FALSE;
    HWND root=GetAncestor(h,GA_ROOT);
    RECT win;
    GetWindowRect(h,&win);
    MapWindowPoints(NULL,root,(POINT*)&win,2);
    BOOL translucent=GetPropW(root,L"WivreAcrylic")!=NULL;
    MARGINS band=margins(root);
    float dip=96.0f/dpi,w=r.right*dip,height=r.bottom*dip;
    RECT frame;
    GetClientRect(root,&frame);
    int bandRight=frame.right-band.cxRightWidth,bandBottom=frame.bottom-band.cyBottomHeight;
    float hover=enabled ? hot*.001f : 0;
    BOOL primary=role==PRIMARY && enabled;
    for (int y=0;y<r.bottom;y++) {
        float v=(y+.5f)*dip,t=v/height,top=1-t;
        int iy=win.top+y;
        for (int x=0;x<r.right;x++) {
            int ix=win.left+x;
            float u=(x+.5f)*dip;
            float d=cornerDistance(u,v,w,height,7);
            Pigment base=smokedGlass(ix,iy,(ix+.5f)*dip,(iy+.5f)*dip,frame.right*dip,frame.bottom*dip);
            Pigment c=base;
            float shine=halo((u-.24f*w+.8f*v)*.027f);
            float frost=grain(ix,iy);
            if (role==TEXT_FIELD) {
                c=(Pigment){43,27,31,1};
                float innerEdge=unit(1.8f-d*.6f);
                c.r-=9*innerEdge; c.g-=6*innerEdge; c.b-=5*innerEdge;
            } else if (primary) {
                // A red core and a fine refracted rim. Keep the centre dark
                // enough for the system caption, including on hover.
                float beam=top*(21+8*shine)+shine*5;
                c=(Pigment){161+beam+23*hover+frost,35+beam*.55f+35*hover+frost,
                            24+beam*.44f+25*hover+frost,.98f};
            } else {
                float sheen=(10+13*top+5*shine+16*hover);
                if (role==NAVIGATION || role>=MIN_COMMAND) sheen*=.01f+.94f*hover;
                if (role==CLOSE_COMMAND) c.r+=103*hover;
                c.r+=1.35f*sheen; c.g+=.92f*sheen; c.b+=.95f*sheen;
                c.a+=role==NAVIGATION || role>=MIN_COMMAND ? .20f*hover : .08f+.10f*hover;
            }
            if (down) {
                c.r*=.79f; c.g*=.79f; c.b*=.8f;
            }
            float stroke=unit((1.45f-d)*1.3f);
            float spec=(.52f+.48f*top)*(.78f+.22f*shine);
            if (role==NAVIGATION || role>=MIN_COMMAND) stroke*=hover;
            if (focus && enabled) {
                stroke=unit((2.15f-d)*1.45f);
                c.r=blend(c.r,255,stroke);
                c.g=blend(c.g,primary ? 216 : 134,stroke);
                c.b=blend(c.b,primary ? 196 : 106,stroke);
            } else {
                float rim=stroke*spec*(primary ? 118 : 65);
                c.r+=rim; c.g+=rim*.64f; c.b+=rim*.56f;
            }
            c.a=blend(c.a,1,stroke);
            float cover=unit(.5f+d/dip);
            c.r=blend(base.r,c.r,cover); c.g=blend(base.g,c.g,cover); c.b=blend(base.b,c.b,cover);
            c.a=blend(base.a,c.a,cover);
            BOOL opaque=band.cxLeftWidth>=0 && ix>=band.cxLeftWidth && ix<bandRight &&
                iy>=band.cyTopHeight && iy<bandBottom;
            pigmentPixel(bits+y*stride+x,c,translucent && !opaque);
        }
    }
    return TRUE;
}

static void folderSymbol(HDC dc,int height,BOOL focused) {
    int ox=px(12),oy=(height-px(16))/2;
    POINT outline[]={{0,3},{1,2},{6,2},{8,4},{15,4},{16,5},{16,13},{15,14},{1,14},{0,13},{0,3}};
    for (int i=0;i<(int)ARRAYSIZE(outline);i++) {
        outline[i].x=ox+px(outline[i].x);
        outline[i].y=oy+px(outline[i].y);
    }
    COLORREF color=contrastMode ? GetSysColor(COLOR_WINDOWTEXT) : focused ? ACCENT : MUTED;
    HPEN pen=CreatePen(PS_SOLID,max(1,px(1)),color);
    HGDIOBJ previous=SelectObject(dc,pen);
    Polyline(dc,outline,ARRAYSIZE(outline));
    MoveToEx(dc,ox,oy+px(6),NULL);
    LineTo(dc,ox+px(16),oy+px(6));
    SelectObject(dc,previous);
    DeleteObject(pen);
}

// Only the non-client inset is custom. Keep native caret, IME and selection.
static LRESULT CALLBACK insetEdit(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR key,DWORD_PTR ref) {
    if (msg==WM_NCDESTROY) RemoveWindowSubclass(h,insetEdit,key);
    if (msg==WM_NCCALCSIZE) {
        LRESULT result=DefSubclassProc(h,msg,w,l);
        RECT *r=(RECT*)l;
        r->top+=px(8);
        r->bottom-=px(5);
        r->left+=px(32);
        r->right-=px(4);
        return result;
    }
    if (msg==WM_NCPAINT) {
        RECT r;
        GetWindowRect(h,&r);
        OffsetRect(&r,-r.left,-r.top);
        HDC dc=GetWindowDC(h);
        ExcludeClipRect(dc,px(32),px(8),r.right-px(4),r.bottom-px(5));
        BOOL focus=GetFocus()==h;
        HDC draw=NULL;
        HPAINTBUFFER buffer=contrastMode ? NULL : BeginBufferedPaint(dc,&r,BPBF_TOPDOWNDIB,NULL,&draw);
        if (!controlGlass(h,buffer,r,TEXT_FIELD,0,FALSE,focus,TRUE)) {
            if (buffer) EndBufferedPaint(buffer,FALSE);
            FillRect(dc,&r,fieldMaterial(dc));
        } else EndBufferedPaint(buffer,TRUE);
        folderSymbol(dc,r.bottom,focus);
        if (contrastMode) {
            FrameRect(dc,&r,GetSysColorBrush(COLOR_WINDOWTEXT));
            if (GetFocus()==h) {
                InflateRect(&r,-2,-2);
                FrameRect(dc,&r,GetSysColorBrush(COLOR_HIGHLIGHT));
            }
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

// Keep the localized HWND caption for UI Automation. The mark uses the
// actual device scale and does not depend on a symbol font being installed.
static void commandGlyph(HDC dc,HPAINTBUFFER buffer,RECT r,int role,BOOL enabled,BOOL down) {
    int size=px(14),cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2+(down ? 1 : 0);
    COLORREF ink=contrastMode ? GetSysColor(enabled ? COLOR_BTNTEXT : COLOR_GRAYTEXT) :
        enabled ? INK : RGB(155,129,132);
    int thickness=max(1,px(2));
    for (int i=0;i<size;i++) {
        int half=size/2,x=cx-half+i,y=cy-half+i;
        RECT mark={x,cy,x+1,cy+thickness};
        RECT second=mark;
        switch (role) {
        case CLOSE_COMMAND:
            mark.top=y;
            mark.bottom=y+thickness;
            second.top=cy+half-i;
            second.bottom=second.top+thickness;
            break;
        case BACK_COMMAND: case FORWARD_COMMAND:
            second.left=cx+(role==BACK_COMMAND ? -1 : 1)*(half-abs(i-half));
            second.right=second.left+thickness;
            second.top=y;
            second.bottom=y+1;
            break;
        case UP_COMMAND:
            mark=(RECT){cx,y,cx+thickness,y+1};
            second.top=cy-half+abs(i-half);
            second.bottom=second.top+thickness;
            break;
        }
        FillRect(dc,&mark,brush(dc,ink));
        FillRect(dc,&second,brush(dc,ink));
        if (buffer) {
            BufferedPaintSetAlpha(buffer,&mark,255);
            BufferedPaintSetAlpha(buffer,&second,255);
        }
    }
}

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
    if (role>=MIN_COMMAND && contrastMode) {
        FillRect(surface,&r,GetSysColorBrush(COLOR_BTNFACE));
        FrameRect(surface,&r,GetSysColorBrush(focused ? COLOR_HIGHLIGHT : COLOR_BTNTEXT));
        if (focused) {
            RECT cue=r;
            InflateRect(&cue,-px(3),-px(3));
            DrawFocusRect(surface,&cue);
        }
        commandGlyph(surface,buffer,r,role,enabled,down);
        if (buffer) BufferedPaintSetAlpha(buffer,NULL,255);
    } else if (role==OPTION) {
        option(h,surface,r,hot,buffer);
    } else {
        BOOL glass=controlGlass(h,buffer,r,role,hot,down,focused,enabled);
        if (!glass) {
            FillRect(surface,&r,brush(surface,role==PRIMARY ? RGB(172,46,32) : BUTTON_FACE));
            if (enabled && focused) FrameRect(surface,&r,brush(surface,ACCENT));
        }
        UINT flags=DT_VCENTER|DT_SINGLELINE;
        if (role==NAVIGATION) r.left+=px(12);
        else flags|=DT_CENTER;
        if (SendMessage(h,WM_QUERYUISTATE,0,0)&UISF_HIDEACCEL) flags|=DT_HIDEPREFIX;
        BOOL composed=glass && GetPropW(GetAncestor(h,GA_ROOT),L"WivreAcrylic");
        if (role>=MIN_COMMAND) commandGlyph(surface,buffer,r,role,enabled,down);
        else {
            if (down) OffsetRect(&r,0,1);
            caption(h,surface,r,enabled ? INK : MUTED,flags,composed);
        }
        if (buffer && !composed) BufferedPaintSetAlpha(buffer,NULL,255);
    }
    RestoreDC(surface,saved);
    if (buffer) EndBufferedPaint(buffer,TRUE);
}

// NSIS may re-enable either command after an error. Restore that command
// immediately without overriding its enabled state, text or default action.
static void progressCommand(HWND h,BOOL enabled) {
    if (!h || (GetDlgCtrlID(h)!=IDOK && GetDlgCtrlID(h)!=IDCANCEL) || !GetPropW(GetParent(h),L"WivreProgress")) return;
    if (GetDlgCtrlID(h)==IDCANCEL) EnableWindow(GetDlgItem(GetParent(h),CAPTION_CLOSE),enabled);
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
    } else if (!contrastMode || role>=MIN_COMMAND) {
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
