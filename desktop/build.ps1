param([switch]$Test)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $env:TEMP 'forest-lexicon-build-20261228'
New-Item -Path $cache -ItemType Directory -Force | Out-Null
$version = '1.0.4402.50'
$pkg = Join-Path $cache 'pkg.zip'
$sha = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
if (-not (Test-Path -LiteralPath $pkg)) {
    Invoke-WebRequest -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $pkg
}
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $pkg).Hash -ne $sha) { throw "Unexpected WebView2 package." }
$sdk = Join-Path $cache 'sdk'
Expand-Archive -LiteralPath $pkg -DestinationPath $sdk -Force
$lib = Join-Path $sdk 'lib\net462'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$common = @('/nologo','/optimize+','/platform:x64','/codepage:65001',
    '/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Web.Extensions.dll',
    "/win32icon:$root\assets\icon.ico","/win32manifest:$PSScriptRoot\app.manifest",
    "/resource:$sdk\runtimes\win-x64\native\WebView2Loader.dll,WebView2Loader.dll",
    "/resource:$sdk\LICENSE.txt,LICENSE.txt","/resource:$sdk\NOTICE.txt,NOTICE.txt",
    "$PSScriptRoot\Program.cs","$PSScriptRoot\DictionaryWindow.cs")
foreach ($name in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')) {
    $common += @("/r:$lib\$name","/resource:$lib\$name,$name")
}
if ($Test) {
    $smoke = Join-Path $cache 'LexiconSmoke.exe'
    & $csc /target:exe /define:TEST "/out:$smoke" @common "$PSScriptRoot\Smoke.cs"
    if ($LASTEXITCODE) { throw 'Smoke compilation failed' }
    & $smoke
    if ($LASTEXITCODE) { throw 'Smoke test failed' }
}
$exe = Join-Path $root '자체 표현 사전.exe'
& $csc /target:winexe "/out:$exe" @common
if ($LASTEXITCODE) { throw 'Windows build failed' }
Get-Item -LiteralPath $exe | Select-Object Name,Length
