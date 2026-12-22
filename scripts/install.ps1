param(
  [string]$Repo = $(if ($env:ANTUMI_SLIDER_REPO) { $env:ANTUMI_SLIDER_REPO } else { "QH4Ze/antumi-effort-slider" }),
  [string]$Branch = $(if ($env:ANTUMI_SLIDER_BRANCH) { $env:ANTUMI_SLIDER_BRANCH } else { "main" }),
  [string]$Mirror = $(if ($env:ANTUMI_SLIDER_MIRROR) { $env:ANTUMI_SLIDER_MIRROR } else { "" }),
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "需要安装 Node.js 20+ 后再运行（https://nodejs.org/）。"
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("antumi-effort-slider-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path (Join-Path $tmp "lib"), (Join-Path $tmp "tools") -Force | Out-Null

$rawBase = "https://raw.githubusercontent.com/$Repo/$Branch"
if ($Mirror) { $rawBase = ($Mirror.TrimEnd("/") + "/" + $rawBase) }

$files = @("package.json", "lib/client.js", "lib/token-board.js", "lib/usage-collector.cjs", "tools/asar-util.cjs", "tools/patch-asar.cjs")
try {
  foreach ($f in $files) {
    $url = "$rawBase/$f"
    $dst = Join-Path $tmp $f
    Invoke-WebRequest -Uri $url -OutFile $dst -UseBasicParsing
  }
  $action = if ($Uninstall) { "uninstall" } else { "install" }
  & node (Join-Path $tmp "tools\patch-asar.cjs") $action
} finally {
  Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
