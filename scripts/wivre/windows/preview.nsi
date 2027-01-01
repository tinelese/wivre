; No-op install worker. Browser tests explicitly create a scratch folder.
Unicode true
!define WIVRE_FIXTURE
ManifestDPIAware true
Name "Wivre"
OutFile "TestSetup.exe"
InstallDir "$LOCALAPPDATA\Programs\Wivre"
RequestExecutionLevel user
BrandingText " "
!define MUI_FINISHPAGE_RUN "$INSTDIR\TestSetup.exe"
!define MUI_FINISHPAGE_RUN_FUNCTION PreviewUnexpectedLaunch
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(MYGO_DESKTOP_SHORTCUT)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION PreviewNoop
!include "MUI2.nsh"
; A title-close must finish normally without requesting a launch.
Function PreviewUnexpectedLaunch
  SetErrorLevel 91
FunctionEnd
Function PreviewNoop
FunctionEnd
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "Korean"
!insertmacro MUI_LANGUAGE "Japanese"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "French"
LangString MYGO_DESKTOP_SHORTCUT 1033 "Create a desktop shortcut"
LangString MYGO_DESKTOP_SHORTCUT 2052 "创建桌面快捷方式"
LangString MYGO_DESKTOP_SHORTCUT 1042 "바탕 화면에 바로 가기 만들기"
LangString MYGO_DESKTOP_SHORTCUT 1041 "デスクトップにショートカットを作成"
LangString MYGO_DESKTOP_SHORTCUT 1034 "Crear un acceso directo en el escritorio"
LangString MYGO_DESKTOP_SHORTCUT 1049 "Создать ярлык на рабочем столе"
LangString MYGO_DESKTOP_SHORTCUT 1036 "Créer un raccourci sur le bureau"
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
  ; Keep the worker on one command while the fixture measures a held
  ; position. An NSIS polling loop itself changes the native progress.
  Sleep 30000
SectionEnd
Section "Uninstall"
  ; The preview owns no installed files. Never touch the chosen directory.
  Nop
SectionEnd
