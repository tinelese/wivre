# Use the real Windows preference only in an isolated hosted test user.
# A live change must preserve the open picker in both the fixture and setup.
param([string]$SetupFile = "$env:RUNNER_TEMP/TestSetup.exe",
      [string]$OutputDirectory = $env:RUNNER_TEMP, [string]$Prefix = 'setup')
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) { throw 'Expected a disposable Windows runner' }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WivreContrastPreference {
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, IntPtr processId);
    [DllImport("user32.dll")] private static extern bool GetGUIThreadInfo(uint thread,ref GUI info);
    [StructLayout(LayoutKind.Sequential)]
    private struct GUI {
        public int size,flags;
        public IntPtr active,focus,capture,menu,move,caret;
        public int left,top,right,bottom;
    }
    public static IntPtr Focus(IntPtr target) {
        GUI info=new GUI { size=Marshal.SizeOf(typeof(GUI)) };
        return GetGUIThreadInfo(GetWindowThreadProcessId(target,IntPtr.Zero),ref info) ? info.focus : IntPtr.Zero;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct HC { public uint Size, Flags; public IntPtr Scheme; }
    [DllImport("user32.dll", EntryPoint="SystemParametersInfoW", SetLastError=true)]
    private static extern bool Preference(uint action,uint size,ref HC value,uint flags);
    private static HC Read() {
        HC data = new HC { Size = (uint)Marshal.SizeOf(typeof(HC)) };
        if (!Preference(0x42,data.Size,ref data,0)) throw new InvalidOperationException("Cannot read contrast setting");
        return data;
    }
    public static bool Get() { return (Read().Flags & 1) != 0; }
    public static void Apply(bool on) {
        HC data=Read();
        if (Get() == on) return;
        data.Flags = on ? data.Flags | 1u : data.Flags & ~1u;
        data.Scheme = IntPtr.Zero;
        if (!Preference(0x43,data.Size,ref data,2))
            throw new InvalidOperationException("Cannot set contrast mode " + Marshal.GetLastWin32Error());
        for (int i=0;i<50;++i) {
            System.Threading.Thread.Sleep(200);
            if (Get() == on) return;
        }
        throw new InvalidOperationException("Windows did not apply contrast mode");
    }
}
'@
function Confirm-WivreFocus([IntPtr]$target) {
    for ($i=0; $i -lt 25; $i++) {
        Start-Sleep -Milliseconds 100
        $focus = [WivreContrastPreference]::Focus($target)
        if ($target -ne [IntPtr]::Zero -and $focus -eq $target) {return}
    }
    throw "Unexpected keyboard focus on $focus instead of $target"
}
$initial = [WivreContrastPreference]::Get()
$app = $null
$env:WIVRE_VERIFY_CONTROLS = '0'
$capture = Join-Path $PSScriptRoot 'capture-desktop.ps1'
try {
    [WivreContrastPreference]::Apply($true)
    $app = Start-Process -FilePath $SetupFile -PassThru
    & $capture -ApplicationId $app.Id -OutputFile "$OutputDirectory/$Prefix-contrast.png" -View setup -Contrast
    $root = $app.MainWindowHandle
    foreach ($prop in 'WivreSystemFont','WivreContrast') {
        if ([WivreWindow]::GetProp($root,$prop).ToInt32() -ne 1) { throw "Missing $prop" }
    }
    if ([WivreWindow]::GetProp($root,'WivreMotion').ToInt32()) {throw 'Animation active in contrast mode'}
    $page = [WivreWindow]::FindWindowEx($root,[IntPtr]::Zero,"#32770",$null)
    & "$PSScriptRoot/installer-controls.ps1" -Window $root -Page $page
    $browse = [WivreWindow]::GetDlgItem($page,1001)
    $path = [WivreWindow]::Address($page,1019)
    [void][WivreWindow]::PostMessage($browse,245,[IntPtr]::Zero,[IntPtr]::Zero)
    & $capture -ApplicationId $app.Id -OutputFile "$OutputDirectory/$Prefix-contrast-browse.png" -View setup -Contrast
    $folder = [WivreWindow]::GetLastActivePopup($root)
    & "$PSScriptRoot/installer-controls.ps1" -Window $folder -Folder
    Confirm-WivreFocus ([WivreWindow]::GetDlgItem($folder,5101))
    foreach ($id in 5103,5115,5104,5112,5113,5114,5105,5106,5107) {
        [System.Windows.Forms.SendKeys]::SendWait('{TAB}')
        Confirm-WivreFocus ([WivreWindow]::GetDlgItem($folder,$id))
    }
    [System.Windows.Forms.SendKeys]::SendWait('{HOME}')
    Start-Sleep -Milliseconds 250
    $chosen = [WivreWindow]::Address($folder,5101)
    $selected = [WivreWindow]::Address($folder,5117)
    if (!$chosen -or !$selected -or $selected -eq (Join-Path $chosen 'Wivre') -or
        ![WivreWindow]::IsWindowVisible([WivreWindow]::GetDlgItem($folder,5116))) {throw 'No folder preview for selection'}
    & $capture -ApplicationId $app.Id -OutputFile "$OutputDirectory/$Prefix-selected-browse.png" -View setup -Contrast
    [WivreContrastPreference]::Apply($false)
    & $capture -ApplicationId $app.Id -OutputFile "$OutputDirectory/$Prefix-restored-browse.png" -View setup
    if ([WivreWindow]::GetProp($root,'WivreContrast').ToInt32() -or [WivreWindow]::Address($folder,5101) -ne $chosen -or
        [WivreWindow]::Address($folder,5117) -ne $selected) {
        throw 'Live contrast change did not restore the original interaction'
    }
    [WivreWindow]::VerifyPicker($root,$folder)
    $restoredOpacity=if ([WivreWindow]::GetProp($root,'WivreTransmission').ToInt32()) {218} else {-1}
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    Confirm-WivreFocus $browse
    [WivreWindow]::VerifyOwner($root,$restoredOpacity)
    if ([WivreWindow]::Address($page,1019) -ne $path) {throw 'Escape changed the parent path'}
    $env:WIVRE_VERIFY_CONTROLS = '1'
    & $capture -ApplicationId $app.Id -OutputFile "$OutputDirectory/$Prefix-restored.png" -View setup
    Write-Output 'PASS Windows high contrast startup, system colors, keyboard order, live theme change and focus return'
} finally {
    if ($null -ne $app -and !$app.HasExited) { $app.Kill() }
    [WivreContrastPreference]::Apply($initial)
}
