# Disposable Windows runner only. Launch a fresh fixture after setting the
# current test user's text size. Restore the original value on every exit.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) { throw 'Expected an isolated hosted runner' }
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Accessibility')
$old = $key.GetValue('TextScaleFactor')
$sample = $null
try {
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
} finally {
    if ($null -ne $sample -and !$sample.HasExited) { $sample.Kill() }
    if ($null -eq $old) { $key.DeleteValue('TextScaleFactor',$false) }
    else { $key.SetValue('TextScaleFactor',$old,[Microsoft.Win32.RegistryValueKind]::DWord) }
    $key.Close()
}
