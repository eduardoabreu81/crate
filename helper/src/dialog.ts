// Crate Helper's windows, drawn like Live's own dialogs: the user's Live theme colours, Ableton
// Sans from their Live install, flat Live buttons, and a title bar in the theme's colour.
// Windows Forms through PowerShell (ships with every Windows). The text travels in environment
// variables, never inside the script, so nothing in an extension's name or description can
// inject commands; the script itself goes in -EncodedCommand.
import { spawnSync } from "node:child_process";
import { liveTheme } from "./theme.js";

type Kind = "info" | "warning" | "error" | "question";

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Crate -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
'@
[Crate.Native]::SetProcessDPIAware() | Out-Null

# Live 12's default theme, used for any colour the user's theme does not give
$defaults = @{ SurfaceBackground = '#363636'; ControlForeground = '#b5b5b5'; TextDisabled = '#757575';
  SurfaceHighlight = '#464646'; ControlFillHandle = '#5d5d5d'; ControlContrastFrame = '#111111';
  ChosenDefault = '#ffad56'; ControlOnForeground = '#070707'; Alert = '#e76942'; ControlBackground = '#1e1e1e' }
$theme = $null
if ($env:CRATE_COLORS) { $theme = ConvertFrom-Json $env:CRATE_COLORS }
function Get-Colour([string]$k) {
  $v = $null
  if ($theme) { $v = $theme.$k }
  if (-not ($v -match '^#[0-9a-fA-F]{6}')) { $v = $defaults[$k] }
  [Drawing.ColorTranslator]::FromHtml($v.Substring(0, 7))
}

# Ableton Sans from the user's Live install, else Segoe UI
$fonts = New-Object Drawing.Text.PrivateFontCollection
if ($env:CRATE_FONTS) {
  foreach ($f in 'AbletonSansSmall-Regular.ttf', 'AbletonSansSmall-Bold.ttf') {
    $p = Join-Path $env:CRATE_FONTS $f
    if (Test-Path -LiteralPath $p) { $fonts.AddFontFile($p) }
  }
}
function New-UiFont([float]$size, [bool]$bold) {
  $style = if ($bold) { [Drawing.FontStyle]::Bold } else { [Drawing.FontStyle]::Regular }
  foreach ($fam in $fonts.Families) { if ($fam.IsStyleAvailable($style)) { return New-Object Drawing.Font($fam, $size, $style) } }
  New-Object Drawing.Font('Segoe UI', $size, $style)
}

$form = New-Object Windows.Forms.Form
$form.Text = $env:CRATE_TITLE
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false; $form.MinimizeBox = $false; $form.ShowIcon = $false; $form.ShowInTaskbar = $true
$form.StartPosition = 'CenterScreen'; $form.TopMost = $true
$form.AutoScaleMode = 'None'
$form.BackColor = Get-Colour 'SurfaceBackground'
$form.ForeColor = Get-Colour 'ControlForeground'
$g = $form.CreateGraphics(); $scale = $g.DpiX / 96; $g.Dispose()
function Get-Px([double]$n) { [int][math]::Round($n * $scale) }

$pad = Get-Px 20; $width = Get-Px 480
$text = ($env:CRATE_TEXT -replace "\r", '').Trim()
$parts = $text -split "\n\n", 2

function New-Text([string]$t, $font, $colour, [int]$top) {
  $l = New-Object Windows.Forms.Label
  $l.UseCompatibleTextRendering = $true
  $l.Text = $t; $l.Font = $font; $l.ForeColor = $colour; $l.AutoSize = $false
  $l.Size = $l.GetPreferredSize((New-Object Drawing.Size($width, 0)))
  if ($l.Width -gt $width) { $l.Width = $width }
  $l.Location = New-Object Drawing.Point($pad, $top)
  $form.Controls.Add($l)
  $l
}
$titleColour = if ($env:CRATE_KIND -eq 'error') { Get-Colour 'Alert' } else { Get-Colour 'ControlForeground' }
$title = New-Text $parts[0] (New-UiFont 10.5 $true) $titleColour $pad
$y = $title.Bottom
if ($parts.Count -gt 1) { $body = New-Text $parts[1] (New-UiFont 9 $false) (Get-Colour 'ControlForeground') ($y + (Get-Px 12)); $y = $body.Bottom }

function New-LiveButton([string]$label, [bool]$primary, $result) {
  $b = New-Object Windows.Forms.Button
  $b.Text = $label; $b.DialogResult = $result
  $b.UseCompatibleTextRendering = $true
  $b.Font = New-UiFont 9 $false
  $b.FlatStyle = 'Flat'
  $b.FlatAppearance.BorderColor = Get-Colour 'ControlContrastFrame'
  if ($primary) {
    $b.BackColor = Get-Colour 'ChosenDefault'; $b.ForeColor = Get-Colour 'ControlOnForeground'
    $b.FlatAppearance.MouseOverBackColor = [Windows.Forms.ControlPaint]::Light($b.BackColor, 0.3)
  } else {
    $b.BackColor = Get-Colour 'SurfaceHighlight'; $b.ForeColor = Get-Colour 'ControlForeground'
    $b.FlatAppearance.MouseOverBackColor = Get-Colour 'ControlFillHandle'
  }
  $b.FlatAppearance.MouseDownBackColor = $b.FlatAppearance.MouseOverBackColor
  $w = [math]::Max((Get-Px 84), $b.GetPreferredSize([Drawing.Size]::Empty).Width + (Get-Px 16))
  $b.Size = New-Object Drawing.Size($w, (Get-Px 24))
  $b
}
$labels = $env:CRATE_BUTTONS -split '\|'
$buttons = @()
if ($labels.Count -ge 2) {
  $yes = New-LiveButton $labels[0] $true ([Windows.Forms.DialogResult]::Yes)
  $no = New-LiveButton $labels[1] $false ([Windows.Forms.DialogResult]::No)
  $buttons = @($no, $yes); $form.AcceptButton = $yes; $form.CancelButton = $no
} else {
  $ok = New-LiveButton $labels[0] $true ([Windows.Forms.DialogResult]::OK)
  $buttons = @($ok); $form.AcceptButton = $ok; $form.CancelButton = $ok
}
$y += Get-Px 22
$x = $pad + $width
foreach ($b in $buttons) { $x -= $b.Width; $b.Location = New-Object Drawing.Point($x, $y); $form.Controls.Add($b); $x -= Get-Px 6 }
$form.ClientSize = New-Object Drawing.Size(($width + 2 * $pad), ($y + (Get-Px 24) + $pad))

# Title bar in the theme's colours (Windows 11; older Windows ignores it)
$h = $form.Handle
# COLORREF 0x00BBGGRR. Widen to int first: shifting a [byte] keeps a byte and drops green and blue.
function Get-Ref($c) { ([int]$c.R) -bor (([int]$c.G) -shl 8) -bor (([int]$c.B) -shl 16) }
$dark = [int](($form.BackColor.GetBrightness()) -lt 0.5)
try {
  [Crate.Native]::DwmSetWindowAttribute($h, 20, [ref]$dark, 4) | Out-Null
  $v = Get-Ref $form.BackColor; [Crate.Native]::DwmSetWindowAttribute($h, 35, [ref]$v, 4) | Out-Null
  $v = Get-Ref $form.ForeColor; [Crate.Native]::DwmSetWindowAttribute($h, 36, [ref]$v, 4) | Out-Null
  $v = Get-Ref (Get-Colour 'ControlContrastFrame'); [Crate.Native]::DwmSetWindowAttribute($h, 34, [ref]$v, 4) | Out-Null
} catch { }
# Node starts this process hidden (windowsHide), and Windows applies that to the first window the
# process shows: spend that first call here, so the dialog itself appears.
[Crate.Native]::ShowWindow($h, 0) | Out-Null
$form.Add_Shown({ $form.Activate(); $form.AcceptButton.Focus() })
$r = $form.ShowDialog()
Write-Output $r
`;

function box(title: string, text: string, kind: Kind, buttons: string[]): string {
  const theme = liveTheme();
  const res = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")], {
    env: {
      ...process.env,
      CRATE_TEXT: text,
      CRATE_TITLE: title,
      CRATE_KIND: kind,
      CRATE_BUTTONS: buttons.join("|"),
      CRATE_COLORS: theme ? JSON.stringify(theme.colors) : "",
      CRATE_FONTS: theme?.fonts ?? "",
    },
    encoding: "utf8",
    windowsHide: true,
  });
  if (res.status !== 0 && res.stderr) console.error(res.stderr);
  return (res.stdout ?? "").trim();
}

export const info = (title: string, text: string) => void box(title, text, "info", ["OK"]);
export const warn = (title: string, text: string) => void box(title, text, "warning", ["OK"]);
export const fail = (title: string, text: string) => void box(title, text, "error", ["OK"]);
/** True only for the first (accept) button; closing the window counts as no. */
export const confirm = (title: string, text: string, yes = "Yes", no = "No") => box(title, text, "question", [yes, no]) === "Yes";
