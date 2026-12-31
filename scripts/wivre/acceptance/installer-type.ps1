# Disposable Windows runner only. Launch a fresh fixture after setting the
# current test user's text size. Restore the original value on every exit.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) { throw 'Expected an isolated hosted runner' }
& "$PSScriptRoot/installer-preferences.ps1"
$motion = [WivreMotionPreference]::Get()
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Accessibility')
$old = $key.GetValue('TextScaleFactor')
$appearance = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Windows\CurrentVersion\Themes\Personalize')
$oldTransparency = $appearance.GetValue('EnableTransparency')
$sample = $null
try {
    [WivreMotionPreference]::Apply($false)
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
    if ([WivreWindow]::GetProp($window,'WivreBlurSurface').ToInt32() -or
        ![WivreWindow]::GetProp($window,'WivreRegion').ToInt64()) {throw 'Expected an opaque, rounded fallback'}
    Write-Output 'PASS transparency disabled, rounded solid fallback'
    & "$PSScriptRoot/installer-material.ps1" -Window $window -Prefix setup-large -Solid
    if ([WivreWindow]::GetProp($window,'WivreMotion').ToInt32()) {throw 'Ignored client animation change'}
    & "$PSScriptRoot/installer-motion.ps1" -Window $window -ApplicationId $sample.Id -Prefix 'setup-large'
    # The upper-right material remains visible, but its pixels must stop
    # changing when the OS disables client-area animation.
    $region = [WivreWindow]::Bounds([WivreWindow]::GetDlgItem($window,4906))
    if ($region.Width -lt 180 -or $region.Height -lt 60) {throw 'Missing flow pane'}
    $image = [System.Drawing.Bitmap]::new($region.Width,$region.Height)
    $paint = [System.Drawing.Graphics]::FromImage($image)
    try {
        $pixels = @()
        foreach ($frame in 1,2) {
            Start-Sleep -Milliseconds 550
            [WivreBackdrop]::Require($window)
            $paint.CopyFromScreen($region.Location,[System.Drawing.Point]::Empty,$region.Size)
            $row=for ($x=20; $x -lt $region.Width-20; $x+=3) {
                for ($y=12; $y -lt $region.Height-12; $y+=6) { $image.GetPixel($x,$y).ToArgb() }
            }
            $pixels += ($row -join ',')
        }
        if ($pixels[0] -ne $pixels[1]) {throw 'The material moved with animations disabled'}
        Write-Output 'PASS stationary glass with motion disabled'
    } finally { $paint.Dispose(); $image.Dispose() }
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
