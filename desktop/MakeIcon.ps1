$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path

$icon=Join-Path $PSScriptRoot 'Nomi.ico'

    Add-Type -AssemblyName System.Drawing
    $logo=[Drawing.Bitmap]::new((Join-Path $root 'public\white.png'))
    $images=@()
    foreach($size in @(16,24,32,48,64,128,256)){
        $b=[Drawing.Bitmap]::new($size,$size)
        $g=[Drawing.Graphics]::FromImage($b)
        $g.SmoothingMode='AntiAlias'
        $g.InterpolationMode='HighQualityBicubic'
        $g.PixelOffsetMode='HighQuality'
        $g.ScaleTransform(($size/256.0),($size/256.0))
        $outline=[Drawing.Drawing2D.GraphicsPath]::new()
        $outline.AddArc(6,6,104,104,180,90)
        $outline.AddArc(146,6,104,104,270,90)
        $outline.AddArc(146,146,104,104,0,90)
        $outline.AddArc(6,146,104,104,90,90)
        $outline.CloseFigure()
        $bg=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(0,0),[Drawing.Point]::new(255,255),[Drawing.Color]::FromArgb(53,52,62),[Drawing.Color]::FromArgb(12,12,16))
        $g.FillPath($bg,$outline)
        $g.SetClip($outline)
        $g.DrawImage($logo,[Drawing.Rectangle]::new(-25,-42,320,320))
        $m=[IO.MemoryStream]::new()
        $b.Save($m,[Drawing.Imaging.ImageFormat]::Png)
        $images+=@{Size=$size;Bytes=$m.ToArray()}
        $m.Dispose();$bg.Dispose();$outline.Dispose();$g.Dispose();$b.Dispose()
    }
    $logo.Dispose()
    $outFile=[IO.BinaryWriter]::new([IO.File]::Create($icon))
    try {
        $outFile.Write([uint16]0);$outFile.Write([uint16]1);$outFile.Write([uint16]$images.Count)
        $offset=6+16*$images.Count
        foreach($image in $images){
            $outFile.Write([byte]($image.Size%256));$outFile.Write([byte]($image.Size%256))
            $outFile.Write([uint16]0);$outFile.Write([uint16]1);$outFile.Write([uint16]32)
            $outFile.Write([uint32]$image.Bytes.Length);$outFile.Write([uint32]$offset)
            $offset+=$image.Bytes.Length
        }
        foreach($image in $images){$outFile.Write([byte[]]$image.Bytes)}
    } finally {$outFile.Dispose()}

