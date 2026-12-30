# A compositor request alone does not prove that light passes through.
# The test owns both windows and samples only the installer rectangle.
param([IntPtr]$Window,[string]$OutputDirectory=$env:RUNNER_TEMP,
      [string]$Prefix='setup',[switch]$RequireTransmission,[switch]$Solid,[IntPtr]$PickerOwner=[IntPtr]::Zero)
$ErrorActionPreference='Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$env:RUNNER_TEMP) { throw 'Hosted preview only' }
if (!('WivrePhotometry' -as [type])) {
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
public static class WivrePhotometry {
    // Measure the signed blue/gold response, including its spatial frequency.
    public static double Response(Bitmap image,Rectangle r,bool stripes) {
        double a=0,b=0;
        int na=0,nb=0;
        for(int x=r.Left;x<r.Right;++x) for(int y=r.Top;y<r.Bottom;++y) {
            Color c=image.GetPixel(x,y);
            if (stripes && ((x/4)&1)!=0) { b+=c.R-c.B; ++nb; }
            else { a+=c.R-c.B; ++na; }
        }
        return Math.Round(a/na-(stripes ? b/nb : 0),3);
    }
    static double Linear(byte v) {
        double x=v/255.0;
        return x<=0.04045 ? x/12.92 : Math.Pow((x+.055)/1.055,2.4);
    }
    static double Luminance(Color c) {
        return .2126*Linear(c.R)+.7152*Linear(c.G)+.0722*Linear(c.B);
    }
    public static double[] Legibility(Bitmap image,Rectangle edit,Color board,int alpha) {
        int x0=edit.Left+edit.Width/7,x1=edit.Right-edit.Width/12;
        int y0=edit.Top+edit.Height/5,y1=edit.Bottom-edit.Height/5;
        double fg=0,bg=0,focus=0;
        int count=0,matched=0;
        Color baseInk=Color.FromArgb(255,246,243),basePanel=Color.FromArgb(43,27,31);
        int opacity=alpha==0 ? 255 : alpha;
        int r=(opacity*43+(255-opacity)*board.R+127)/255;
        int g=(opacity*27+(255-opacity)*board.G+127)/255;
        int b=(opacity*31+(255-opacity)*board.B+127)/255;
        for(int x=x0;x<x1;++x) {
            for(int y=edit.Top;y<edit.Top+edit.Height/8;++y)
                focus=Math.Max(focus,Luminance(image.GetPixel(x,y)));
            for(int y=y0;y<y1;++y) {
                Color c=image.GetPixel(x,y);
                double l=Luminance(c);
                ++count;
                fg=Math.Max(fg,l);
                // Check the predicted field colour over each controlled plate,
                // independently of the broader screenshot smoke check.
                int tolerance=alpha==0 ? 0 : 2;
                if (Math.Abs(c.R-r)<=tolerance && Math.Abs(c.G-g)<=tolerance && Math.Abs(c.B-b)<=tolerance) {
                    bg+=l;
                    ++matched;
                }
            }
        }
        bg/=Math.Max(1,matched);
        return new []{ (Luminance(baseInk)+.05)/(Luminance(basePanel)+.05),
                       (fg+.05)/(bg+.05),(focus+.05)/(bg+.05),1.0*matched/count };
    }
    public static double Seam(Bitmap image,Rectangle gap) {
        double biggest=0;
        foreach(int boundary in new []{gap.Top,gap.Bottom}) {
            for(int c=0;c<3;++c) {
                double step=0;
                for(int x=gap.Left;x<gap.Right;++x) {
                    for(int y=boundary-3;y<boundary+3;++y) {
                        Color p=image.GetPixel(x,y);
                        step+=(y<boundary ? -1 : 1)*(c==0 ? p.R : c==1 ? p.G : p.B);
                    }
                }
                biggest=Math.Max(biggest,Math.Abs(step)/(3*gap.Width));
            }
        }
        return Math.Round(biggest,3);
    }
}
'@
}
$bounds=[WivreWindow]::Bounds($Window)
$behind=$Window
if ($PickerOwner.ToInt64()) {
    $behind=$PickerOwner
    [WivreWindow]::VerifyPicker($PickerOwner,$Window)
    $edit=[WivreWindow]::Bounds([WivreWindow]::GetDlgItem($Window,5101))
    $edit.Offset((-$bounds.Left),(-$bounds.Top))
    $scale=$edit.Height/38.0
    # Sample the top, sidebar margin and gap beside the actual list. The
    # test plate remains behind the original setup, never ahead of it.
    $top=[Drawing.Rectangle]::new([int](28*$scale),[int](49*$scale),[int](100*$scale),[int](8*$scale))
    $body=[Drawing.Rectangle]::new([int](8*$scale),[int](120*$scale),[int](12*$scale),[int](104*$scale))
    $gap=[Drawing.Rectangle]::new([int](157*$scale),[int](149*$scale),[int](6*$scale),[int](80*$scale))
} else {
    $page=[WivreWindow]::FindWindowEx($Window,[IntPtr]::Zero,'#32770',$null)
    $edit=[WivreWindow]::Bounds([WivreWindow]::GetDlgItem($page,1019))
    $browse=[WivreWindow]::Bounds([WivreWindow]::GetDlgItem($page,1001))
    $edit.Offset((-$bounds.Left),(-$bounds.Top))
    $browse.Offset((-$bounds.Left),(-$bounds.Top))
    if ($browse.Left-$edit.Right -lt 6 -or $browse.Top -ne $edit.Top -or $browse.Height -ne $edit.Height) {
        throw 'The path and Browse no longer have a measurable aligned gap'
    }
    $gap=[Drawing.Rectangle]::new(($edit.Right+2),$edit.Top,($browse.Left-$edit.Right-4),$edit.Height)
    $body=[Drawing.Rectangle]::new([int]($bounds.Width*.12),[int]($bounds.Height*.702),[int]($bounds.Width*.55),[int]($bounds.Height*.032))
    $top=[Drawing.Rectangle]::new([int]($bounds.Width*.12),[int]($bounds.Height*.224),[int]($bounds.Width*.47),[int]($bounds.Height*.012))
}
$acrylic=[WivreWindow]::GetProp($Window,'WivreAcrylic').ToInt32() -eq 1
$alpha=[WivreWindow]::GetProp($Window,'WivreTransmission').ToInt32()
$mode=if ($acrylic) {'acrylic'} elseif ($alpha) {'transmission'} else {'solid'}
if ($Solid -and $mode -ne 'solid') {throw 'Transparency remained active while disabled'}
if ($RequireTransmission -and $mode -eq 'solid') {throw 'An enabled, active setup has no transmission path'}
$board=[System.Windows.Forms.Form]::new()
$board.FormBorderStyle='None'
$board.ShowInTaskbar=$false
$board.StartPosition='Manual'
$board.Enabled=$false
$board.Bounds=[Drawing.Rectangle]::Inflate($bounds,32,32)
$pattern=[Drawing.Bitmap]::new(8,8)
$blue=[Drawing.Color]::SteelBlue
$gold=[Drawing.Color]::Goldenrod
$plates=@()
try {
    for ($x=0;$x -lt 8;$x++) {
        for ($y=0;$y -lt 8;$y++) {
            if ($x -lt 4) { $pattern.SetPixel($x,$y,$gold) } else { $pattern.SetPixel($x,$y,$blue) }
        }
    }
    $board.Show()
    foreach ($color in $blue,$gold,[Drawing.Color]::Black) {
        $tag=$color.Name
        if ($tag -eq 'Black') {
            $tag='stripes'
            $board.BackgroundImageLayout='Tile'
            $board.BackgroundImage=$pattern
        } else { $board.BackColor=$color }
        if (![WivreWindow]::SetWindowPos($board.Handle,$behind,($bounds.X-32),($bounds.Y-32),($bounds.Width+64),($bounds.Height+64),0x0050)) {
            throw 'Cannot place the reference surface'
        }
        $board.Refresh()
        [System.Windows.Forms.Application]::DoEvents()
        [void][WivreWindow]::SetForegroundWindow($Window)
        Start-Sleep -Milliseconds 520
        if ([WivreWindow]::GetForegroundWindow() -ne $Window -or [WivreWindow]::Bounds($Window) -ne $bounds) {
            throw 'Installer moved or lost focus'
        }
        [WivreBackdrop]::RequirePlate($Window,$board.Handle)
        $image=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
        $graphics=[Drawing.Graphics]::FromImage($image)
        try {
            $graphics.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size)
            $image.Save("$OutputDirectory/$Prefix-surface-$tag.png",[Drawing.Imaging.ImageFormat]::Png)
            if ($tag -eq 'stripes') {
                $stripeResponse=[Math]::Abs([WivrePhotometry]::Response($image,$body,$true))
                continue
            }
            foreach ($x in 0,($image.Width-1)) {
                foreach ($y in 0,($image.Height-1)) {
                    $c=$image.GetPixel($x,$y)
                    if (($color.B-$color.R)*($c.B-$c.R) -lt 1800) {throw "Opaque corner $x,$y over $tag, pixel $c"}
                }
            }
            $read=[WivrePhotometry]::Legibility($image,$edit,$color,$alpha)
            $seam=[WivrePhotometry]::Seam($image,$gap)
            $plates+=[ordered]@{
                name=$tag; body=[WivrePhotometry]::Response($image,$body,$false)
                top=[WivrePhotometry]::Response($image,$top,$false)
                gap=[WivrePhotometry]::Response($image,$gap,$false)
                largestGapStep=$seam; originalTextContrast=$read[0]; textContrast=$read[1]
                focusContrast=$read[2]; matchingFieldFraction=$read[3]
            }
        } finally { $graphics.Dispose(); $image.Dispose() }
    }
    $difference=[Math]::Abs($plates[0].body-$plates[1].body)
    $headerChange=[Math]::Abs($plates[0].top-$plates[1].top)
    $gapChange=[Math]::Abs($plates[0].gap-$plates[1].gap)
    $ratio=[Math]::Round($stripeResponse/[Math]::Max(1.0,$difference),3)
    $report=[ordered]@{
        requestedMode=$mode; alpha=$alpha; plates=$plates; bodyChange=$difference; headerChange=$headerChange
        gapChange=$gapChange; stripeResponse=$stripeResponse; stripeToSolidRatio=$ratio
        transmitted=($difference -ge 2 -and $headerChange -ge 2 -and $gapChange -ge 2)
        blurred=($difference -ge 2 -and $ratio -lt .5)
    }
    $report | ConvertTo-Json -Depth 5 | Set-Content "$OutputDirectory/$Prefix-material.json" -Encoding UTF8
    Write-Output ($report | ConvertTo-Json -Compress -Depth 5)
    foreach ($sample in $plates) {
        if ($sample.largestGapStep -gt 5) { throw 'Visible seam at native edit boundary' }
        if ($sample.textContrast -lt 4.5 -or $sample.focusContrast -lt 3 -or $sample.matchingFieldFraction -lt .38) {
            throw 'Insufficient path text, focus contrast or predicted field coverage'
        }
    }
    if ($mode -eq 'solid') {
        if ($difference -gt 1 -or $headerChange -gt 1 -or $gapChange -gt 1) { throw 'Solid surface leaked its backdrop' }
    } else {
        if (!$report.transmitted -or [Math]::Abs($gapChange-$difference) -gt [Math]::Max(3.0,$difference*.45)) {
            throw 'The path gap and the surrounding face do not transmit the two plates consistently'
        }
        if ($acrylic -and !$report.blurred) {throw 'Acrylic did not attenuate high spatial frequencies'}
        # Compare the observed red-minus-blue shift against the
        # expected contribution from both known desktop colours.
        $expected=[Math]::Abs(($gold.R-$gold.B)-($blue.R-$blue.B))*(255-$alpha)/255
        if ($alpha -and ($difference -lt 36 -or [Math]::Abs($difference-$expected) -gt 3 -or $ratio -lt .7)) {
            throw 'Compatibility opacity did not transmit the expected real background'
        }
    }
    Write-Output "PASS rounded shoulders, two backgrounds, path continuity and contrast, mode=$mode, blur=$($report.blurred)"
} finally {
    $board.Dispose()
    $pattern.Dispose()
    [void][WivreWindow]::SetForegroundWindow($Window)
}
