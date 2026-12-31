$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This smoke test requires a disposable GitHub-hosted runner.'
}
$folder = Join-Path $env:RUNNER_TEMP 'foolish 安装测试'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\YamlStudio'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'foolish.lnk'
$command = 'HKCU:\Software\Classes\YamlStudio.Document\shell\open\command'
$exe = Join-Path $folder 'foolish.exe'

# NSIS requires the unquoted destination to be the final argument.
$install = Start-Process -FilePath 'dist\foolish-Setup.exe' -ArgumentList "/S /D=$folder" -PassThru -Wait
if ($install.ExitCode) { throw "Installer returned $($install.ExitCode)" }
$record = Get-ItemProperty -LiteralPath $entry
if ($record.DisplayName -ne 'foolish' -or $record.DisplayVersion -ne $version -or
    $record.InstallLocation -ne $folder) { throw 'Incorrect installed-app entry' }
$types = Get-ItemProperty 'HKCU:\Software\YamlStudio\Capabilities\FileAssociations'
foreach ($ext in '.yaml','.yml','.json','.txt') {
    if ($types.$ext -ne 'YamlStudio.Document') { throw "Missing registration for $ext" }
}
if (!(Test-Path -LiteralPath $shortcut)) { throw 'Start menu shortcut missing' }
if ((Get-Item -LiteralPath $command).GetValue('') -ne ('"{0}" "%1"' -f $exe)) {
    throw 'Incorrect YAML open command'
}
if ((Get-FileHash -LiteralPath $exe).Hash -ne (Get-FileHash dist/foolish.exe).Hash) {
    throw 'Installed and portable binaries differ'
}
$note = Join-Path $folder 'keep.yaml'
Set-Content -LiteralPath $note -Value 'keep: true'
$second = Join-Path $folder 'next.txt'
Set-Content -LiteralPath $second -Value 'plain text'
function Wait-ForDocument([System.Diagnostics.Process]$process, [string]$name) {
    for ($i = 0; $i -lt 120; $i++) {
        Start-Sleep -Milliseconds 200
        $process.Refresh()
        if ($process.HasExited) { throw "Unexpected exit opening $name" }
        if ($process.MainWindowTitle.StartsWith($name)) { return }
    }
    throw "Expected $name in editor title, got $($process.MainWindowTitle)"
}
$editor = [System.Diagnostics.Process]::Start($exe, ('"{0}"' -f $note))
Wait-ForDocument $editor 'keep.yaml'
$next = [System.Diagnostics.Process]::Start($exe, ('"{0}"' -f $second))
if (!$next.WaitForExit(15000) -or $next.ExitCode -ne 0) { throw 'File forwarding failed' }
Wait-ForDocument $editor 'next.txt'
if (!$editor.CloseMainWindow() -or !$editor.WaitForExit(15000)) { throw 'Editor did not close' }
Write-Output 'PASS: installed EXE started and opened the second file in the existing window'
$uninstaller = $record.UninstallString.Trim('"')
$remove = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode) { throw "Uninstaller returned $($remove.ExitCode)" }
foreach ($path in @($entry, $shortcut, $command, $exe, $uninstaller)) {
    if (Test-Path -LiteralPath $path) { throw "Uninstall left behind $path" }
}
if ((Get-Content -LiteralPath $note) -ne 'keep: true') { throw 'User file was modified' }
Write-Output "PASS: Setup $version, app registration, Start menu shortcut and uninstall"
