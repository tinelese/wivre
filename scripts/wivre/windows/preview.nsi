; Rendering fixture. Never write to the selected directory.
Unicode true
!define WIVRE_FIXTURE
ManifestDPIAware true
Name "Wivre"
OutFile "TestSetup.exe"
InstallDir "$LOCALAPPDATA\Programs\Wivre"
RequestExecutionLevel user
BrandingText " "
!define MUI_FINISHPAGE_RUN "$INSTDIR\TestSetup.exe"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(MYGO_DESKTOP_SHORTCUT)"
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
LangString MYGO_DESKTOP_SHORTCUT 1033 "Create a desktop shortcut"
LangString MYGO_DESKTOP_SHORTCUT 2052 "创建桌面快捷方式"
Section
  ; Exercise both replies in the real NSIS worker context. Nothing is stopped.
  StrCpy $2 2
  WivreUI::Running /NOUNLOAD
  StrCmp $2 0 +2
    Abort
  StrCpy $2 2
  WivreUI::Running /NOUNLOAD
  StrCmp $2 1 +2
    Abort
  ; Only emit the no-op fixture uninstaller in the runner's scratch area.
  ReadEnvStr $0 RUNNER_TEMP
  WriteUninstaller "$0\TestRemove.exe"
  ; Wait only inside the preview. The PowerShell test releases this
  ; section after observing the native bar and expanding the details.
  StrCpy $1 0
  capture:
    IfFileExists "$0\WivrePreviewComplete" captured
    Sleep 100
    IntOp $1 $1 + 1
    IntCmp $1 900 captured capture captured
  captured:
SectionEnd
Section "Uninstall"
  Nop
SectionEnd
