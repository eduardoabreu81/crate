param([string]$Dir, [int]$Seconds = 900, [switch]$Once)
# For the README demo (docs/crate-demo.gif), Windows only. Usage (PowerShell 7):
#   pwsh scripts/record-live.ps1 -Dir <frames folder> [-Seconds 900] [-Once]
# Create <frames folder>\stop to end early. Frames are PNGs at Live's real pixel size, plus a .txt
# per frame listing the windows drawn (title|class|x,y,w,h relative to Live's window).
# Records Live as the user sees it: Live's main window plus every visible window on top of it that
# belongs to Live (menus, the Crate dialog) or is Crate Helper's, each drawn with PrintWindow (the
# only capture that works on this PC), composed in z-order. Saves a frame whenever the picture
# changes; stops after $Seconds or when $Dir\stop exists.
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public class Rec {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  public struct RECT { public int L, T, R, B; }
  public class Win { public IntPtr H; public RECT R; public string Title; public string Cls; public uint Pid; }
  public static List<Win> Visible() {
    var list = new List<Win>();
    EnumWindows((h, l) => {
      if (IsWindowVisible(h) && !IsIconic(h)) {
        var w = new Win(); w.H = h; GetWindowRect(h, out w.R);
        var sb = new StringBuilder(256); GetWindowText(h, sb, 256); w.Title = sb.ToString();
        var cb = new StringBuilder(256); GetClassName(h, cb, 256); w.Cls = cb.ToString();
        GetWindowThreadProcessId(h, out w.Pid);
        if (w.R.R - w.R.L > 0 && w.R.B - w.R.T > 0) list.Add(w);
      }
      return true; }, IntPtr.Zero);
    return list; // top of the z-order first
  }
}
"@
[Rec]::SetThreadDpiAwarenessContext([IntPtr](-4)) | Out-Null
New-Item -ItemType Directory -Force $Dir | Out-Null
$until = (Get-Date).AddSeconds($Seconds); $n = 0; $last = $null
function Snap($win) {
  $bw = $win.R.R - $win.R.L; $bh = $win.R.B - $win.R.T
  $b = New-Object Drawing.Bitmap $bw, $bh; $g = [Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
  [Rec]::PrintWindow($win.H, $dc, 2) | Out-Null; $g.ReleaseHdc($dc); $g.Dispose(); $b
}
do {
  $live = Get-Process | Where-Object { $_.ProcessName -like "Ableton Live 12*" } | Select-Object -First 1
  if ($live) {
    $wins = [Rec]::Visible()
    $main = $wins | Where-Object { $_.Pid -eq $live.Id -and $_.Title -like "*Ableton Live 12*" } | Select-Object -First 1
    if ($main) {
      $CW = $main.R.R - $main.R.L; $CH = $main.R.B - $main.R.T
      $layers = @($wins | Where-Object {
        ($_.Pid -eq $live.Id -or $_.Title -eq "Crate Helper") -and
        $_.R.L -lt $main.R.R -and $_.R.R -gt $main.R.L -and $_.R.T -lt $main.R.B -and $_.R.B -gt $main.R.T })
      [array]::Reverse($layers) # bottom first
      $canvas = New-Object Drawing.Bitmap $CW, $CH; $cg = [Drawing.Graphics]::FromImage($canvas)
      $info = @()
      foreach ($layer in $layers) {
        $img = Snap $layer
        $cg.DrawImageUnscaled($img, $layer.R.L - $main.R.L, $layer.R.T - $main.R.T); $img.Dispose()
        $info += "{0}|{1}|{2},{3},{4},{5}" -f $layer.Title, $layer.Cls, ($layer.R.L - $main.R.L), ($layer.R.T - $main.R.T), ($layer.R.R - $layer.R.L), ($layer.R.B - $layer.R.T)
      }
      $cg.Dispose()
      $half = New-Object Drawing.Bitmap $CW, $CH
      $hg = [Drawing.Graphics]::FromImage($half); $hg.InterpolationMode = 'HighQualityBicubic'
      $hg.DrawImage($canvas, 0, 0, $half.Width, $half.Height); $hg.Dispose(); $canvas.Dispose()
      # change detection on a coarse grid of pixels
      $sig = New-Object Text.StringBuilder
      for ($y = 4; $y -lt $half.Height; $y += 23) { for ($x = 4; $x -lt $half.Width; $x += 29) { [void]$sig.Append($half.GetPixel($x, $y).ToArgb()) } }
      $s = $sig.ToString()
      if ($s -ne $last) {
        $n++; $name = "{0:D4}-{1}" -f $n, (Get-Date -Format "HHmmss")
        $half.Save((Join-Path $Dir "$name.png")); Set-Content (Join-Path $Dir "$name.txt") $info
        $last = $s
      }
      $half.Dispose()
    }
  }
  if ($Once) { break }
  Start-Sleep -Milliseconds 700
} while ((Get-Date) -lt $until -and -not (Test-Path (Join-Path $Dir "stop")))
"frames: $n"
