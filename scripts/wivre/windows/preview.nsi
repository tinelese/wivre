; Rendering fixture. Never write to the selected directory.
Unicode true
ManifestDPIAware true
Name "Wivre"
OutFile "TestSetup.exe"
InstallDir "$LOCALAPPDATA\Programs\Wivre"
RequestExecutionLevel user
BrandingText " "
!define MUI_FINISHPAGE_RUN "$INSTDIR\TestSetup.exe"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "创建桌面快捷方式"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION PreviewNoop
!include "MUI2.nsh"
Function PreviewNoop
FunctionEnd
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"
Function .onInit
  StrCpy $LANGUAGE 2052
FunctionEnd
Section
  Sleep 4000
SectionEnd
Section "Uninstall"
  Nop
SectionEnd
