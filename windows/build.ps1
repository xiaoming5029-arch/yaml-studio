param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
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
$options = @('/nologo','/platform:x64','/optimize+','/codepage:65001','/win32icon:.build/studio.ico',
    '/reference:System.Web.Extensions.dll','/resource:YAML Studio.html,editor.html',
    "/resource:$sdk\runtimes\win-x64\native\WebView2Loader.dll,WebView2Loader.dll",
    "/resource:$sdk\LICENSE.txt,WebView2.LICENSE.txt", "/resource:$sdk\NOTICE.txt,WebView2.NOTICE.txt",
    'windows\Program.cs','windows\Studio.cs')
foreach ($assembly in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
    $options += "/reference:$sdk\lib\net462\$assembly"
    $options += "/resource:$sdk\lib\net462\$assembly,$assembly"
}
& $compiler /target:winexe /out:dist\YamlStudio.exe @options
if ($LASTEXITCODE) { throw 'Desktop compilation failed' }
Get-Item dist/YamlStudio.exe | Select-Object FullName,Length

if ($Test) {
    & $compiler /target:exe /out:.build\DesktopTest.exe /main:DesktopTest @options windows\DesktopTest.cs
    if ($LASTEXITCODE) { throw 'Test compilation failed' }
    & .\.build\DesktopTest.exe
    if ($LASTEXITCODE) { throw 'Desktop test failed' }
}
