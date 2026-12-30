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
        bool zh=(ULONG_PTR)GetPropW(folder ? GetWindow(root,GW_OWNER) : root,L"WivreLang")==2052;
        if (folder) {
            ok=check(client.Get(),root,5101,UIA_EditControlTypeId,zh ? L"路径" : L"Folder");
            for (int id=5102;id<=5106;++id) ok &= check(client.Get(),root,id,UIA_ButtonControlTypeId);
            ok &= check(client.Get(),root,5107,UIA_ListControlTypeId,zh ? L"文件夹" : L"Folders");
            ok &= check(client.Get(),root,5110,UIA_ButtonControlTypeId,zh ? L"后退" : L"Back",false);
            ok &= check(client.Get(),root,5111,UIA_ButtonControlTypeId,zh ? L"前进" : L"Forward",false);
            for (int id=5112;id<=5115;++id) ok &= check(client.Get(),root,id,UIA_ButtonControlTypeId);
        } else {
            ok=check(client.Get(),page,1019,UIA_EditControlTypeId,zh ? L"安装位置" : L"Install location");
            ok &= check(client.Get(),page,1001,UIA_ButtonControlTypeId);
            ok &= check(client.Get(),root,4910,UIA_ButtonControlTypeId,zh ? L"最小化" : L"Minimize");
        }
        ok &= check(client.Get(),root,4911,UIA_ButtonControlTypeId,zh ? L"关闭" : L"Close");
        ok &= check(client.Get(),root,1,UIA_ButtonControlTypeId);
        ok &= check(client.Get(),root,2,UIA_ButtonControlTypeId);
    }
    client.Reset();
    CoUninitialize();
    return ok ? 0 : 1;
}
