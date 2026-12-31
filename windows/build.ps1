param([switch]$Test, [switch]$Installer)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$appVersion = (Get-Content -Raw package.json | ConvertFrom-Json).version
if ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$appVersion") {
    throw "Expected release tag v$appVersion"
}
$version = '1.0.3537.50'
$expected = '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'
$sdk = '.build\webview2'
$zip = '.build/webview2.zip'
New-Item -ItemType Directory -Force -Path .build,dist | Out-Null
if (!(Test-Path $zip)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip
}
if ((Get-FileHash -LiteralPath $zip).Hash -ne $expected) { throw 'Unexpected WebView2 package hash' }
if (!(Test-Path "$sdk/$version.ready")) {
    Expand-Archive -LiteralPath $zip -DestinationPath $sdk -Force
    New-Item "$sdk/$version.ready" -ItemType File | Out-Null
}
node build.mjs
if ($LASTEXITCODE) { throw 'Web build failed' }
node windows/icon.mjs
if ($LASTEXITCODE) { throw 'Icon generation failed' }

$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
"[assembly: System.Reflection.AssemblyVersion(`"$appVersion.0`")]" | Set-Content .build/version.cs -Encoding ascii
$options = @('/nologo','/platform:x64','/optimize+','/codepage:65001','/win32icon:.build/studio.ico',
    '/reference:System.Web.Extensions.dll',"/reference:$(Split-Path $compiler)\Microsoft.VisualBasic.dll",'/resource:foolish.html,editor.html',
    "/resource:$sdk\runtimes\win-x64\native\WebView2Loader.dll,WebView2Loader.dll",
    "/resource:$sdk\LICENSE.txt,WebView2.LICENSE.txt", "/resource:$sdk\NOTICE.txt,WebView2.NOTICE.txt",
    '.build\version.cs','windows\Program.cs','windows\Studio.cs')
foreach ($assembly in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
    $options += "/reference:$sdk\lib\net462\$assembly"
    $options += "/resource:$sdk\lib\net462\$assembly,$assembly"
}
& $compiler /target:winexe /out:dist\foolish.exe @options
if ($LASTEXITCODE) { throw 'Desktop compilation failed' }
Get-Item dist/foolish.exe | Select-Object FullName,Length

if ($Test) {
    & $compiler /target:exe /out:.build\DesktopTest.exe /main:DesktopTest @options windows\DesktopTest.cs
    if ($LASTEXITCODE) { throw 'Test compilation failed' }
    & .\.build\DesktopTest.exe
    if ($LASTEXITCODE) { throw 'Desktop test failed' }
}

if ($Installer) {
    $makensis = Join-Path ${env:ProgramFiles(x86)} 'NSIS\makensis.exe'
    & $makensis /INPUTCHARSET UTF8 "/DVERSION=$appVersion" windows\setup.nsi
    if ($LASTEXITCODE) { throw 'Installer compilation failed' }
}
