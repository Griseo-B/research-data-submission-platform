# 用 headless Edge 批量截取原型页面，供《功能界面设计说明》与汇报 PPT 使用
$ErrorActionPreference = 'Continue'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$root = (Get-Location).Path
$base = 'file:///' + ($root -replace '\\', '/') + '/prototype/index.html'
$dir = Join-Path $root 'build\shots'
New-Item -ItemType Directory -Force $dir | Out-Null

# name, 身份 pid, 路由
$shots = @(
  @('login',   '',  ''),
  @('todo',    '2', 'todo'),
  @('papers',  '2', 'papers'),
  @('paper',   '2', 'paper/1'),
  @('batch',   '2', 'batch/2'),
  @('confirm', '5', 'confirm/2'),
  @('review',  '1', 'review'),
  @('exp',     '2', 'exp'),
  @('share',   '6', 'share'),
  @('requests','1', 'requests'),
  @('archive', '2', 'archive'),
  @('audit',   '1', 'audit')
)

foreach ($s in $shots) {
  $name = $s[0]; $who = $s[1]; $go = $s[2]
  if ($who) { $url = $base + '?as=' + $who + '&go=' + $go } else { $url = $base }
  $out = Join-Path $dir "$name.png"
  & $edge --headless=new --disable-gpu --hide-scrollbars --window-size=1440,900 `
    --virtual-time-budget=2500 --user-data-dir="$dir\prof_$name" --screenshot="$out" "$url" 2>&1 | Out-Null
  Start-Sleep -Milliseconds 250
  if (Test-Path $out) { "OK  $name  $([math]::Round((Get-Item $out).Length/1KB,1)) KB" }
  else { "FAIL $name" }
}



