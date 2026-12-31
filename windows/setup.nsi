Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true

!include "MUI2.nsh"
!include "x64.nsh"

!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\YamlStudio"
!define EXE "foolish.exe"
!define UNINSTALL "Uninstall-YamlStudio.exe"
!define URL "https://github.com/xiaoming5029-arch/yaml-studio"

Name "foolish"
OutFile "..\dist\foolish-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\foolish"
InstallDirRegKey HKCU "${ARP}" "InstallLocation"
BrandingText "foolish ${VERSION}  ·  Windows x64"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "foolish"
VIAddVersionKey "FileDescription" "foolish Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright (c) xiaoming5029-arch"

!define MUI_ICON "..\.build\studio.ico"
!define MUI_UNICON "..\.build\studio.ico"
!define MUI_WELCOMEPAGE_TITLE "安装 foolish ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "为当前用户安装 foolish。$\r$\n$\r$\n安装前请保存修改并关闭已打开的 foolish 窗口。应用需要 Microsoft Edge WebView2 运行时。$\r$\n$\r$\n安装后可在 Windows 默认应用设置中选择是否用它打开 .yaml、.yml、.json 和 .txt 文件。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "启动 foolish"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "foolish 需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Section "foolish 主程序" Main
  SectionIn RO
  SetOutPath "$INSTDIR"
  File "..\dist\${EXE}"
  ReadRegStr $1 HKCU "${ARP}" "InstallLocation"
  ${If} $1 == "$INSTDIR"
    Delete "$SMPROGRAMS\YAML Studio.lnk"
    ReadRegDWORD $0 HKCU "${ARP}" "DesktopShortcut"
    ${If} $0 == 1
      Delete "$DESKTOP\YAML Studio.lnk"
      CreateShortCut "$DESKTOP\foolish.lnk" "$INSTDIR\${EXE}"
    ${EndIf}
    Delete "$INSTDIR\YamlStudio.exe"
  ${EndIf}
  WriteUninstaller "$INSTDIR\${UNINSTALL}"
  WriteRegStr HKCU "${ARP}" "DisplayName" "foolish"
  WriteRegStr HKCU "${ARP}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${ARP}" "Publisher" "xiaoming5029-arch"
  WriteRegStr HKCU "${ARP}" "URLInfoAbout" "${URL}"
  WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ARP}" "DisplayIcon" '"$INSTDIR\${EXE}",0'
  WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\${UNINSTALL}"'
  WriteRegStr HKCU "${ARP}" "QuietUninstallString" '"$INSTDIR\${UNINSTALL}" /S'
  WriteRegDWORD HKCU "${ARP}" "NoModify" 1
  WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
  CreateShortCut "$SMPROGRAMS\foolish.lnk" "$INSTDIR\${EXE}"
  ExecWait '"$INSTDIR\${EXE}" --register' $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION "未能注册文件关联。可稍后在文件菜单中重新设置。" /SD IDOK
  ${EndIf}
SectionEnd

Section /o "创建桌面快捷方式" Desktop
  CreateShortCut "$DESKTOP\foolish.lnk" "$INSTDIR\${EXE}"
  WriteRegDWORD HKCU "${ARP}" "DesktopShortcut" 1
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Main} "安装编辑器、开始菜单快捷方式和卸载程序。保留当前默认打开方式。"
  !insertmacro MUI_DESCRIPTION_TEXT ${Desktop} "在当前用户的桌面创建 foolish 快捷方式。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  SetRegView 64
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    ExecWait '"$INSTDIR\${EXE}" --unregister'
    Delete "$INSTDIR\${EXE}"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    MessageBox MB_ICONSTOP "无法移除程序，请关闭 foolish 后重试。" /SD IDOK
    Abort
  ${EndIf}
  Delete "$SMPROGRAMS\foolish.lnk"
  ReadRegDWORD $0 HKCU "${ARP}" "DesktopShortcut"
  ${If} $0 == 1
    Delete "$DESKTOP\foolish.lnk"
  ${EndIf}
  DeleteRegKey HKCU "${ARP}"
  Delete "$INSTDIR\${UNINSTALL}"
  RMDir "$INSTDIR"
SectionEnd
