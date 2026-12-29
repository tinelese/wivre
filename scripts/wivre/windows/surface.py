"""Rasterize the setup background at 2× DPI, with a refracting glass panel."""
from math import exp, hypot, sin
from PIL import Image, ImageFilter


def surface(logo, target):
    w, h = 1240, 864
    image = Image.new("RGB", (w,h))
    def plasma(x, y):
        # Two crossing streams with a warm caustic on the near edge.
        a = y - 148 + 72*sin(x/125-2.3) - 104*sin(x/245)
        b = y - 257 + 115*sin(x/141-2.4)
        glow = exp(-((x-510)/163)**2 - ((y-92)/151)**2)
        red = (0.22+0.78*x/620)*exp(-abs(a)/42) + .58*exp(-abs(b)/54)
        hot = exp(-abs(a)/3.2) + .46*exp(-abs(b)/2.6)
        rim = exp(-abs(a+17)/1.8) + exp(-abs(a-8)/1.4)
        weave = .5+.5*sin(.54*a + 2.6*sin(x*.024))
        return (14+glow*55+red*(155+weave*32)+hot*170+rim*94,
                12+glow*5+red*13+hot*111+rim*28, 19+glow*7+red*12+hot*46+rim*16)
    def color(values):
        return tuple(max(0,min(255,round(i))) for i in values)
    pixels=image.load()
    for y in range(h):
        for x in range(w):
            pixels[x,y]=color(plasma(x/2,y/2))
    frosted=image.filter(ImageFilter.GaussianBlur(29)).load()
    def lens(left,top,right,bottom,r,depth,shade):
        cx=(right+left)/2
        cy=(bottom+top)/2
        for y in range(2*top,2*bottom):
            for x in range(2*left,2*right):
                dx=x/2-cx
                dy=y/2-cy
                qx=abs(dx)-(right-left)/2+r
                qy=abs(dy)-(bottom-top)/2+r
                edge=r-hypot(max(qx,0),max(qy,0))-min(max(qx,qy),0)
                if edge<0:
                    continue
                falloff=exp(-edge/6)
                u=x-int(depth*falloff*dx/(right-left))
                v=y-int(depth*falloff*dy/(bottom-top))
                highlight=exp(-edge*1.9)*(110+76*sin(.009*x+.006*y))
                glint=falloff*(19+10*sin(x*.012))+highlight+6*(bottom-y/2)/(bottom-top)
                haze=.13+.53*falloff
                pixels[x,y]=color(shade[i]+glint+(.31+.42*falloff)*
                    (haze*pixels[u,v][i]+(1-haze)*frosted[u,v][i]) for i in range(3))
    lens(17,149,603,341,24,60,(18,17,22))
    lens(450,14,584,144,43,42,(27,10,16))
    logo.thumbnail((224,224),Image.Resampling.LANCZOS)
    image.paste(logo,(1034-logo.width//2,158-logo.height//2),logo)
    image.save(target)
