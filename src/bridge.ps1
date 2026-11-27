param([ValidateSet('watch','measure','prepare','focus')][string]$Action='watch',[long]$Handle=0,[int]$Timeout=20000)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Desktop {
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int cmd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a,uint b,bool attach);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string cls,string title);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect rect);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int attribute,out Rect rect,int size);
  [StructLayout(LayoutKind.Sequential)] public struct Rect {public int Left,Top,Right,Bottom;}
  public static bool VisibleRect(IntPtr h,out Rect rect) {
    return DwmGetWindowAttribute(h,9,out rect,Marshal.SizeOf(typeof(Rect)))==0 || GetWindowRect(h,out rect);
  }
  public static bool Focus(IntPtr h) {
    if(IsIconic(h)) ShowWindowAsync(h,9);
    if(SetForegroundWindow(h) && GetForegroundWindow()==h) return true;
    uint self=GetCurrentThreadId(), foreground=GetWindowThreadProcessId(GetForegroundWindow(),IntPtr.Zero);
    bool attached=foreground!=0 && foreground!=self && AttachThreadInput(self,foreground,true);
    try { BringWindowToTop(h); SetForegroundWindow(h); }
    finally { if(attached) AttachThreadInput(self,foreground,false); }
    return GetForegroundWindow()==h;
  }
}
'@

function Emit($value) { [Console]::WriteLine(($value | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
function CodexWindows {
  @(Get-Process -Name ChatGPT,Codex -ErrorAction SilentlyContinue | Where-Object {
    $_.MainWindowHandle -ne 0 -and $_.Path -match '(?i)[\\/]OpenAI\.Codex_[^\\/]+[\\/]app[\\/](ChatGPT|Codex)\.exe$|[\\/]Programs[\\/](Codex|ChatGPT)[\\/](ChatGPT|Codex)\.exe$'
  })
}
function Details([IntPtr]$target, [bool]$findLogo=$false) {
  $rect = New-Object Desktop+Rect
  [void][Desktop]::VisibleRect($target,[ref]$rect)
  $details=@{status='ready';handle=$target.ToInt64();rect=@($rect.Left,$rect.Top,$rect.Right,$rect.Bottom)}
  if (-not $findLogo -or [Desktop]::IsIconic($target)) { return $details }
  try {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $root=[Windows.Automation.AutomationElement]::FromHandle($target)
    $condition=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Image)
    $width=$rect.Right-$rect.Left
    $height=$rect.Bottom-$rect.Top
    $candidates=@(foreach ($icon in $root.FindAll([Windows.Automation.TreeScope]::Descendants,$condition)) {
      $entry=$icon.Current
      if ($entry.IsOffscreen -or ($entry.Name -notmatch '^(Codex|ChatGPT)( logo| icon)?$' -and $entry.AutomationId -notmatch '^(codex|chatgpt)[_-]?logo$')) { continue }
      $box=$entry.BoundingRectangle
      if ($box.IsEmpty -or $box.Width -lt 24 -or $box.Height -lt 24 -or $box.Width -gt [Math]::Min(360,$width*.22)) { continue }
      $aspect=$box.Width/$box.Height
      if ($aspect -lt .72 -or $aspect -gt 1.38) { continue }
      $x=$box.X+$box.Width/2-$rect.Left
      $y=$box.Y+$box.Height/2-$rect.Top
      if ($x -lt $width*.27 -or $x -gt $width*.90 -or $y -lt $height*.20 -or $y -gt $height*.77) { continue }
      @{x=$box.X;y=$box.Y;width=$box.Width;height=$box.Height}
    })
    if ($candidates.Count -eq 1) {
      $details.logoRect=$candidates[0]
    }
  } catch {}
  $details
}

if ($Action -ne 'watch') {
  $target=[IntPtr]$Handle
  if (-not [Desktop]::IsWindow($target) -or -not (CodexWindows | Where-Object MainWindowHandle -eq $target)) { Emit @{status='lost'}; exit }
  if ($Action -eq 'measure') { Emit (Details $target $true); exit }
  if ($Action -eq 'prepare') {
    if ([Desktop]::IsIconic($target)) { [void][Desktop]::ShowWindowAsync($target,9); Start-Sleep -Milliseconds 120 }
    [void][Desktop]::Focus($target)
    Emit (Details $target); exit
  }
  for ($attempt=0; $attempt -lt 4; $attempt++) {
    if ([Desktop]::Focus($target)) { Emit @{status='focused';handle=$Handle}; exit }
    Start-Sleep -Milliseconds 100
  }
  Emit @{status='focus-denied';handle=$Handle}; exit
}

$initial=@(CodexWindows)
$candidate = Get-StartApps | Where-Object AppID -Match '^OpenAI\.Codex_.+!App$' | Select-Object -First 1
if (-not $candidate) { $candidate = Get-StartApps | Where-Object AppID -eq 'com.openai.codex' | Select-Object -First 1 }
if (-not $initial.Count) {
  if (-not $candidate) { Emit @{status='missing'}; exit }
  Start-Process -FilePath explorer.exe -ArgumentList ('shell:AppsFolder\'+$candidate.AppID) -WindowStyle Hidden
}
$watch=[Diagnostics.Stopwatch]::StartNew()
$previous=0
while ($watch.ElapsedMilliseconds -lt $Timeout) {
  foreach ($process in (CodexWindows)) {
    $target=$process.MainWindowHandle
    $renderer=[Desktop]::FindWindowEx($target,[IntPtr]::Zero,'Chrome_RenderWidgetHostHWND',$null)
    if ([Desktop]::IsWindowVisible($target) -and [Desktop]::IsWindowEnabled($target) -and -not [Desktop]::IsHungAppWindow($target) -and ($renderer -ne [IntPtr]::Zero -or $process.WaitForInputIdle(50))) {
      if ($target.ToInt64() -eq $previous) { Emit (Details $target); exit }
      $previous=$target.ToInt64()
      break
    }
  }
  Start-Sleep -Milliseconds 240
}
Emit @{status='timeout'}
