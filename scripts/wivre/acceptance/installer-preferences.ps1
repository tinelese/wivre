# Setup preview only. Each caller restores its own initial setting.
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted preview only'}
if ('WivreMotionPreference' -as [type]) {return}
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
