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
$rawBase = "https://raw.githubusercontent.com/$Repo/$Branch"
if ($Mirror) { $rawBase = ($Mirror.TrimEnd("/") + "/" + $rawBase) }

function Fetch-RepoFile([string]$rel) {
  $dst = Join-Path $tmp $rel
  $dir = Split-Path -Parent $dst
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri "$rawBase/$rel" -OutFile $dst -UseBasicParsing
}

try {
  foreach ($f in @("package.json", "lib/manifest.cjs", "tools/asar-util.cjs", "tools/patch-asar.cjs")) {
    Fetch-RepoFile $f
  }
  $manifestPath = Join-Path $tmp "lib\manifest.cjs"
  $deployFiles = & node -e "console.log(require(process.argv[1]).ALL_DEPLOY_FILES.join('\n'))" $manifestPath
  foreach ($rel in $deployFiles) {
    if ($rel -and $rel -ne "manifest.cjs") { Fetch-RepoFile "lib/$rel" }
  }
  $action = if ($Uninstall) { "uninstall" } else { "install" }
  & node (Join-Path $tmp "tools\patch-asar.cjs") $action
} finally {
  Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
