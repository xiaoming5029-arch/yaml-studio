$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This smoke test requires a disposable GitHub-hosted runner.'
}
$folder = Join-Path $env:RUNNER_TEMP 'YAML Studio 安装测试'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\YamlStudio'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'YAML Studio.lnk'
$command = 'HKCU:\Software\Classes\YamlStudio.Document\shell\open\command'
$exe = Join-Path $folder 'YamlStudio.exe'

# NSIS requires the unquoted destination to be the final argument.
$install = Start-Process -FilePath 'dist\YamlStudio-Setup.exe' -ArgumentList "/S /D=$folder" -PassThru -Wait
if ($install.ExitCode) { throw "Installer returned $($install.ExitCode)" }
$record = Get-ItemProperty -LiteralPath $entry
if ($record.DisplayName -ne 'YAML Studio' -or $record.DisplayVersion -ne $version -or
    $record.InstallLocation -ne $folder) { throw 'Incorrect installed-app entry' }
if (!(Test-Path -LiteralPath $shortcut)) { throw 'Start menu shortcut missing' }
if ((Get-Item -LiteralPath $command).GetValue('') -ne ('"{0}" "%1"' -f $exe)) {
    throw 'Incorrect YAML open command'
}
if ((Get-FileHash -LiteralPath $exe).Hash -ne (Get-FileHash dist/YamlStudio.exe).Hash) {
    throw 'Installed and portable binaries differ'
}
$note = Join-Path $folder 'keep.yaml'
Set-Content -LiteralPath $note -Value 'keep: true'
$uninstaller = $record.UninstallString.Trim('"')
$remove = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode) { throw "Uninstaller returned $($remove.ExitCode)" }
foreach ($path in @($entry, $shortcut, $command, $exe, $uninstaller)) {
    if (Test-Path -LiteralPath $path) { throw "Uninstall left behind $path" }
}
if ((Get-Content -LiteralPath $note) -ne 'keep: true') { throw 'User file was modified' }
Write-Output "PASS: Setup $version, app registration, Start menu shortcut and uninstall"
