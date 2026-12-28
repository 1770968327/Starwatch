Unicode true
RequestExecutionLevel user
ManifestDPIAware true
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "Win\COM.nsh"
Name "速览"
OutFile "${OUT}\Core.exe"
Icon "${ICON}"
UninstallIcon "${ICON}"
SetCompressor zlib
CRCCheck force
SilentInstall silent
AutoCloseWindow true
UninstPage instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\SimpChinese.nlf"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "速览"
VIAddVersionKey "FileDescription" "速览安装服务"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Starwatch"
!define APP "Starwatch.exe"
!define UN "Uninstall.exe"
!ifdef QAID
  !define KEY "Software\Starwatch-Installer-QA-${QAID}"
  !define DESK "$INSTDIR\桌面.lnk"
  !define MENU "$INSTDIR\菜单.lnk"
  !define OLD_DESK "$INSTDIR\旧桌面.lnk"
  !define OLD_MENU "$INSTDIR\旧菜单.lnk"
!else
  !define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Starwatch"
  !define DESK "$DESKTOP\速览.lnk"
  !define MENU "$SMPROGRAMS\速览.lnk"
  !define OLD_DESK "$DESKTOP\巡星 Starwatch.lnk"
  !define OLD_MENU "$SMPROGRAMS\巡星 Starwatch.lnk"
!endif

; Preserve any existing link that belongs to a different program or portable copy.
!macro LinkTarget Link
  StrCpy $3 ""
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    StrCpy $1 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("${Link}",0).r2'
      ${If} $2 = 0
        ${IShellLink::GetPath} $0 '(.r3,${NSIS_MAX_STRLEN},0,4)'
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
!macroend
!macro RemoveLink Link
  ${If} ${FileExists} "${Link}"
    !insertmacro LinkTarget "${Link}"
    ${If} $3 == "$INSTDIR\${APP}"
      Delete "${Link}"
    ${EndIf}
  ${EndIf}
!macroend
!macro SetLink Link OldLink Flag
  ClearErrors
  ${GetOptions} $R9 "${Flag}" $R8
  ${If} ${Errors}
    ${IfNot} ${FileExists} "${Link}"
      CreateShortcut "${Link}" "$INSTDIR\${APP}" "" "$INSTDIR\${APP}" 0
    ${EndIf}
    ${If} ${FileExists} "${OldLink}"
      !insertmacro LinkTarget "${Link}"
      ${If} $3 == "$INSTDIR\${APP}"
        !insertmacro RemoveLink "${OldLink}"
      ${EndIf}
    ${EndIf}
  ${Else}
    !insertmacro RemoveLink "${Link}"
    ${IfNot} ${FileExists} "${Link}"
      !insertmacro RemoveLink "${OldLink}"
    ${EndIf}
  ${EndIf}
!macroend

Section "Starwatch"
  SetRegView 64
  SetShellVarContext current
  SetErrorLevel 10
  ReadRegStr $R0 HKCU "${KEY}" "InstallLocation"
  StrCmp $R0 "" fresh
  StrCmp $R0 "$INSTDIR" prepare
  Abort
fresh:
  IfFileExists "$INSTDIR\${APP}" blocked
  IfFileExists "$INSTDIR\${UN}" blocked
prepare:
  IfFileExists "$INSTDIR\.sw-app.new" blocked
  IfFileExists "$INSTDIR\.sw-un.new" blocked
  IfFileExists "$INSTDIR\.sw-app.old" blocked
  IfFileExists "$INSTDIR\.sw-un.old" blocked
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors blocked
  SetOverwrite off
  File /oname=.sw-app.new "${SOURCE}"
  IfErrors fail
  WriteUninstaller "$INSTDIR\.sw-un.new"
  IfErrors fail
  IfFileExists "$INSTDIR\${APP}" 0 +3
  Rename "$INSTDIR\${APP}" "$INSTDIR\.sw-app.old"
  IfErrors fail
  IfFileExists "$INSTDIR\${UN}" 0 +3
  Rename "$INSTDIR\${UN}" "$INSTDIR\.sw-un.old"
  IfErrors fail
  Rename "$INSTDIR\.sw-app.new" "$INSTDIR\${APP}"
  IfErrors fail
  Rename "$INSTDIR\.sw-un.new" "$INSTDIR\${UN}"
  IfErrors undoApp
  ClearErrors
  WriteRegStr HKCU "${KEY}" "DisplayName" "速览"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${APP}"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\${UN}"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\${UN}" /S'
  WriteRegStr HKCU "${KEY}" "Publisher" "Starwatch"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${KIB}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  IfErrors undoBoth
  ${GetParameters} $R9
  !insertmacro SetLink "${DESK}" "${OLD_DESK}" "/NODESKTOP"
  !insertmacro SetLink "${MENU}" "${OLD_MENU}" "/NOMENU"
  Delete "$INSTDIR\.sw-app.old"
  Delete "$INSTDIR\.sw-un.old"
  SetErrorLevel 0
  Quit
undoBoth:
  StrCmp $R0 "" 0 +2
  DeleteRegKey HKCU "${KEY}"
  Delete "$INSTDIR\${UN}"
undoApp:
  Delete "$INSTDIR\${APP}"
fail:
  IfFileExists "$INSTDIR\.sw-app.old" 0 +2
  Rename "$INSTDIR\.sw-app.old" "$INSTDIR\${APP}"
  IfFileExists "$INSTDIR\.sw-un.old" 0 +2
  Rename "$INSTDIR\.sw-un.old" "$INSTDIR\${UN}"
  Delete "$INSTDIR\.sw-app.new"
  Delete "$INSTDIR\.sw-un.new"
blocked:
  SetErrorLevel 10
  Abort
SectionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext current
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" +3
  SetErrorLevel 11
  Abort
  IfSilent accepted
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "卸载速览？$\r$\n$\r$\n将移除应用和快捷方式。订阅、收藏、阅读历史和设置会保留在本机。" IDYES accepted
  Abort
accepted:
FunctionEnd

Section "Uninstall"
  IfFileExists "$INSTDIR\${APP}" 0 links
  ClearErrors
  Delete "$INSTDIR\${APP}"
  IfErrors locked
links:
  !insertmacro RemoveLink "${DESK}"
  !insertmacro RemoveLink "${MENU}"
  !insertmacro RemoveLink "${OLD_DESK}"
  !insertmacro RemoveLink "${OLD_MENU}"
  !ifndef QAID
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "TideAiNews"
    StrCmp $0 '"$INSTDIR\${APP}" --tray' 0 +2
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "TideAiNews"
    ReadRegStr $0 HKCU "Software\Classes\AppUserModelId\cn.tidenews.reader" "IconUri"
    StrCmp $0 "$INSTDIR\${APP}" 0 +2
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\cn.tidenews.reader"
  !endif
  DeleteRegKey HKCU "${KEY}"
  Delete "$INSTDIR\${UN}"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
  SetErrorLevel 0
  Quit
locked:
  MessageBox MB_ICONEXCLAMATION "请按 Ctrl + Q 完全退出速览后再卸载。" /SD IDOK
  SetErrorLevel 12
  Abort
SectionEnd
