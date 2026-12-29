; Rendering fixture. Never write to the selected directory.
Unicode true
ManifestDPIAware true
Name "Wivre"
OutFile "TestSetup.exe"
InstallDir "$LOCALAPPDATA\Programs\Wivre"
RequestExecutionLevel user
BrandingText " "
!include "MUI2.nsh"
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
  Sleep 900
SectionEnd
Section "Uninstall"
  Nop
SectionEnd
