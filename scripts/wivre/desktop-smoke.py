#!/usr/bin/env python3
"""Native smoke test. Run only as an unprivileged user inside xvfb-run."""
import ctypes as ct
from ctypes.util import find_library
import json
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from PIL import ImageGrab


def window_tree():
    return subprocess.check_output(['xwininfo','-root','-tree'],text=True,timeout=6)


def window(width):
    for line in window_tree().splitlines():
        if 'wivre' not in line.lower():
            continue
        dims = re.search(r'(\d+)x(\d+)[-+]\d+[-+]\d+\s+([-+]\d+)([-+]\d+)',line)
        if dims and int(dims.group(1))>=width:
            return tuple(map(int,dims.groups()))


def click(x,y):
    x11=ct.CDLL(find_library('X11'))
    ext=ct.CDLL(find_library('Xtst'))
    x11.XOpenDisplay.restype=ct.c_void_p
    display=ct.c_void_p(x11.XOpenDisplay(None))
    assert display.value
    try:
        ext.XTestFakeMotionEvent(display,-1,x,y,0)
        x11.XSync(display,0)
        time.sleep(.25)
        for state in (1,0):
            ext.XTestFakeButtonEvent(display,1,state,0)
            x11.XSync(display,0)
            time.sleep(.2)
    finally:
        x11.XCloseDisplay(display)


def wait_for(fn,timeout=35):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        if proc.poll() is not None:
            raise RuntimeError('desktop process exited '+str(proc.returncode))
        result=fn()
        if result:
            return result
        time.sleep(.45)
    raise TimeoutError(fn.__name__)


def ready():
    try:
        with urllib.request.urlopen('http://127.0.0.1:18090/admin/system/status',timeout=2) as f:
            return f.status==200 and bool(json.load(f))
    except OSError:
        return False


def shot(name):
    image=ImageGrab.grab(xdisplay=os.environ['DISPLAY'])
    image.save(dest/(name+'.png'))


if os.getuid()==0 or not os.getenv('DISPLAY') or os.environ.get('WIVRE_TEST_DISPLAY')!='isolated':
    raise SystemExit('Requires an isolated Xvfb display and an unprivileged user')
binary=Path(sys.argv[1]).resolve(strict=True)
dest=Path(sys.argv[2]).resolve()
dest.mkdir(mode=0o700,parents=True,exist_ok=True)
with socket.socket() as s:
    s.bind(('127.0.0.1',18090))
with tempfile.TemporaryDirectory(prefix='wivre-desktop-') as home:
    env={key:os.environ[key] for key in ['PATH','DISPLAY','XAUTHORITY','DBUS_SESSION_BUS_ADDRESS','LANG'] if key in os.environ}
    env.update(HOME=home,XDG_CONFIG_HOME=home+'/.config',XDG_CACHE_HOME=home+'/.cache',XDG_DATA_HOME=home+'/.local/share',
               XDG_RUNTIME_DIR=home,LIBGL_ALWAYS_SOFTWARE='1',WEBKIT_DISABLE_DMABUF_RENDERER='1',GDK_BACKEND='x11')
    data=Path(home)/'.config'/'wivre-desktop'
    args=['--local'] if '--local' in sys.argv else []
    proc=subprocess.Popen([str(binary),*args],cwd=home,env=env,start_new_session=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    try:
        if not args:
            width,height,x,y=wait_for(lambda:window(480))
            time.sleep(1.2)
            shot('native-launcher')
            print('PASS launcher',width,height,flush=True)
            click(x+width//2,y+147)
        wait_for(ready,50)
        for f in ('config.yml','owner.secret'):
            wait_for(lambda: (data/f).is_file(),15)
            assert (data/f).stat().st_mode&0o077==0
        print('PASS temporary profile, local HTTP and file permissions',flush=True)
        width,height,_,_=wait_for(lambda:window(1100),35)
        time.sleep(9)
        shot('native-workspace')
        assert proc.poll() is None
        print('PASS native workspace window',width,height,flush=True)
    except Exception:
        shot('native-failure')
        print('Windows',*[line[:140] for line in window_tree().splitlines() if 'wivre' in line.lower()][:5],sep='\n')
        raise
    finally:
        try:
            os.killpg(proc.pid,signal.SIGTERM)
            _,err=proc.communicate(timeout=8)
        except (subprocess.TimeoutExpired,ProcessLookupError):
            try: os.killpg(proc.pid,signal.SIGKILL)
            except ProcessLookupError: pass
            _,err=proc.communicate(timeout=8)
        for line in err.decode(errors='replace').splitlines():
            if re.search('bwrap|WebKit|Gtk-WARNING|error while loading|sandbox|panic:',line,re.I):
                print(line.split('?')[0][:150])
