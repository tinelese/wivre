// One non-interactive composition surface directly behind NSIS. Only the
// compositor can sample the desktop. No screen pixels enter the installer.
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <roapi.h>
#include <VersionHelpers.h>
#include <dxgi1_2.h>
#include <DispatcherQueue.h>
#include <d2d1effects.h>
#include <windows.graphics.effects.interop.h>
#include <windows.ui.composition.interop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Numerics.h>
#include <winrt/Windows.Graphics.Effects.h>
#include <winrt/Windows.System.h>
#include <winrt/Windows.UI.Composition.h>
#include <winrt/Windows.UI.Composition.Desktop.h>
#include <winrt/Windows.UI.ViewManagement.h>
#include <memory>

namespace comp = winrt::Windows::UI::Composition;
namespace fx = winrt::Windows::Graphics::Effects;
namespace abiFX = ABI::Windows::Graphics::Effects;
namespace sys = winrt::Windows::System;
namespace foundation = winrt::Windows::Foundation;
using winrt::check_hresult;
using winrt::check_bool;

namespace {
// Describe a fixed Direct2D Gaussian to the OS effect factory. No Win2D
// runtime or separately installed framework is needed by the end user.
struct Gaussian : winrt::implements<Gaussian,fx::IGraphicsEffect,
        fx::IGraphicsEffectSource,abiFX::IGraphicsEffectD2D1Interop> {
    explicit Gaussian(float radius) : sigma(radius) {}
    winrt::hstring Name() const { return name; }
    void Name(winrt::hstring const& value) { name=value; }
    HRESULT __stdcall GetEffectId(GUID* id) noexcept override {
        *id=CLSID_D2D1GaussianBlur;
        return S_OK;
    }
    HRESULT __stdcall GetNamedPropertyMapping(LPCWSTR,UINT*,abiFX::GRAPHICS_EFFECT_PROPERTY_MAPPING*) noexcept override {
        // No animated properties.
        return E_INVALIDARG;
    }
    HRESULT __stdcall GetPropertyCount(UINT* count) noexcept override { *count=3; return S_OK; }
    HRESULT __stdcall GetProperty(UINT index,ABI::Windows::Foundation::IPropertyValue** value) noexcept override {
        *value=nullptr;
        try {
            using foundation::PropertyValue;
            foundation::IInspectable property{nullptr};
            switch (index) {
            case D2D1_GAUSSIANBLUR_PROP_STANDARD_DEVIATION: property=PropertyValue::CreateSingle(sigma); break;
            case D2D1_GAUSSIANBLUR_PROP_OPTIMIZATION:
                property=PropertyValue::CreateUInt32(D2D1_GAUSSIANBLUR_OPTIMIZATION_BALANCED); break;
            case D2D1_GAUSSIANBLUR_PROP_BORDER_MODE: property=PropertyValue::CreateUInt32(D2D1_BORDER_MODE_HARD); break;
            default: return E_BOUNDS;
            }
            *value=reinterpret_cast<ABI::Windows::Foundation::IPropertyValue*>(
                winrt::detach_abi(property.as<foundation::IPropertyValue>()));
            return S_OK;
        } catch (...) { return winrt::to_hresult(); }
    }
    HRESULT __stdcall GetSource(UINT index,abiFX::IGraphicsEffectSource** value) noexcept override {
        *value=nullptr;
        if (index) return E_BOUNDS;
        try {
            *value=reinterpret_cast<abiFX::IGraphicsEffectSource*>(
                winrt::detach_abi(source.as<fx::IGraphicsEffectSource>()));
            return S_OK;
        } catch (...) { return winrt::to_hresult(); }
    }
    HRESULT __stdcall GetSourceCount(UINT* count) noexcept override { *count=1; return S_OK; }

    float sigma;
    winrt::hstring name{L"Frost"};
    comp::CompositionEffectSourceParameter source{L"Desktop"};
};

// Server can acknowledge the host brush yet return a uniform dark color.
// Preserve the full, measured foreground transmission on that platform,
// on remote desktops and with a software-only display driver.
bool localDesktop() noexcept {
    if (IsWindowsServer() || GetSystemMetrics(SM_REMOTESESSION)) return false;
    winrt::com_ptr<IDXGIFactory1> factory;
    if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(factory.put())))) return false;
    for (UINT i=0;;++i) {
        winrt::com_ptr<IDXGIAdapter1> adapter;
        if (FAILED(factory->EnumAdapters1(i,adapter.put()))) return false;
        DXGI_ADAPTER_DESC1 description{};
        if (FAILED(adapter->GetDesc1(&description)) || (description.Flags&DXGI_ADAPTER_FLAG_SOFTWARE)) continue;
        winrt::com_ptr<IDXGIOutput> output;
        if (SUCCEEDED(adapter->EnumOutputs(0,output.put()))) return true;
    }
}

void clipFrost(comp::Compositor const& compositor,comp::SpriteVisual const& face,
               comp::CompositionBrush const& source,LONG width,LONG height) {
    float scale=static_cast<float>(width)/608.0f;
    auto geometry=compositor.CreateRoundedRectangleGeometry();
    geometry.Size({static_cast<float>(width),static_cast<float>(height)});
    // This arc stays inside the continuous Wivre shoulder even when
    // the window manager ignores a region on a backdrop surface.
    geometry.CornerRadius({36.0f*scale,36.0f*scale});
    face.Clip(compositor.CreateGeometricClip(geometry));
    face.Size(geometry.Size());
    auto effect=compositor.CreateEffectFactory(winrt::make<Gaussian>(8.0f*scale)).CreateBrush();
    effect.SetSourceParameter(L"Desktop",source);
    face.Brush(effect);
    // Retain some direct light if the OS briefly suspends host sampling.
    face.Opacity(.75f);
}

class Glass {
    HWND root, panel{};
    bool initialized{}, busy{}, suspended{}, active{true}, checkEffects{true};
    sys::DispatcherQueueController dispatcher{nullptr};
    comp::Compositor compositor{nullptr};
    comp::Desktop::DesktopWindowTarget target{nullptr};
    comp::SpriteVisual face{nullptr};
    SIZE size{};

    void prepare() {
        // A window region alone does not define the bounds of a system
        // backdrop. Use a transparent composition target with its own clip.
        panel=CreateWindowExW(WS_EX_TOOLWINDOW|WS_EX_NOACTIVATE|WS_EX_TRANSPARENT|WS_EX_NOREDIRECTIONBITMAP,
            L"STATIC",nullptr,WS_POPUP,0,0,1,1,nullptr,nullptr,GetModuleHandleW(nullptr),nullptr);
        check_bool(panel);
        BOOL enabled=TRUE;
        check_hresult(DwmSetWindowAttribute(panel,DWMWA_USE_HOSTBACKDROPBRUSH,&enabled,sizeof(enabled)));
        check_hresult(RoInitialize(RO_INIT_SINGLETHREADED));
        initialized=true;
        if (!sys::DispatcherQueue::GetForCurrentThread()) {
            DispatcherQueueOptions options{sizeof(options),DQTYPE_THREAD_CURRENT,DQTAT_COM_STA};
            check_hresult(CreateDispatcherQueueController(options,
                reinterpret_cast<ABI::Windows::System::IDispatcherQueueController**>(winrt::put_abi(dispatcher))));
        }
        compositor=comp::Compositor();
        auto interop=compositor.as<ABI::Windows::UI::Composition::Desktop::ICompositorDesktopInterop>();
        check_hresult(interop->CreateDesktopWindowTarget(panel,FALSE,
            reinterpret_cast<ABI::Windows::UI::Composition::Desktop::IDesktopWindowTarget**>(winrt::put_abi(target))));
        face=compositor.CreateSpriteVisual();
        target.Root(face);
    }

    void resize(LONG width,LONG height) {
        if (size.cx==width && size.cy==height) return;
        HRGN outline=CreateRectRgn(0,0,0,0);
        if (!outline || GetWindowRgn(root,outline)!=COMPLEXREGION || !SetWindowRgn(panel,outline,FALSE)) {
            if (outline) DeleteObject(outline);
            throw winrt::hresult_error(E_FAIL);
        }
        clipFrost(compositor,face,compositor.CreateHostBackdropBrush(),width,height);
        size={width,height};
    }

    void hide() noexcept {
        RemovePropW(root,L"WivreBlurSurface");
        if (panel && IsWindowVisible(panel)) ShowWindow(panel,SW_HIDE);
    }
    void release() noexcept {
        hide();
        face=nullptr;
        target=nullptr;
        compositor=nullptr;
        if (panel) DestroyWindow(panel);
        panel=nullptr;
        size={};
        if (dispatcher) {
            try { dispatcher.ShutdownQueueAsync(); } catch (...) {}
            dispatcher=nullptr;
        }
        if (initialized) RoUninitialize();
        initialized=false;
    }
    void update() {
        if (!active || suspended || !GetPropW(root,L"WivreTransmission") || !GetPropW(root,L"WivreRegion") ||
            !IsWindowVisible(root) || IsIconic(root) || GetSystemMetrics(SM_REMOTESESSION)) {
            hide();
            return;
        }
        // Moving the foreground can produce hundreds of position messages.
        // Query the desktop and policy only on startup or a settings change.
        if (checkEffects) {
            if (!localDesktop()) {
                suspend();
                return;
            }
            if (!panel) prepare();
            if (!winrt::Windows::UI::ViewManagement::UISettings().AdvancedEffectsEnabled()) {
                suspend();
                return;
            }
            checkEffects=false;
        }
        RECT r{},current{};
        check_bool(GetWindowRect(root,&r));
        resize(r.right-r.left,r.bottom-r.top);
        if (GetPropW(root,L"WivreBlurSurface")==panel && IsWindowVisible(panel) &&
            GetWindow(root,GW_HWNDNEXT)==panel && GetWindowRect(panel,&current) && EqualRect(&current,&r)) return;
        check_bool(SetWindowPos(panel,root,r.left,r.top,size.cx,size.cy,
            SWP_NOACTIVATE|SWP_NOOWNERZORDER|SWP_SHOWWINDOW));
        check_bool(SetPropW(root,L"WivreBlurSurface",panel));
    }

public:
    explicit Glass(HWND owner) : root(owner) {}
    ~Glass() { release(); }
    void suspend() noexcept {
        suspended=true;
        hide();
    }
    void activate(bool enabled) noexcept {
        active=enabled;
        sync(false);
    }
    void sync(bool settings) noexcept {
        if (busy) return;
        busy=true;
        if (settings) {
            suspended=false;
            checkEffects=true;
        }
        try { update(); } catch (...) {
            // A missing API, restricted desktop or an unavailable effect
            // leaves the original rounded, lightly transmitting window.
            suspended=true;
            release();
        }
        busy=false;
    }
};

LRESULT CALLBACK watch(HWND h,UINT msg,WPARAM w,LPARAM l,UINT_PTR id,DWORD_PTR data) {
    auto* glass=reinterpret_cast<Glass*>(data);
    if (msg==WM_NCDESTROY) {
        RemoveWindowSubclass(h,watch,id);
        RemovePropW(h,L"WivreGlassPlugin");
        delete glass;
        return DefSubclassProc(h,msg,w,l);
    }
    if (msg==WM_SHOWWINDOW && !w) glass->suspend();
    LRESULT result=DefSubclassProc(h,msg,w,l);
    if (!GetPropW(h,L"WivreGlassPlugin")) return result;
    switch (msg) {
    case WM_SETTINGCHANGE: case WM_DISPLAYCHANGE: case WM_DWMCOMPOSITIONCHANGED:
    case WM_POWERBROADCAST: case WM_SYSCOLORCHANGE:
        glass->sync(true);
        break;
    case WM_SHOWWINDOW:
        if (w) glass->sync(true);
        break;
    case WM_ACTIVATEAPP:
        glass->activate(w!=0);
        break;
    case WM_WINDOWPOSCHANGED: case WM_SIZE: case WM_ENABLE:
        glass->sync(false);
        break;
    }
    return result;
}
} // namespace

extern "C" void __cdecl Attach(HWND root,int,wchar_t*,void**,void*) noexcept {
    if (!root || GetPropW(root,L"WivreGlassPlugin")) return;
    auto glass=std::unique_ptr<Glass>(new (std::nothrow) Glass(root));
    if (!glass || !SetPropW(root,L"WivreGlassPlugin",reinterpret_cast<HANDLE>(1))) return;
    if (!SetWindowSubclass(root,watch,1,reinterpret_cast<DWORD_PTR>(glass.get()))) {
        RemovePropW(root,L"WivreGlassPlugin");
        return;
    }
    glass.release()->sync(false);
}
