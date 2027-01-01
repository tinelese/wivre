// Observe the real HWND providers across processes through Windows UIA.
// Each label and role must be provided to the client by the installer.
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <UIAutomation.h>
#include <wrl/client.h>
#include <cstdio>
#include <cstdlib>

using Microsoft::WRL::ComPtr;
static bool check(IUIAutomation *client, HWND parent, int id, CONTROLTYPEID expected, const wchar_t *label=nullptr,bool enabled=true) {
    HWND window=GetDlgItem(parent,id);
    ComPtr<IUIAutomationElement> element;
    if (!window || FAILED(client->ElementFromHandle(window,&element))) {
        printf("No UIA element for %d\n",id);
        return false;
    }
    CONTROLTYPEID type=0;
    BOOL focus=FALSE, hidden=TRUE, active=FALSE;
    BSTR name=nullptr;
    wchar_t cls[128]={};
    GetClassNameW(window,cls,128);
    bool ok=SUCCEEDED(element->get_CurrentControlType(&type)) &&
        SUCCEEDED(element->get_CurrentIsKeyboardFocusable(&focus)) &&
        SUCCEEDED(element->get_CurrentIsOffscreen(&hidden)) &&
        SUCCEEDED(element->get_CurrentName(&name)) &&
        SUCCEEDED(element->get_CurrentIsEnabled(&active)) && (active!=FALSE)==enabled &&
        type==expected && (focus || !enabled) && !hidden && name && *name && (!label || !lstrcmpW(label,name));
    char text[512]={};
    if (name) WideCharToMultiByte(CP_UTF8,0,name,-1,text,static_cast<int>(sizeof(text)),nullptr,nullptr);
    printf("%s UI Automation %d (%ls) role=%d expected=%d focusable=%d offscreen=%d name='%s'\n",
           ok ? "PASS" : "FAIL",id,cls,type,expected,focus,hidden,text);
    SysFreeString(name);
    return ok;
}
int main(int argc,char **argv) {
    if (argc!=4 || FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED))) return 2;
    HWND root=reinterpret_cast<HWND>(std::strtoull(argv[1],nullptr,10));
    HWND page=reinterpret_cast<HWND>(std::strtoull(argv[2],nullptr,10));
    bool folder=std::atoi(argv[3])!=0, ok=false;
    ComPtr<IUIAutomation> client;
    if (SUCCEEDED(CoCreateInstance(CLSID_CUIAutomation,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&client)))) {
        struct Labels { const WCHAR *path, *minimize, *close; };
        Labels expected{L"Install location", L"Minimize", L"Close"};
        switch ((ULONG_PTR)GetPropW(folder ? GetWindow(root,GW_OWNER) : root,L"WivreLang")) {
        case 2052: expected={L"安装位置",L"最小化",L"关闭"}; break;
        case 1042: expected={L"설치 위치",L"최소화",L"닫기"}; break;
        case 1041: expected={L"インストール先",L"最小化",L"閉じる"}; break;
        case 1034: expected={L"Ubicación de instalación",L"Minimizar",L"Cerrar"}; break;
        case 1049: expected={L"Папка установки",L"Свернуть",L"Закрыть"}; break;
        case 1036: expected={L"Dossier d’installation",L"Réduire",L"Fermer"}; break;
        }
        if (folder) {
            ok=GetWindow(root,GW_OWNER)!=nullptr && !IsWindowEnabled(GetWindow(root,GW_OWNER));
        } else {
            ok=check(client.Get(),page,1019,UIA_EditControlTypeId,expected.path);
            ok &= check(client.Get(),page,1001,UIA_ButtonControlTypeId);
            ok &= check(client.Get(),root,4910,UIA_ButtonControlTypeId,expected.minimize);
            ok &= check(client.Get(),root,4911,UIA_ButtonControlTypeId,expected.close);
        }
        ok &= check(client.Get(),root,1,UIA_ButtonControlTypeId);
        ok &= check(client.Get(),root,2,UIA_ButtonControlTypeId);
    }
    client.Reset();
    CoUninitialize();
    return ok ? 0 : 1;
}
