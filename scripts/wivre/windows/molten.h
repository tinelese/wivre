// One clock per top-level NSIS window. The confirmation prompt may live on
// the worker thread, so never share a mutable bitmap between the windows.
enum { FLOW_TIMER=0x574D, FLOW_PANEL=4906, FLOW_START=232, BAND_HEIGHT=40 };
typedef struct { float r,g,b,a; } Pigment;
typedef struct {
    int width,height,x,y;
    Pigment *base;
} FixedGlass;
typedef struct {
    HWND ribbon, gauge;
    FixedGlass top,track;
    DWORD previous, elapsed;
    BOOL active;
} Flow;

static Flow *flowFor(HWND root) {
    return (Flow*)GetPropW(root,L"WivreFlow");
}
static void syncFlow(HWND root,Flow *flow) {
    BOOL active=motion && !contrastMode && IsWindowVisible(root) &&
        IsWindowEnabled(root) && !IsIconic(root) && GetForegroundWindow()==root;
    if (active && !flow->active) {
        flow->previous=GetTickCount();
        flow->active=SetTimer(root,FLOW_TIMER,40,NULL)!=0;
    } else if (!active && flow->active) {
        KillTimer(root,FLOW_TIMER);
        flow->active=FALSE;
    }
}
static LRESULT CALLBACK flowProc(HWND root,UINT msg,WPARAM w,LPARAM l,UINT_PTR id,DWORD_PTR data) {
    Flow *flow=(Flow*)data;
    if (msg==WM_NCDESTROY) {
        KillTimer(root,FLOW_TIMER);
        RemovePropW(root,L"WivreFlow");
        RemoveWindowSubclass(root,flowProc,id);
        if (flow->top.base) HeapFree(GetProcessHeap(),0,flow->top.base);
        if (flow->track.base) HeapFree(GetProcessHeap(),0,flow->track.base);
        HeapFree(GetProcessHeap(),0,flow);
        return DefSubclassProc(root,msg,w,l);
    }
    if (msg==WM_TIMER && w==FLOW_TIMER) {
        syncFlow(root,flow);
        if (flow->active) {
            DWORD now=GetTickCount();
            flow->elapsed+=min(100u,now-flow->previous);
            flow->previous=now;
            if (IsWindowVisible(flow->ribbon)) InvalidateRect(flow->ribbon,NULL,FALSE);
            if (flow->gauge && IsWindowVisible(flow->gauge)) InvalidateRect(flow->gauge,NULL,FALSE);
        }
        return 0;
    }
    if (msg==WM_ACTIVATE || msg==WM_SIZE || msg==WM_ENABLE || msg==WM_SETTINGCHANGE ||
        msg==WM_SYSCOLORCHANGE || msg==WM_SHOWWINDOW || msg==WM_WINDOWPOSCHANGED) {
        LRESULT result=DefSubclassProc(root,msg,w,l);
        if (flowFor(root)==flow) syncFlow(root,flow);
        return result;
    }
    return DefSubclassProc(root,msg,w,l);
}
static void attachFlow(HWND root,HWND ribbon) {
    Flow *flow=HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(*flow));
    if (!flow) return;
    flow->ribbon=ribbon;
    if (!SetPropW(root,L"WivreFlow",flow) || !SetWindowSubclass(root,flowProc,1,(DWORD_PTR)flow)) {
        RemovePropW(root,L"WivreFlow");
        HeapFree(GetProcessHeap(),0,flow);
        return;
    }
    syncFlow(root,flow);
}

// All terms are in device-independent pixels. Write premultiplied BGRA on
// Windows' desktop acrylic. Opaque mode uses the same pigment and optics.
static inline float unit(float n) { return n<0 ? 0 : n>1 ? 1 : n; }
static inline float fade(float n) { n=unit(n); return n*n*(3-2*n); }
static inline float halo(float d) { return 1.0f/(1+d*d); }
static inline float magnitude(float v) { return v<0 ? -v : v; }
static inline float blend(float a,float b,float amount) { return a+(b-a)*amount; }
static inline BYTE channelValue(float c,float alpha) {
    return c<=0 ? 0 : (BYTE)((c>255 ? 255 : c)*alpha+0.5f);
}
static inline void pigmentPixel(RGBQUAD *p,Pigment c,BOOL acrylic) {
    float a=acrylic ? unit(c.a) : 1;
    p->rgbBlue=channelValue(c.b,a);
    p->rgbGreen=channelValue(c.g,a);
    p->rgbRed=channelValue(c.r,a);
    p->rgbReserved=(BYTE)(a*255+.5f);
}
static inline float grain(int x,int y) {
    // Static spatial grain, not temporal noise. It also breaks up banding
    // on the slow gradients when the compositor uses an 8-bit surface.
    UINT k=(UINT)x*0x45d9f3bu+(UINT)y*0x27d4eb2du;
    k=(k^(k>>16))*0x7feb352du;
    return (float)(k>>24)/127.5f-1;
}
static inline Pigment smokedGlass(int ix,int iy,float x,float y,float width,float height) {
    float dx=min(x,width-x),dy=min(y,height-y);
    x*=WIDTH/width;
    y*=HEIGHT/height;
    float top=unit(1-y/HEIGHT);
    float red=halo((x-568)*.0043f)*halo((y-19)*.0078f);
    float lower=halo((x-30)*.0042f)*halo((y-378)*.0104f);
    float wash=halo((x+.76f*y-636)*.0068f);
    float light=grain(ix,iy)*1.55f;
    float seam=halo((y-LINE)*.035f);
    Pigment c={
        32+13*top+40*red+18*lower+9*wash-4*seam+light,
        13+5*top+3*red+3*lower+3*wash-2*seam+light,
        18+4*top+4*red+4*lower+3*wash-2*seam+light,
        .605f-.068f*red-.031f*wash
    };
    // A single inner bevel follows the clipped edge, never the content.
    if (dx<FRAME_SHOULDER || dy<FRAME_SHOULDER) {
        float edge=min(dx,dy);
        if (dx<FRAME_SHOULDER && dy<FRAME_SHOULDER) {
            float a=FRAME_SHOULDER-dx,b=FRAME_SHOULDER-dy;
            edge=FRAME_SHOULDER-frameDistance(a,b);
        }
        float rim=unit(1.45f-magnitude(edge-.62f)*1.3f);
        float shine=(.48f+top*.52f)*(rim*56+12*halo(edge*.52f));
        c.r+=shine; c.g+=shine*.58f; c.b+=shine*.49f;
        c.a+=rim*.12f;
    }
    return c;
}

// Parameterise the stream along its length, then shear the folds across
// its thickness. Layers drift at different speeds under a frosted surface.
typedef struct {
    float centre,depth,mask,hot,foldA,foldB,foldC,swirl,drift;
} Current;
static Current currentAt(float x,float t) {
    float u=(x-FLOW_START)/(WIDTH-FLOW_START);
    float meander=sinf(x*.020f-t*.32f+.46f*sinf(x*.012f-t*.28f));
    float reach=sinf(x*.011f-t*.48f+1.12f);
    float curl=sinf(x*.041f-t*1.03f+meander*1.52f);
    float trail=sinf(x*.076f-t*1.86f+reach*2.4f+curl*.65f);
    Current a={
        63-43*u+meander*7.3f+reach*4.7f+curl*1.7f,
        10.5f+u*7.4f+reach*2.9f+curl*2.1f,
        fade((x-238)/142),
        .65f+.23f*curl+.12f*trail,
        .47f*reach+.27f*curl+.08f*trail,
        -.60f+.36f*meander+.17f*trail,
        .88f+.16f*curl+.34f*reach,
        sinf(x*.037f-t*.85f+reach*2.6f),x*.026f-t*.76f+meander*.23f
    };
    return a;
}
// Smooth value noise in advected coordinates. A dark crust separates
// adjoining folds. Only the glowing seams reach the accent colour.
static inline float eddies(float u,float v) {
    int x=(int)u,y=(int)v;
    if (u<x) --x;
    if (v<y) --y;
    float a=fade(u-x),b=fade(v-y);
    return blend(blend(grain(x,y),grain(x+1,y),a),blend(grain(x,y+1),grain(x+1,y+1),a),b);
}
static inline Pigment lavaVeil(Pigment c,Current a,float y,float boundary) {
    float mask=a.mask*fade((boundary-y)/21);
    float d=(y-a.centre)/a.depth;
    float plume=halo(d*.56f);
    // Soft radiance behind the veil. The dark current running alongside
    // the main fold keeps the brightest areas narrow and slightly sunken.
    float swirl=eddies(a.drift-.45f*d,d*1.42f+a.swirl*.47f);
    float fissure=eddies(a.drift*2.25f+swirl*.78f,d*3.6f-.58f*a.foldA);
    float flow=swirl*.6f+fissure*.18f;
    float twist=d-a.foldA+flow*.52f+a.swirl*.34f*halo((d-.25f)*2.6f);
    float fold=halo(twist*2.3f);
    float seam=halo((twist+.18f-.11f*fissure)*7.5f);
    float shell=halo((d-a.foldB-flow*.45f)*3.7f);
    float thread=halo((d-a.foldC+flow*.68f)*5.8f);
    float shade=halo((twist-.52f+flow*.17f)*4.3f)*(.7f+.28f*a.swirl);
    float liquid=unit(.64f+.69f*swirl+.32f*a.hot);
    float glow=(.32f+.71f*liquid)*fold+.31f*shell+.27f*thread;
    float fire=unit(seam*(.31f+.57f*a.hot+.42f*liquid)+.37f*thread*a.hot+.29f*shell*(1-a.swirl));
    float heat=mask*unit(.45f*plume+.65f*glow);
    float shadow=mask*shade;
    c.r+=mask*(48*plume+108*glow+43*fire)-55*shadow;
    c.g+=mask*(4*plume+23*glow+77*fire*fire)-13*shadow;
    c.b+=mask*(3*plume+3*glow+22*fire)-12*shadow;
    c.a+=heat*.31f;
    return c;
}

typedef struct {float energy,eddy,wave,glint; } Emission;
static Emission moltenAt(float x,float t,float head) {
    float a=sinf(x*.030f-t*1.50f);
    float b=sinf(x*.070f-t*3.40f+a*1.1f);
    float c=sinf(x*.123f-t*6.25f+b*.74f);
    float front=halo((head-x)*.097f);
    Emission v={ unit(.5f+.28f*a+.16f*b+.06f*c+.60f*front),
                 .8f*a+.34f*b+.20f*c, b+.38f*c, front };
    return v;
}
static inline Pigment moltenGauge(Pigment glass,Emission v,float xx,float yy,float length,float head) {
    float y=yy-BAND_HEIGHT*.5f;
    float d=magnitude(y);
    float edge=min(xx,length-xx);
    float arc=d-5;
    if (edge<5) arc=sqrtf((5-edge)*(5-edge)+d*d)-5;
    float inside=unit(.55f-arc);
    float under=fade((20-d)/5)*fade(edge/6);
    // Only completed material emits light. There is no extra progress from
    // the flowing texture, including when the installer pauses on a file.
    float flux=under*fade(head/7)*fade((head-xx+17)/24);
    float shine=flux*(.22f+.78f*v.energy);
    float top=halo((y+7)*.17f);
    float bounce=halo((y-8-v.eddy)*.25f)*fade((15-y)/5);
    float contact=under*halo((y-7)*.39f);
    float penumbra=flux*halo((y-10-v.energy*3)*.30f);
    float occlusion=contact*.48f+penumbra*(.21f+.48f*v.energy);
    float glow=shine*(top*102+bounce*58);
    glass.r=glass.r*(1-occlusion)+glow;
    glass.g=glass.g*(1-occlusion)+glow*(.20f+v.energy*.11f);
    glass.b=glass.b*(1-occlusion)+glow*.12f;
    glass.a+=.2f*shine+.18f*occlusion;
    // A light-catching lower lip and dark upper recess make the empty
    // portion easy to distinguish from both its shadow and the active fill.
    float lip=unit(1-magnitude(arc-.85f));
    float gleam=lip*(y>0 ? 37 : 17);
    glass.r+=gleam; glass.g+=gleam*.51f; glass.b+=gleam*.41f;
    if (inside>0) {
        float fill=xx<head ? 1 : 0;
        float ribbon=halo((y-v.eddy*1.83f+.54f*v.wave)*.66f);
        float strand=halo((y+1.55f+v.wave*.80f)*1.3f);
        float energy=unit(.31f*ribbon+.27f*strand+.58f*v.energy+.32f*v.glint-.08f);
        float reflection=unit(1.3f-magnitude(y+3.6f)*1.15f);
        float molten=energy*energy;
        float red=203+67*energy+31*reflection-32*unit((d-2)*.33f);
        float green=37+137*molten+44*reflection;
        float blue=21+44*molten+22*reflection;
        glass.r=blend(glass.r,blend(28+.95f*yy,red,fill),inside);
        glass.g=blend(glass.g,blend(12+.38f*yy,green,fill),inside);
        glass.b=blend(glass.b,blend(16+.38f*yy,blue,fill),inside);
        glass.a=blend(glass.a,fill ? 1 : .94f,inside);
    }
    return glass;
}

// Retain only the fixed tint, rim and frost in the two animated areas.
// A child may be moved or replaced on a new NSIS page. Keep its cache local
// to the owning window and rebuild it only if the pixel geometry changed.
static const Pigment *fixedPigment(FixedGlass *cache,POINT p,int width,int height,float dip,float frameW,float frameH) {
    if (width>4096 || height>512) return NULL;
    if (cache->width==width && cache->height==height && cache->x==p.x && cache->y==p.y) return cache->base;
    if (cache->base) HeapFree(GetProcessHeap(),0,cache->base);
    cache->base=HeapAlloc(GetProcessHeap(),0,width*height*sizeof(Pigment));
    cache->width=width;
    cache->height=height;
    cache->x=p.x;
    cache->y=p.y;
    if (cache->base) {
        for (int x=0;x<width;++x) {
            for (int y=0;y<height;++y) {
                int ix=x+p.x,iy=y+p.y;
                cache->base[x*height+y]=smokedGlass(ix,iy,(ix+.5f)*dip,(iy+.5f)*dip,frameW,frameH);
            }
        }
    }
    return cache->base;
}

// Paint directly into the top-down DIB which also receives static text.
// Gradient and grain positions are relative to the outer frame, so that
// child HWND edges don't reveal the boundaries of the GDI paint buffers.
enum { GLASS_FACE, GLASS_CURRENT, GLASS_PROGRESS };
static BOOL glassPixels(HWND h,HPAINTBUFFER buffer,int part,int value) {
    if (!buffer || contrastMode) return FALSE;
    int stride=0;
    RGBQUAD *bits=NULL;
    RECT r;
    GetClientRect(h,&r);
    if (r.right<=0 || r.bottom<=0 || FAILED(GetBufferedPaintBits(buffer,&bits,&stride)) ||
        !bits || stride<r.right) return FALSE;
    HWND root=GetAncestor(h,GA_ROOT);
    BOOL acrylic=GetPropW(root,L"WivreAcrylic")!=NULL;
    POINT offset={0};
    MapWindowPoints(h,root,&offset,1);
    float dip=96.0f/dpi;
    RECT box;
    GetClientRect(root,&box);
    float frameW=box.right*dip,frameH=box.bottom*dip;
    MARGINS m=margins(root);
    float seconds=0;
    Flow *flow=flowFor(root);
    const Pigment *base=NULL;
    if (flow && part!=GLASS_FACE) {
        base=fixedPigment(part==GLASS_CURRENT ? &flow->top : &flow->track,offset,r.right,r.bottom,dip,frameW,frameH);
        syncFlow(root,flow);
        if (motion) seconds=flow->elapsed*.001f;
    }
    float length=r.right*dip,head=MulDiv(value,r.right,1000)*dip;
    for (int x=0;x<r.right;++x) {
        int ix=offset.x+x;
        float local=(x+.5f)*dip,screen=(ix+.5f)*dip;
        Current current={0};
        Emission emission={0};
        if (part==GLASS_CURRENT) {
            current=currentAt(FLOW_START+local*(WIDTH-FLOW_START)/length,seconds);
            current.mask*=fade((length-local)/55);
        }
        if (part==GLASS_PROGRESS) emission=moltenAt(local,seconds,head);
        for (int y=0;y<r.bottom;++y) {
            int iy=offset.y+y;
            float row=(iy+.5f)*dip;
            Pigment c=base ? base[x*r.bottom+y] : smokedGlass(ix,iy,screen,row,frameW,frameH);
            if (part==GLASS_CURRENT) {
                // Fade the stream before the title commands and lower edge.
                c=lavaVeil(c,current,row*80/(r.bottom*dip),80);
            }
            if (part==GLASS_PROGRESS) c=moltenGauge(c,emission,local,(y+.5f)*dip,length,head);
            BOOL opaque=m.cxLeftWidth>=0 && ix>=m.cxLeftWidth && ix<box.right-m.cxRightWidth &&
                iy>=m.cyTopHeight && iy<box.bottom-m.cyBottomHeight;
            pigmentPixel(bits+y*stride+x,c,acrylic && !opaque);
        }
    }
#ifdef WIVRE_PREVIEW
    const WCHAR *counter=part==GLASS_FACE ? L"WivreFaces" : part==GLASS_CURRENT ? L"WivreRibbons" : L"WivreTracks";
    SetPropW(root,counter,(HANDLE)((UINT_PTR)GetPropW(root,counter)+1));
#endif
    return TRUE;
}
