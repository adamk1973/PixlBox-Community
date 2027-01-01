Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\PixlBoxCommunity"
!define MUI_ICON "PixlBox.ico"
!define MUI_UNICON "PixlBox.ico"
Name "PixlBox Community ${VERSION}"
VIProductVersion "${NUMERIC_VERSION}"
VIAddVersionKey /LANG=1033 "ProductName" "PixlBox Community"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "FileDescription" "PixlBox Community Setup"
VIAddVersionKey /LANG=1033 "CompanyName" "K2 AI Solutions, LLC"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright K2 AI Solutions, LLC"
!ifdef EXTRACT_UNINSTALLER
  OutFile "bootstrap.exe"
  !uninstfinalize 'copy /Y "%1" "Uninstall.exe"' = 0
!else
  OutFile "PixlBox-Community-${VERSION}-Setup-x64.exe"
!endif
InstallDir "$LOCALAPPDATA\Programs\PixlBox Community"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
!define MUI_WELCOMEPAGE_TITLE "Install PixlBox Community"
!define MUI_WELCOMEPAGE_TEXT "Keep both sides of your family photographs together on this PC.$\r$\n$\r$\nThis alpha includes Node.js. It runs in your browser on this computer without a login. Keep separate backups of your original photographs.$\r$\n$\r$\nRemoving PixlBox leaves your archive in place."
!define MUI_FINISHPAGE_RUN "$INSTDIR\PixlBox.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open PixlBox Community"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "payload\LICENSE"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "PixlBox requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

!macro StopPixlBox
  IfFileExists "$INSTDIR\PixlBox.exe" 0 done
  ClearErrors
  ExecWait '"$INSTDIR\PixlBox.exe" --quit' $0
  ${If} ${Errors}
  ${OrIf} $0 != 0
    MessageBox MB_ICONSTOP "PixlBox is still open, or finishing work on your archive. Quit it from the system tray, wait until its icon is gone, then try again." /SD IDOK
    Abort
  ${EndIf}
  Sleep 500
  done:
!macroend

Section "PixlBox"
  SetShellVarContext current
  !insertmacro StopPixlBox
  ; Built file names change with every version. Clear the earlier ones, which
  ; this version's uninstaller would not know about.
  ${If} ${FileExists} "$INSTDIR\PixlBox.exe"
    RMDir /r "$INSTDIR\dist"
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  !ifdef EXTRACT_UNINSTALLER
    WriteUninstaller "$INSTDIR\Uninstall.exe"
  !else
    File "Uninstall.exe"
  !endif
  CreateShortcut "$SMPROGRAMS\PixlBox Community.lnk" "$INSTDIR\PixlBox.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "PixlBox Community"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "K2 AI Solutions, LLC"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\PixlBox.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

!ifdef EXTRACT_UNINSTALLER
Section "Uninstall"
  SetShellVarContext current
  !insertmacro StopPixlBox
  Delete "$SMPROGRAMS\PixlBox Community.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
  !include "remove-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
!endif
