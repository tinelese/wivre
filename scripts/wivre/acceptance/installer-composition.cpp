// Standalone hosted SDK test. No part of this executable is included in
// NSIS. Exercise the same clip and Gaussian on a known visual surface.
// This does not establish that the OS can supply a live desktop backdrop.
#include "../windows/WivreGlass.cpp"
#include <winrt/Windows.UI.h>
#include <cstdio>
#include <cmath>

namespace {
constexpr LONG width=608,height=364;
using Color=winrt::Windows::UI::Color;
using Size=foundation::Numerics::float2;

comp::SpriteVisual rectangle(comp::Compositor const& compositor,Color color,Size dimensions) {
    auto box=compositor.CreateSpriteVisual();
    box.Size(dimensions);
    box.Brush(compositor.CreateColorBrush(color));
    return box;
}
void settle() {
    ULONGLONG until=GetTickCount64()+750;
    MSG message{};
    do {
        while (PeekMessageW(&message,nullptr,0,0,PM_REMOVE)) {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
        Sleep(8);
    } while (GetTickCount64()<until);
    check_hresult(DwmFlush());
}
int run(HWND host) {
    sys::DispatcherQueueController queue{nullptr};
    DispatcherQueueOptions options{sizeof(options),DQTYPE_THREAD_CURRENT,DQTAT_COM_STA};
    check_hresult(CreateDispatcherQueueController(options,
        reinterpret_cast<ABI::Windows::System::IDispatcherQueueController**>(winrt::put_abi(queue))));
    comp::Compositor compositor;
    auto interop=compositor.as<ABI::Windows::UI::Composition::Desktop::ICompositorDesktopInterop>();
    comp::Desktop::DesktopWindowTarget target{nullptr};
    check_hresult(interop->CreateDesktopWindowTarget(host,FALSE,
        reinterpret_cast<ABI::Windows::UI::Composition::Desktop::IDesktopWindowTarget**>(winrt::put_abi(target))));
    Size dimensions{static_cast<float>(width),static_cast<float>(height)};
    auto board=rectangle(compositor,{255,255,255,255},dimensions);
    auto source=compositor.CreateContainerVisual();
    source.Size(dimensions);
    auto samples=compositor.CreateVisualSurface();
    samples.SourceVisual(source);
    samples.SourceSize(dimensions);
    auto brush=compositor.CreateSurfaceBrush(samples);
    auto face=compositor.CreateSpriteVisual();
    clipFrost(compositor,face,brush,width,height);
    board.Children().InsertAtTop(face);
    target.Root(board);
    ShowWindow(host,SW_SHOW);
    SetForegroundWindow(host);

    Color blue{255,70,130,180}, gold{255,218,165,32};
    double response[4]{};
    for (int pass=0;pass<4;++pass) {
        source.Children().RemoveAll();
        source.Children().InsertAtTop(rectangle(compositor,pass==1 ? gold : blue,dimensions));
        if (pass>=2) {
            for (int x=0;x<width;x+=8) {
                auto stripe=rectangle(compositor,gold,{4,dimensions.y});
                stripe.Offset({static_cast<float>(x),0,0});
                source.Children().InsertAtTop(stripe);
            }
        }
        // The last pass is the unfiltered positive control at equal opacity.
        if (pass==3) face.Brush(brush);
        settle();
        RECT r{};
        check_bool(GetWindowRect(host,&r));
        check_bool(GetForegroundWindow()==host);
        HDC screen=GetDC(nullptr);
        check_bool(screen);
        auto read=[&](LONG x,LONG y) {
            POINT p{r.left+x,r.top+y};
            if (WindowFromPoint(p)!=host) throw winrt::hresult_error(E_UNEXPECTED);
            COLORREF value=GetPixel(screen,p.x,p.y);
            if (value==CLR_INVALID) throw winrt::hresult_error(E_FAIL);
            return value;
        };
        try {
            for (LONG x:{1L,width-2}) for (LONG y:{1L,height-2}) {
                auto corner=read(x,y);
                if (GetRValue(corner)<248 || GetGValue(corner)<248 || GetBValue(corner)<248)
                    throw winrt::hresult_error(E_FAIL,L"Effect escaped the rounded clip");
            }
            for (int x=160;x<448;++x) {
                COLORREF value=read(x,180);
                double diff=static_cast<int>(GetRValue(value))-static_cast<int>(GetBValue(value));
                response[pass]+=pass<2 ? diff/288.0 : diff*(x%8<4 ? 1 : -1)/144.0;
            }
        } catch (...) { ReleaseDC(nullptr,screen); throw; }
        ReleaseDC(nullptr,screen);
    }
    double delta=response[1]-response[0];
    std::printf("Composition visual input, blue %.2f, gold %.2f, filtered bands %.2f, unfiltered bands %.2f\n",
                response[0],response[1],response[2],response[3]);
    if (response[0]>-40 || response[1]<60 || delta<130 ||
        std::abs(response[2])>.25*delta || response[3]<.8*delta) return 2;
    std::puts("PASS synthetic clip and blur with a visible positive control. No desktop sampling claim.");
    return 0;
}
}
int main() {
    wchar_t runner[48]{};
    if (!GetEnvironmentVariableW(L"RUNNER_ENVIRONMENT",runner,48) || lstrcmpW(runner,L"github-hosted")) return 3;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    winrt::init_apartment(winrt::apartment_type::single_threaded);
    HWND host=CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP|WS_EX_TOPMOST,L"STATIC",L"Composition test",
        WS_POPUP|SS_NOTIFY,42,42,width,height,nullptr,nullptr,GetModuleHandleW(nullptr),nullptr);
    if (!host) return 4;
    int result=5;
    try { result=run(host); }
    catch (winrt::hresult_error const& e) {
        std::printf("Composition test failed 0x%08x: %ls\n",static_cast<unsigned>(e.code().value),e.message().c_str());
    }
    DestroyWindow(host);
    winrt::uninit_apartment();
    return result;
}
