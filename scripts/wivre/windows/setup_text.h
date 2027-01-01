// The installer and uninstaller use the same native controls. The matching
// NSIS language supplies standard buttons and shell integration.
#pragma once
static int setupLanguage;

static void selectSetupLanguage(ULONG_PTR id) {
    switch (id) {
    case 2052: setupLanguage=1; break; // SimpChinese
    case 1042: setupLanguage=2; break; // Korean
    case 1041: setupLanguage=3; break; // Japanese
    case 1034: setupLanguage=4; break; // Spanish
    case 1049: setupLanguage=5; break; // Russian
    case 1036: setupLanguage=6; break; // French
    default: setupLanguage=0; break;
    }
}

enum SetupText {
    SETUP_MINIMIZE,
    SETUP_CLOSE,
    SETUP_HIDE_LOG,
    SETUP_SHOW_LOG,
    SETUP_REMOVING,
    SETUP_INSTALLING,
    SETUP_REMOVE_TITLE,
    SETUP_REMOVE_NOTE,
    SETUP_RUNNING,
    SETUP_FORCE_NOTICE,
    SETUP_MANUAL_QUIT,
    SETUP_CANCEL,
    SETUP_CONTINUE,
    SETUP_OK,
    SETUP_ASK_QUIT,
    SETUP_TRY_AGAIN,
    SETUP_CHOOSE_FOLDER,
    SETUP_PATH_TOO_LONG,
    SETUP_FOLDER_ERROR
};

static const WCHAR *tr(enum SetupText key) {
    static const WCHAR *const text[][7] = {
        [SETUP_MINIMIZE] = {
            L"Minimize",
            L"最小化",
            L"최소화",
            L"最小化",
            L"Minimizar",
            L"Свернуть",
            L"Réduire"
        },
        [SETUP_CLOSE] = {
            L"Close",
            L"关闭",
            L"닫기",
            L"閉じる",
            L"Cerrar",
            L"Закрыть",
            L"Fermer"
        },
        [SETUP_HIDE_LOG] = {
            L"Hide &details",
            L"收起详情",
            L"세부 정보 숨기기(&D)",
            L"詳細を隠す(&D)",
            L"Ocultar &detalles",
            L"Скрыть &сведения",
            L"Masquer les &détails"
        },
        [SETUP_SHOW_LOG] = {
            L"Show &details",
            L"显示详情",
            L"세부 정보 표시(&D)",
            L"詳細を表示(&D)",
            L"Mostrar &detalles",
            L"Показать &сведения",
            L"Voir les &détails"
        },
        [SETUP_REMOVING] = {
            L"Uninstalling Wivre",
            L"正在卸载 Wivre",
            L"Wivre 제거 중",
            L"Wivre をアンインストール中",
            L"Desinstalando Wivre",
            L"Удаление Wivre",
            L"Désinstallation de Wivre"
        },
        [SETUP_INSTALLING] = {
            L"Installing Wivre",
            L"正在安装 Wivre",
            L"Wivre 설치 중",
            L"Wivre をインストール中",
            L"Instalando Wivre",
            L"Установка Wivre",
            L"Installation de Wivre"
        },
        [SETUP_REMOVE_TITLE] = {
            L"Uninstall Wivre Desktop?",
            L"卸载 Wivre Desktop？",
            L"Wivre Desktop을 제거할까요?",
            L"Wivre Desktop をアンインストールしますか？",
            L"¿Desinstalar Wivre Desktop?",
            L"Удалить Wivre Desktop?",
            L"Désinstaller Wivre Desktop ?"
        },
        [SETUP_REMOVE_NOTE] = {
            L"Remove Wivre. Keep data and your other files.",
            L"仅移除 Wivre，保留 data 目录和其他文件。",
            L"Wivre만 제거하고 data 폴더와 다른 파일은 유지합니다.",
            L"Wivre のみを削除し、data と他のファイルは残します。",
            L"Se conserva la carpeta data y los demás archivos.",
            L"Папка data и остальные файлы сохранятся.",
            L"Le dossier data et vos autres fichiers seront conservés."
        },
        [SETUP_RUNNING] = {
            L"Wivre is still running",
            L"Wivre 仍在运行",
            L"Wivre가 실행 중입니다",
            L"Wivre は実行中です",
            L"Wivre sigue en ejecución",
            L"Wivre всё ещё работает",
            L"Wivre est toujours en cours d’exécution"
        },
        [SETUP_FORCE_NOTICE] = {
            L"Save your work first. If Wivre hasn't quit after 10 seconds, setup will force it to close.",
            L"请先保存工作。若 Wivre 在 10 秒内未退出，安装程序将强制关闭它。",
            L"먼저 작업을 저장하세요. Wivre가 10초 안에 종료되지 않으면 설치 프로그램이 강제로 종료합니다.",
            L"先に作業を保存してください。10 秒以内に Wivre が終了しない場合、セットアップが強制終了します。",
            L"Guarda tu trabajo. Si Wivre no se cierra en 10 segundos, el instalador forzará el cierre.",
            L"Сохраните изменения. Если Wivre не закроется за 10 секунд, установщик принудительно завершит его работу.",
            L"Enregistrez votre travail. Si Wivre ne se ferme pas dans les 10 secondes, le programme d’installation forcera sa fermeture."
        },
        [SETUP_MANUAL_QUIT] = {
            L"Close Wivre manually and try again.",
            L"请手动退出 Wivre 后重试。",
            L"Wivre를 직접 종료한 후 다시 시도하세요.",
            L"Wivre を手動で終了してから再試行してください。",
            L"Cierra Wivre manualmente y vuelve a intentarlo.",
            L"Закройте Wivre вручную и повторите попытку.",
            L"Fermez Wivre manuellement, puis réessayez."
        },
        [SETUP_CANCEL] = {
            L"Cancel",
            L"取消",
            L"취소",
            L"キャンセル",
            L"Cancelar",
            L"Отмена",
            L"Annuler"
        },
        [SETUP_CONTINUE] = {
            L"Close and continue",
            L"关闭并继续",
            L"종료 후 계속",
            L"終了して続行",
            L"Cerrar y continuar",
            L"Закрыть и далее",
            L"Fermer et continuer"
        },
        [SETUP_OK] = {
            L"OK",
            L"知道了",
            L"확인",
            L"OK",
            L"Aceptar",
            L"ОК",
            L"OK"
        },
        [SETUP_ASK_QUIT] = {
            L"Close Wivre and continue?",
            L"关闭 Wivre 并继续？",
            L"Wivre를 종료하고 계속할까요?",
            L"Wivre を終了して続行しますか？",
            L"¿Cerrar Wivre y continuar?",
            L"Закрыть Wivre и продолжить?",
            L"Fermer Wivre et continuer ?"
        },
        [SETUP_TRY_AGAIN] = {
            L"Quit Wivre and try again.",
            L"请退出 Wivre 后重试。",
            L"Wivre를 종료한 후 다시 시도하세요.",
            L"Wivre を終了してから再試行してください。",
            L"Cierra Wivre y vuelve a intentarlo.",
            L"Выйдите из Wivre и повторите попытку.",
            L"Quittez Wivre, puis réessayez."
        },
        [SETUP_CHOOSE_FOLDER] = {
            L"Choose the installation folder",
            L"选择安装目录",
            L"설치 폴더 선택",
            L"インストール先の選択",
            L"Elige la carpeta de instalación",
            L"Выберите папку установки",
            L"Choisir le dossier d’installation"
        },
        [SETUP_PATH_TOO_LONG] = {
            L"Choose a shorter installation path.",
            L"请选择更短的安装路径。",
            L"더 짧은 설치 경로를 선택하세요.",
            L"より短いインストール先のパスを選択してください。",
            L"Elige una ruta de instalación más corta.",
            L"Выберите более короткий путь установки.",
            L"Choisissez un chemin d’installation plus court."
        },
        [SETUP_FOLDER_ERROR] = {
            L"Could not open this folder. Enter a path in the installer.",
            L"无法打开此文件夹。请在安装程序中输入路径。",
            L"이 폴더를 열 수 없습니다. 설치 프로그램에 경로를 입력하세요.",
            L"このフォルダーを開けません。インストーラーでパスを入力してください。",
            L"No se pudo abrir esta carpeta. Escribe una ruta en el instalador.",
            L"Не удалось открыть папку. Введите путь в установщике.",
            L"Impossible d’ouvrir le dossier. Saisissez un chemin dans le programme d’installation."
        },
    };
    return text[key][setupLanguage];
}
