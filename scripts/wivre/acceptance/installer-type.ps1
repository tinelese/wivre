# Disposable Windows runner only. Launch a fresh fixture after setting the
# current test user's text size. Restore the original value on every exit.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) { throw 'Expected an isolated hosted runner' }
# Invert the runner's original client-animation setting only for the second
# sample. The same fixture exercises both immediate and animated hover.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WivreMotionPreference {
    [DllImport("user32.dll", EntryPoint="SystemParametersInfoW")]
    private static extern bool Read(uint action,uint p,out int value,uint flags);
    [DllImport("user32.dll", EntryPoint="SystemParametersInfoW")]
    private static extern bool Write(uint action,uint p,IntPtr value,uint flags);
    public static bool Get() {
        int current;
        if (!Read(0x1042,0,out current,0)) throw new InvalidOperationException("Cannot read animation preference");
        return current != 0;
    }
    public static void Apply(bool value) {
        if (!Write(0x1043,0,new IntPtr(value ? 1 : 0),0) || Get() != value)
            throw new InvalidOperationException("Cannot change client animation on disposable host");
    }
}
'@
$motion = [WivreMotionPreference]::Get()
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Accessibility')
$old = $key.GetValue('TextScaleFactor')
$appearance = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Windows\CurrentVersion\Themes\Personalize')
$oldTransparency = $appearance.GetValue('EnableTransparency')
$sample = $null
try {
    [WivreMotionPreference]::Apply(!$motion)
    $appearance.SetValue('EnableTransparency',0,[Microsoft.Win32.RegistryValueKind]::DWord)
    $key.SetValue('TextScaleFactor',150,[Microsoft.Win32.RegistryValueKind]::DWord)
    $env:WIVRE_VERIFY_CONTROLS = '1'
    $sample = Start-Process "$env:RUNNER_TEMP/TestSetup.exe" -PassThru
    $scaled = "$env:RUNNER_TEMP/setup-large.png"
    & "$PSScriptRoot/capture-desktop.ps1" -ApplicationId $sample.Id -OutputFile $scaled -View setup
    if ([WivreWindow]::GetProp($sample.MainWindowHandle,"WivreSystemFont").ToInt32() -ne 1) {throw "Wrong scaled message font"}
    $base = [System.Drawing.Bitmap]::new("$env:RUNNER_TEMP/setup-zh.png")
    $big = [System.Drawing.Bitmap]::new($scaled)
    try {
        $work = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        if ($big.Width -lt $base.Width*1.24 -or $big.Height -gt $work.Height -or $big.Width -gt $work.Width) {
            throw "Text size was ignored or the window does not fit"
        }
        Write-Output "PASS Windows text size 150% produced $($big.Width)x$($big.Height)"
    } finally {
        $base.Dispose()
        $big.Dispose()
    }
    $window = $sample.MainWindowHandle
    if ([WivreWindow]::GetProp($window,'WivreAcrylic').ToInt32() -or
        ![WivreWindow]::GetProp($window,'WivreRegion').ToInt32()) {throw 'Expected an opaque, rounded fallback'}
    Write-Output 'PASS transparency disabled, rounded solid fallback'
    if (([WivreWindow]::GetProp($window,'WivreMotion').ToInt32() -ne 0) -eq $motion) {throw 'Ignored client animation change'}
    & "$PSScriptRoot/installer-motion.ps1" -Window $window -ApplicationId $sample.Id -Prefix 'setup-large'
    $page = [WivreWindow]::FindWindowEx($window,[IntPtr]::Zero,'#32770',$null)
    [void][WivreWindow]::PostMessage([WivreWindow]::GetDlgItem($page,1001),245,[IntPtr]::Zero,[IntPtr]::Zero)
    $env:WIVRE_VERIFY_CONTROLS = '0'
    & "$PSScriptRoot/capture-desktop.ps1" -ApplicationId $sample.Id -OutputFile "$env:RUNNER_TEMP/setup-large-browse.png" -View setup
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    Start-Sleep -Milliseconds 400
    if ([WivreWindow]::GetLastActivePopup($window) -ne $window) {throw 'Escape did not return from enlarged browser'}
} finally {
    if ($null -ne $sample -and !$sample.HasExited) { $sample.Kill() }
    if ($null -eq $old) { $key.DeleteValue('TextScaleFactor',$false) }
    else { $key.SetValue('TextScaleFactor',$old,[Microsoft.Win32.RegistryValueKind]::DWord) }
    $key.Close()
    if ($null -eq $oldTransparency) { $appearance.DeleteValue('EnableTransparency',$false) }
    else { $appearance.SetValue('EnableTransparency',$oldTransparency,[Microsoft.Win32.RegistryValueKind]::DWord) }
    $appearance.Close()
    [WivreMotionPreference]::Apply($motion)
}
