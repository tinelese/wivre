// Hidden-window test of the pixels passed to the compositor. This does
// not emulate Desktop Acrylic or claim that the OS has enabled blurring.
#include <stdio.h>
#include <string.h>
#include "../windows/WivreUI.c"

static int inspect(HWND h,int pass) {
    RECT r;
    GetClientRect(h,&r);
    HDC target=CreateCompatibleDC(NULL), dc=NULL;
    HPAINTBUFFER buffer=BeginBufferedPaint(target,&r,BPBF_TOPDOWNDIB,NULL,&dc);
    int result=1;
    int stride=0,low=255,high=0;
    RGBQUAD *bits=NULL;
    if (!glassPixels(h,buffer,pass,630)) goto done;
    if (FAILED(GetBufferedPaintBits(buffer,&bits,&stride)) || !bits || stride<r.right) goto done;
    for (int y=0;y<r.bottom;y++) {
        for (int x=0;x<r.right;x++) {
            RGBQUAD p=bits[y*stride+x];
            int a=p.rgbReserved;
            if (a<128 || p.rgbRed>a || p.rgbGreen>a || p.rgbBlue>a) goto done;
            high=max(a,high);
            low=min(a,low);
        }
    }
    if (low>=210 || high<=low) goto done;
    if (pass==GLASS_FACE) {
        RGBQUAD tint=bits[128*stride+200];
        if (tint.rgbRed<tint.rgbGreen+15 || tint.rgbReserved>205) goto done;
    }
    if (pass==GLASS_PROGRESS) {
        RGBQUAD lit=bits[20*stride+240],unlit=bits[20*stride+400];
        if (lit.rgbReserved!=255 || lit.rgbRed<180 || unlit.rgbRed>90) goto done;
    }
    printf("PASS premultiplied glass buffer %d (%ld x %ld, stride %d), alpha %d..%d\n",
        pass,r.right,r.bottom,stride,low,high);
    result=0;
done:
    if (result) fprintf(stderr,"Glass pass %d failed, bounds %ldx%ld, stride %d, alpha %d..%d\n",
        pass,r.right,r.bottom,stride,low,high);
    if (buffer) EndBufferedPaint(buffer,FALSE);
    DeleteDC(target);
    return result;
}

// Exercise the actual margins, non-client inset and full paint path at
// fractional scale. The test host itself may only support constant opacity.
static int inspectLocation(HWND root,HINSTANCE instance,int density) {
    dpi=density;
    SetWindowPos(root,NULL,0,0,px(WIDTH),px(HEIGHT),SWP_NOZORDER|SWP_NOACTIVATE);
    int top=px(BODY)+px(79),left=px(PAD);
    HWND edit=CreateWindowW(L"EDIT",L"",WS_CHILD,left,top,px(424),px(42),root,NULL,instance,NULL);
    int buttonX=left+px(434);
    HWND browse=CreateWindowW(L"BUTTON",L"",WS_CHILD,buttonX,top,px(110),px(42),root,NULL,instance,NULL);
    if (!edit || !browse) return 1;
    inset(edit);
    SetPropW(root,L"WivreField",edit);
    MARGINS m=margins(root);
    RECT frame,entry,button;
    GetClientRect(root,&frame);
    GetClientRect(edit,&entry);
    GetClientRect(browse,&button);
    MapWindowPoints(edit,root,(POINT*)&entry,2);
    int failed=1,stride=0;
    RGBQUAD *bits=NULL;
    HDC target=CreateCompatibleDC(NULL),dc=NULL;
    HPAINTBUFFER surface=BeginBufferedPaint(target,&frame,BPBF_TOPDOWNDIB,NULL,&dc);
    if (!surface || m.cxLeftWidth!=entry.left || frame.right-m.cxRightWidth!=entry.right ||
        m.cyTopHeight!=entry.top || frame.bottom-m.cyBottomHeight!=entry.bottom ||
        entry.right>=buttonX || entry.left<=left) goto done;
    paintSurface(root,dc,surface);
    if (FAILED(GetBufferedPaintBits(surface,&bits,&stride)) || !bits || stride<frame.right) goto done;
    if (bits[entry.top*stride+entry.left].rgbReserved!=255) goto done;
    for (int y=top-2;y<top+px(42)+2;y++) {
        for (int x=left+px(424);x<buttonX;x++) {
            if (bits[y*stride+x].rgbReserved>=205) goto done;
        }
    }
    RGBQUAD corner=bits[top*stride+buttonX];
    EndBufferedPaint(surface,FALSE);
    surface=BeginBufferedPaint(target,&button,BPBF_TOPDOWNDIB,NULL,&dc);
    if (!surface || !controlGlass(browse,surface,button,NEUTRAL,0,FALSE,FALSE,TRUE) ||
        FAILED(GetBufferedPaintBits(surface,&bits,&stride)) || !bits) goto done;
    if (memcmp(&corner,&bits[0],sizeof(corner)) || bits[(button.bottom/2)*stride+button.right/2].rgbReserved>=255) goto done;
    failed=0;
done:
    if (surface) EndBufferedPaint(surface,FALSE);
    DeleteDC(target);
    RemovePropW(root,L"WivreField");
    DestroyWindow(edit);
    DestroyWindow(browse);
    printf("%s %d dpi native edit bounds, translucent gap and matching Browse corner\n",failed ? "FAIL" : "PASS",density);
    return failed;
}

int main(void) {
    dpi=96;
    if (FAILED(BufferedPaintInit())) return 11;
    HINSTANCE instance=GetModuleHandleW(NULL);
    HWND root=CreateWindowW(L"STATIC",L"",WS_POPUP,0,0,WIDTH,HEIGHT,NULL,NULL,instance,NULL);
    HWND ribbon=CreateWindowW(L"STATIC",L"",WS_CHILD,FLOW_START,0,WIDTH-FLOW_START,80,root,NULL,instance,NULL);
    HWND bar=CreateWindowW(L"STATIC",L"",WS_CHILD,PAD,BODY+40,CONTENT,BAND_HEIGHT,root,NULL,instance,NULL);
    if (!root) return 12;
    if (!ribbon || !bar) return 13;
    if (!SetPropW(root,L"WivreAcrylic",(HANDLE)1)) return 14;
    int error=inspect(root,GLASS_FACE) || inspect(ribbon,GLASS_CURRENT) || inspect(bar,GLASS_PROGRESS);
    if (!error) error=inspectLocation(root,instance,96) || inspectLocation(root,instance,120) ||
                      inspectLocation(root,instance,144);
    DestroyWindow(root);
    BufferedPaintUnInit();
    if (error) fprintf(stderr,"Invalid installer tint or premultiplied alpha\n");
    return error;
}
