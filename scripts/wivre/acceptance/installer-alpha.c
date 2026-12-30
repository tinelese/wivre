// Hidden-window test of the pixels passed to the compositor. This does
// not emulate Desktop Acrylic or claim that the OS has enabled blurring.
#include <stdio.h>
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
    DestroyWindow(root);
    BufferedPaintUnInit();
    if (error) fprintf(stderr,"Invalid installer tint or premultiplied alpha\n");
    return error;
}
