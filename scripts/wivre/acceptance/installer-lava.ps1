# Host-owned, no-op NSIS preview only. Observe the installer window, not the
# desktop. The production installer never sets its position from this script.
param([IntPtr]$Window,[int]$ApplicationId,[IntPtr]$ProgressBar)
$ErrorActionPreference='Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) {throw 'Hosted fixture required'}
$app=Get-Process -Id $ApplicationId
if ($app.Name -ne 'TestSetup' -or $app.MainWindowHandle -ne $Window -or
    [WivreWindow]::GetProp($Window,'WivreMotion').ToInt32() -ne 1) {throw 'Expected the animated setup fixture'}
$frame=[WivreWindow]::Bounds($Window)
$gauge=[WivreWindow]::Bounds($ProgressBar)
if (!$frame.Contains($gauge) -or $gauge.Height -lt 36 -or $frame.Width -gt 950) {throw 'Unexpected progress bounds'}
$gauge.Offset((-$frame.X),(-$frame.Y))
$count=120
$folder=Join-Path $env:RUNNER_TEMP 'motion-frames'
[void][IO.Directory]::CreateDirectory($folder)
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Collections.Generic;
public static class WivreLight {
    public static int[] Row(Bitmap bmp,Rectangle b,int offset,int component,int lo,int hi) {
        int y=b.Top+b.Height/2+offset;
        var result=new List<int>();
        for (int x=b.Width*lo/100; x<b.Width*hi/100; x+=3) {
            Color c=bmp.GetPixel(b.X+x,y);
            result.Add(component==1 ? c.G : c.R);
        }
        return result.ToArray();
    }
    public static int Head(Bitmap bmp,Rectangle b) {
        int y=b.Top+b.Height/2;
        for (int x=b.Width-1;x>=0;--x) if (bmp.GetPixel(x+b.Left,y).R>180) return x+1;
        return 0;
    }
    public static double Temporal(int[][] frames) {
        double sum=0;
        for (int x=0;x<frames[0].Length;++x) {
            int lo=255,hi=0;
            foreach (int[] r in frames) {lo=Math.Min(lo,r[x]);hi=Math.Max(hi,r[x]);}
            sum+=hi-lo;
        }
        return Math.Round(sum/frames[0].Length,2);
    }
    public static double Correlation(int[][] a,int[][] b) {
        // Per-column means remove the static gradient before measuring how
        // nearby reflection and shadow change with the moving substance.
        double ab=0,aa=0,bb=0;
        for (int x=0;x<a[0].Length;++x) {
            double ma=0,mb=0;
            for(int t=0;t<a.Length;++t){ma+=a[t][x]; mb+=b[t][x];}
            ma/=a.Length;
            mb/=b.Length;
            for(int t=0;t<a.Length;++t){
                double da=a[t][x]-ma, db=b[t][x]-mb;
                aa+=da*da; bb+=db*db; ab+=da*db;
            }
        }
        return Math.Round(ab/Math.Sqrt(Math.Max(1,aa*bb)),3);
    }
}
'@
$lo=[WivreWindow]::NumberMessage($ProgressBar,0x407,[IntPtr]1,[IntPtr]::Zero).ToInt32()
$hi=[WivreWindow]::NumberMessage($ProgressBar,0x407,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()
$original=[WivreWindow]::NumberMessage($ProgressBar,0x408,[IntPtr]::Zero,[IntPtr]::Zero)
if ($hi -le $lo) {throw 'Missing progress range'}
$shots=[System.Collections.Generic.List[System.Drawing.Bitmap]]::new()
$stamps=@()
$expected=0
$counters='WivreFaces','WivreRibbons','WivreTracks'
$counts=@{}
foreach ($key in $counters) {$counts[$key]=[WivreWindow]::GetProp($Window,$key).ToInt32()}
$cpu=($app.TotalProcessorTime).TotalMilliseconds
try {
    try {
        $clock=[System.Diagnostics.Stopwatch]::StartNew()
        for ($i=0; $i -lt $count; $i++) {
            if ($i -eq 0 -or $i -eq 12 -or $i -eq 21 -or $i -eq 30 -or $i -eq 82 -or $i -eq 94 -or $i -eq 108) {
                $fraction=@{0=0.12;12=0.24;21=0.45;30=0.63;82=0.70;94=0.82;108=0.96}[$i]
                $value=$lo+[int](($hi-$lo)*$fraction)
                [void][WivreWindow]::NumberMessage($ProgressBar,0x402,[IntPtr]$value,[IntPtr]::Zero)
                if ($i -eq 0) {
                    Start-Sleep -Milliseconds 300
                    $clock.Restart()
                }
                if ($i -eq 30) {
                    $actual=[WivreWindow]::NumberMessage($ProgressBar,0x408,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32()
                    $expected=[int]($gauge.Width*($actual-$lo)/($hi-$lo))
                }
            }
            $remain=[int]($i*50-$clock.ElapsedMilliseconds)
            if ($remain -gt 0) {[Threading.Thread]::Sleep($remain)}
            if ([WivreWindow]::GetForegroundWindow() -ne $Window -or
                [WivreWindow]::Bounds($Window) -ne $frame) {throw 'Fixture moved or lost focus during capture'}
            [WivreBackdrop]::Require($Window)
            $shot=[System.Drawing.Bitmap]::new($frame.Width,$frame.Height)
            $shots.Add($shot)
            $draw=[System.Drawing.Graphics]::FromImage($shot)
            try {
                $draw.CopyFromScreen($frame.Location,[System.Drawing.Point]::Empty,$frame.Size)
            } finally { $draw.Dispose() }
            [WivreBackdrop]::VerifyEnds($shot)
            $stamps+=$clock.ElapsedMilliseconds
        }
        foreach ($key in $counters) {$counts[$key]=[WivreWindow]::GetProp($Window,$key).ToInt32()-$counts[$key]}
        $app.Refresh()
        $cpu=[Math]::Round($app.TotalProcessorTime.TotalMilliseconds-$cpu)
    } finally {
        [void][WivreWindow]::NumberMessage($ProgressBar,0x402,$original,[IntPtr]::Zero)
    }
    $liquid=@();$gleam=@();$shade=@();$header=@();$cold=@();$edge=@()
    for ($i=0; $i -lt $count; $i++) {
        $image=$shots[$i]
        $image.Save((Join-Path $folder ('frame-{0:D3}.png' -f $i)),[System.Drawing.Imaging.ImageFormat]::Png)
        if ($i -eq 62) { $image.Save("$env:RUNNER_TEMP/setup-held.png",[System.Drawing.Imaging.ImageFormat]::Png) }
        if ($i -ge 40 -and $i -lt 82) {
            $edge+=[WivreLight]::Head($image,$gauge)
            $liquid+=,([WivreLight]::Row($image,$gauge,0,1,6,56))
            $gleam+=,([WivreLight]::Row($image,$gauge,-8,0,6,56))
            $shade+=,([WivreLight]::Row($image,$gauge,13,0,6,56))
            $cold+=,([WivreLight]::Row($image,$gauge,0,0,73,94))
            $header+=,([WivreLight]::Row($image,$gauge,(36-$gauge.Top-$gauge.Height/2),0,52,97))
        }
    }
    $report=[ordered]@{
        frames=$count; elapsedMs=$stamps[-1]; timestampsMs=$stamps; setupCpuMs=$cpu
        paintCounts=$counts; trackPixels=$gauge.Width; expectedPixels=$expected; heldPixels=@($edge | Sort-Object -Unique)
        heldFrames=$edge.Count; lavaRange=[WivreLight]::Temporal($liquid)
        reflectionRange=[WivreLight]::Temporal($gleam); shadowRange=[WivreLight]::Temporal($shade)
        headerRange=[WivreLight]::Temporal($header); unfilledRange=[WivreLight]::Temporal($cold)
        reflectionCorrelation=[WivreLight]::Correlation($liquid,$gleam)
        shadowCorrelation=[WivreLight]::Correlation($liquid,$shade)
    }
    $report | ConvertTo-Json -Depth 4 | Set-Content "$env:RUNNER_TEMP/setup-lava.json" -Encoding UTF8
    Write-Output ("Observed flowing glass "+($report | ConvertTo-Json -Compress -Depth 4))
    if ($report.heldPixels.Count -ne 1 -or [Math]::Abs($edge[0]-$expected) -gt 1 -or $report.unfilledRange -gt 1) {
        throw 'Progress moved without a native position change'
    }
    if ($report.headerRange -lt 8 -or $report.lavaRange -lt 16 -or $report.reflectionRange -lt 12 -or
        $report.shadowRange -lt 2 -or $report.reflectionCorrelation -lt .30 -or $report.shadowCorrelation -gt -.30) {
        throw 'Insufficient motion or localized lighting of the held progress bar'
    }
    Write-Output "PASS moving lava with stable native progress, reflections, contact shadow and a stationary empty track"
} finally {
    foreach ($image in $shots) { $image.Dispose() }
}
