# Generates public/og.png (1200x630) and public/apple-touch-icon.png (180x180).
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/generate-og.ps1
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$public = Join-Path $root "public"

function New-Brush([string]$hex) {
  return [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($hex))
}

function Draw-DotGrid([System.Drawing.Graphics]$g, [int]$width, [int]$height, [string]$color, [int]$spacing) {
  $brush = New-Brush $color
  for ($x = $spacing; $x -lt $width; $x += $spacing) {
    for ($y = $spacing; $y -lt $height; $y += $spacing) {
      $g.FillEllipse($brush, $x, $y, 2, 2)
    }
  }
  $brush.Dispose()
}

function New-Canvas([int]$width, [int]$height, [string]$bg) {
  $bitmap = [System.Drawing.Bitmap]::new($width, $height)
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml($bg))
  return @($bitmap, $g)
}

# ---------------------------------------------------------------- OG image
$og = New-Canvas 1200 630 "#0c0e0b"
$bmp = $og[0]; $g = $og[1]
Draw-DotGrid $g 1200 630 "#1b2118" 26

$green = New-Brush "#8be28b"
$white = New-Brush "#eef1e6"
$muted = New-Brush "#9ba18d"
$line = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#262b20"), 1)

# frame
$g.DrawRectangle($line, 40, 40, 1120, 550)

# logo mark
$g.FillRectangle((New-Brush "#121510"), 72, 72, 46, 46)
$g.DrawRectangle($line, 72, 72, 46, 46)
$markFont = [System.Drawing.Font]::new("Consolas", 18, [System.Drawing.FontStyle]::Bold)
$g.DrawString("AS", $markFont, $green, 78, 80)
$g.DrawString(".", $markFont, $white, 100, 80)
$brandFont = [System.Drawing.Font]::new("Consolas", 15, [System.Drawing.FontStyle]::Regular)
$g.DrawString("AGENTSKILLSMD.ONLINE", $brandFont, $muted, 132, 86)

# title
$titleFont = [System.Drawing.Font]::new("Segoe UI", 62, [System.Drawing.FontStyle]::Bold)
$monoTitle = [System.Drawing.Font]::new("Consolas", 58, [System.Drawing.FontStyle]::Bold)
$g.DrawString("Agent Skills &", $titleFont, $white, 72, 170)
$g.DrawString("SKILL.md", $monoTitle, $green, 72, 260)
$g.DrawString("Directory", $titleFont, $white, 390, 262)

# subtitle
$subFont = [System.Drawing.Font]::new("Segoe UI", 23, [System.Drawing.FontStyle]::Regular)
$g.DrawString("Copy-paste skills for OpenCode, Claude Code, Codex and Cursor.", $subFont, $muted, 74, 360)
$g.DrawString("Real SKILL.md files. One click to copy, download or save.", $subFont, $muted, 74, 397)

# bottom row
$bottomFont = [System.Drawing.Font]::new("Consolas", 17, [System.Drawing.FontStyle]::Regular)
$smallMono = [System.Drawing.Font]::new("Consolas", 13, [System.Drawing.FontStyle]::Regular)
$g.DrawString("agentskillsmd.online", $bottomFont, $green, 74, 528)
$stats = "REAL SKILLS  /  OPEN FORMAT  /  STATIC + FAST"
$statsWidth = $g.MeasureString($stats, $smallMono).Width
$g.DrawString($stats, $smallMono, $muted, 1126 - $statsWidth, 532)

# terminal prompt accent
$promptFont = [System.Drawing.Font]::new("Consolas", 34, [System.Drawing.FontStyle]::Bold)
$g.DrawString(">_", $promptFont, $green, 1024, 92)

$g.Dispose()
$bmp.Save((Join-Path $public "og.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# ------------------------------------------------------- apple touch icon
$icon = New-Canvas 180 180 "#0c0e0b"
$ibmp = $icon[0]; $ig = $icon[1]
$ig.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$ig.FillRectangle((New-Brush "#0c0e0b"), 0, 0, 180, 180)
$rounded = [System.Drawing.Drawing2D.GraphicsPath]::new()
$radius = 34
$rounded.AddArc(4, 4, $radius * 2, $radius * 2, 180, 90)
$rounded.AddArc(176 - $radius * 2, 4, $radius * 2, $radius * 2, 270, 90)
$rounded.AddArc(176 - $radius * 2, 176 - $radius * 2, $radius * 2, $radius * 2, 0, 90)
$rounded.AddArc(4, 176 - $radius * 2, $radius * 2, $radius * 2, 90, 90)
$rounded.CloseFigure()
$ig.FillPath((New-Brush "#121510"), $rounded)
$iconPen = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#2b3326"), 3)
$ig.DrawPath($iconPen, $rounded)
$chevronFont = [System.Drawing.Font]::new("Consolas", 52, [System.Drawing.FontStyle]::Bold)
$ig.DrawString(">", $chevronFont, $green, 38, 46)
$underscoreFont = [System.Drawing.Font]::new("Consolas", 42, [System.Drawing.FontStyle]::Bold)
$ig.DrawString("_", $underscoreFont, $white, 88, 60)
$ig.Dispose()
$ibmp.Save((Join-Path $public "apple-touch-icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$ibmp.Dispose()

$green.Dispose(); $white.Dispose(); $muted.Dispose(); $line.Dispose()
$titleFont.Dispose(); $monoTitle.Dispose(); $subFont.Dispose(); $markFont.Dispose()
$brandFont.Dispose(); $bottomFont.Dispose(); $smallMono.Dispose(); $promptFont.Dispose()
$chevronFont.Dispose(); $underscoreFont.Dispose(); $rounded.Dispose(); $iconPen.Dispose()

Write-Host "Wrote public/og.png and public/apple-touch-icon.png"
