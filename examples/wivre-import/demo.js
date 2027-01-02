(function () {
  'use strict';

  const filename = 'wivre-channels.json';
  const el = id => document.getElementById(id);
  const labels = [...document.querySelectorAll('[data-label]')];
  const en = {
    language: 'Language',
    ...Object.fromEntries(labels.map(node => [node.dataset.label, node.textContent])),
    hide: 'Hide', targeted: 'Encrypted for this recipient', portable: 'Separate code required',
    native: 'Wivre app on this device', pending: 'Preparing locally…', draft: 'No active import',
    changed: 'Prepare a new import to use your current settings.',
    ready: 'Ready. Check the gateway in the preview before confirming.',
    webLimit: 'The Web link is too long. Use the app link or download the JSON file.',
    fileOnly: 'The links exceed 24 KiB. Download the JSON file and select it in the receiving console.',
    codeCopied: 'Code copied. Send it through a separate trusted channel.',
    linkCopied: 'Encrypted app link copied.',
    selectCode: 'Clipboard unavailable. Copy the selected code and keep it separate.',
    selectLink: 'Clipboard unavailable. Copy the selected app link.',
    workspace: 'Check the console root. Use HTTPS or loopback HTTP without an API path, credentials, query or fragment.',
    publicKey: 'Invalid public key. Copy the recipient public key again from the receiving gateway.',
    crypto: 'Web Crypto is unavailable. Try a current browser on HTTPS or localhost.',
    failed: 'Could not prepare this sample. Check your settings and try again.',
  };
  const zh = {
    language: '语言',
    demo: '开发者示范', title: '将渠道导入 Wivre',
    intro: '用已停用的示例渠道体验导入流程。工作区所有者核对接收端并确认后，才会创建渠道。',
    source: '选择示例', dataset: '示例数据', single: '单个渠道 · 应用或网页', batch: '100 个渠道 · 改用文件',
    upstream: '供应商', model: '测试模型', access: '凭据', none: '无凭据 · 已停用',
    console: '网页控制台根地址（选填）', address: '填写 HTTPS 工作区地址或本机回环地址。请去掉 /v1。',
    recipient: '接收公钥（选填）', keyHint: '只粘贴从 Wivre 复制的接收公钥。留空时会单独生成迁移码。请勿填写 API 密钥。',
    prepare: '生成加密导入包', clear: '清除', handoff: '打开预览',
    code: '迁移码', reveal: '显示', hide: '隐藏', copy: '复制',
    private: '打开 Wivre 前，请单独保存迁移码。重新生成后，迁移码与文件都会更新。',
    app: '立即打开 Wivre', link: '复制应用链接', web: '打开网页控制台', download: '下载加密 JSON',
    manual: '选择并复制加密的应用链接',
    fallback: '如果浏览器无法唤起 Wivre，请填写网页控制台根地址后重新生成，或在导入窗口选择下载的 JSON 文件。',
    footer: '示例只在本机生成。只有打开链接才会离开本页。示范不会请求供应商。',
    targeted: '仅接收网关可解密', portable: '需单独提供迁移码', native: '本机 Wivre 应用',
    pending: '正在本机加密…', draft: '尚未生成导入包', changed: '请按当前设置重新生成导入包。',
    ready: '可以打开预览了。请先核对接收网关，再确认导入。',
    webLimit: '网页链接过长。请打开应用链接，或下载 JSON 文件。',
    fileOnly: '链接长度超过 24 KiB。请下载 JSON 文件，在接收端控制台选择该文件。',
    codeCopied: '迁移码已复制。请通过另一个可信途径传递。', linkCopied: '已复制加密的应用链接。',
    selectCode: '剪贴板不可用。请手动复制选中的迁移码，单独保管。',
    selectLink: '剪贴板不可用。请手动复制选中的应用链接。',
    workspace: '请检查控制台根地址。使用 HTTPS 或本机回环 HTTP，去掉 API 路径、凭据、查询参数和片段。',
    publicKey: '接收公钥无效。请从接收网关重新复制公钥。',
    crypto: '无法使用 Web Crypto。请用新版浏览器通过 HTTPS 或 localhost 打开。',
    failed: '无法生成示例。请检查设置后重试。',
  };

  const zhTW = {
    language: '語言', demo: '開發者範例', title: '將管道匯入 Wivre',
    intro: '使用已停用的範例管道體驗匯入流程。工作區擁有者核對接收端並確認後，才會建立管道。',
    source: '選擇範例', dataset: '範例資料', single: '單一管道 · 應用程式或網頁', batch: '100 個管道 · 改用檔案',
    upstream: '供應商', model: '測試模型', access: '憑證', none: '無憑證 · 已停用',
    console: '網頁主控台根網址（選填）', address: '填寫 HTTPS 工作區網址或本機回送位址，請去掉 /v1。',
    recipient: '接收端公開金鑰（選填）', keyHint: '只貼上從 Wivre 複製的接收端公開金鑰。留空時將另行產生移轉碼。請勿輸入 API 金鑰。',
    prepare: '產生加密匯入檔', clear: '清除', handoff: '開啟預覽',
    code: '移轉碼', reveal: '顯示', hide: '隱藏', copy: '複製',
    private: '開啟 Wivre 前，請另行保存移轉碼。重新產生後，移轉碼與檔案都會更新。',
    app: '立即開啟 Wivre', link: '複製應用程式連結', web: '開啟網頁主控台', download: '下載加密 JSON',
    manual: '選取並複製加密的應用程式連結',
    fallback: '如果瀏覽器無法開啟 Wivre，請填寫網頁主控台根網址後重新產生，或在匯入視窗選擇下載的 JSON 檔。',
    footer: '範例只在本機產生。只有開啟連結才會離開本頁。範例不會向供應商發送請求。',
    targeted: '僅接收閘道可解密', portable: '需另行提供移轉碼', native: '本機 Wivre 應用程式',
    pending: '正在本機加密…', draft: '尚未產生匯入檔', changed: '請按目前設定重新產生匯入檔。',
    ready: '可以開啟預覽了。請先核對接收閘道，再確認匯入。',
    webLimit: '網頁連結過長。請開啟應用程式連結，或下載 JSON 檔。',
    fileOnly: '連結長度超過 24 KiB。請下載 JSON 檔，在接收端主控台選擇該檔案。',
    codeCopied: '已複製移轉碼。請透過另一個可信任的途徑傳遞。', linkCopied: '已複製加密的應用程式連結。',
    selectCode: '無法使用剪貼簿。請手動複製選取的移轉碼，分開保管。',
    selectLink: '無法使用剪貼簿。請手動複製選取的應用程式連結。',
    workspace: '請檢查主控台根網址。使用 HTTPS 或本機回送 HTTP，去掉 API 路徑、憑證、查詢參數和片段。',
    publicKey: '接收端公開金鑰無效。請從接收閘道重新複製公開金鑰。',
    crypto: '無法使用 Web Crypto。請使用新版瀏覽器透過 HTTPS 或 localhost 開啟。',
    failed: '無法產生範例。請檢查設定後重試。',
  };
  const ja = {
    language: '言語', demo: '開発者向けデモ', title: 'Wivre にチャンネルをインポート',
    intro: '無効なサンプルチャンネルで手順を試せます。ワークスペースのオーナーが受信先を確認して承認するとチャンネルが作成されます。',
    source: 'サンプルを選択', dataset: 'サンプルデータ', single: '1 件 · アプリまたは Web', batch: '100 件 · ファイルで転送',
    upstream: 'プロバイダー', model: 'テストモデル', access: '認証情報', none: 'なし · 無効',
    console: 'Web コンソールのルート URL（任意）', address: 'HTTPS のワークスペースかループバックアドレスを入力します。/v1 は省きます。',
    recipient: '受信用の公開鍵（任意）', keyHint: 'Wivre でコピーした受信用の公開鍵だけを貼り付けます。空欄なら移行コードを別途生成します。API キーは入力しないでください。',
    prepare: '暗号化して準備', clear: 'クリア', handoff: 'プレビューを開く',
    code: '移行コード', reveal: '表示', hide: '非表示', copy: 'コピー',
    private: 'Wivre を開く前にコードを別途保存してください。再生成するとコードとファイルが両方変わります。',
    app: 'Wivre を開く', link: 'アプリのリンクをコピー', web: 'Web コンソールを開く', download: '暗号化 JSON をダウンロード',
    manual: '暗号化したアプリのリンクを選択してコピー',
    fallback: 'Wivre が開かない場合は Web コンソールのルート URL を指定して再生成するか、インポート画面でダウンロードした JSON を選びます。',
    footer: 'サンプルは端末上で作成されます。リンクを開いたときだけ別の画面に移ります。プロバイダーへのリクエストはありません。',
    targeted: '指定の受信先用に暗号化', portable: '別途コードが必要', native: 'この端末の Wivre アプリ',
    pending: '端末上で暗号化中…', draft: '準備前', changed: '現在の設定で再生成してください。',
    ready: '準備できました。確定する前にプレビューでゲートウェイを確認してください。',
    webLimit: 'Web リンクが長すぎます。アプリのリンクか JSON ファイルを使ってください。',
    fileOnly: 'リンクが 24 KiB を超えています。JSON ファイルをダウンロードし、受信側のコンソールで選択してください。',
    codeCopied: 'コードをコピーしました。別の信頼できる経路で渡してください。', linkCopied: '暗号化したアプリのリンクをコピーしました。',
    selectCode: 'クリップボードが使えません。選択したコードをコピーして別途保管してください。',
    selectLink: 'クリップボードが使えません。選択したアプリのリンクをコピーしてください。',
    workspace: 'ルート URL を確認してください。HTTPS またはループバック HTTP を使い、API パス、認証情報、クエリ、フラグメントを外してください。',
    publicKey: '公開鍵が無効です。受信側のゲートウェイからもう一度コピーしてください。',
    crypto: 'Web Crypto が使えません。新しいブラウザーで HTTPS または localhost から開いてください。',
    failed: 'サンプルを準備できませんでした。設定を確認して再試行してください。',
  };
  const ko = {
    language: '언어', demo: '개발자 예제', title: 'Wivre로 채널 가져오기',
    intro: '비활성 예제 채널로 가져오기 과정을 확인하세요. 작업 공간 소유자가 대상과 내용을 확인해야 채널이 생성됩니다.',
    source: '예제 선택', dataset: '예제 데이터', single: '채널 1개 · 앱 또는 웹', batch: '채널 100개 · 파일로 전송',
    upstream: '공급자', model: '테스트 모델', access: '인증 정보', none: '없음 · 비활성',
    console: '웹 콘솔 루트 주소(선택)', address: 'HTTPS 작업 공간이나 로컬 루프백 주소를 입력합니다. /v1은 빼세요.',
    recipient: '수신 공개 키(선택)', keyHint: 'Wivre에서 복사한 수신 공개 키만 붙여넣으세요. 비워 두면 이전 코드를 따로 만듭니다. API 키를 입력하지 마세요.',
    prepare: '암호화하여 준비', clear: '지우기', handoff: '미리 보기 열기',
    code: '이전 코드', reveal: '표시', hide: '숨기기', copy: '복사',
    private: 'Wivre를 열기 전에 코드를 따로 저장하세요. 다시 생성하면 코드와 파일이 모두 바뀝니다.',
    app: 'Wivre 열기', link: '앱 링크 복사', web: '웹 콘솔 열기', download: '암호화 JSON 다운로드',
    manual: '암호화된 앱 링크 선택 및 복사',
    fallback: '브라우저에서 Wivre가 열리지 않으면 웹 콘솔 루트 주소를 입력하고 다시 생성하거나 가져오기 창에서 다운로드한 JSON 파일을 선택하세요.',
    footer: '예제는 기기에서 생성됩니다. 링크를 열 때만 이 페이지를 벗어납니다. 공급자에게 요청을 보내지 않습니다.',
    targeted: '해당 수신자용으로 암호화', portable: '별도 코드 필요', native: '이 기기의 Wivre 앱',
    pending: '기기에서 암호화 중…', draft: '준비된 파일 없음', changed: '현재 설정으로 다시 생성하세요.',
    ready: '준비가 끝났습니다. 확인하기 전에 미리 보기에서 게이트웨이를 검토하세요.',
    webLimit: '웹 링크가 너무 깁니다. 앱 링크를 사용하거나 JSON 파일을 다운로드하세요.',
    fileOnly: '링크가 24 KiB를 초과합니다. JSON 파일을 다운로드한 뒤 수신 콘솔에서 선택하세요.',
    codeCopied: '코드를 복사했습니다. 별도의 신뢰할 수 있는 경로로 전달하세요.', linkCopied: '암호화된 앱 링크를 복사했습니다.',
    selectCode: '클립보드를 사용할 수 없습니다. 선택한 코드를 복사해 따로 보관하세요.',
    selectLink: '클립보드를 사용할 수 없습니다. 선택한 앱 링크를 복사하세요.',
    workspace: '콘솔 루트 주소를 확인하세요. HTTPS 또는 루프백 HTTP를 사용하고 API 경로, 인증 정보, 쿼리, 프래그먼트를 빼세요.',
    publicKey: '공개 키가 올바르지 않습니다. 수신 게이트웨이에서 다시 복사하세요.',
    crypto: 'Web Crypto를 사용할 수 없습니다. 최신 브라우저로 HTTPS 또는 localhost에서 여세요.',
    failed: '예제를 준비하지 못했습니다. 설정을 확인하고 다시 시도하세요.',
  };
  const es = {
    language: 'Idioma', demo: 'Demo para desarrolladores', title: 'Importar un canal a Wivre',
    intro: 'Prueba la transferencia con canales de ejemplo desactivados. El propietario revisa el destino antes de crear los canales.',
    source: 'Elegir un ejemplo', dataset: 'Datos de ejemplo', single: '1 canal · app o web', batch: '100 canales · archivo',
    upstream: 'Proveedor', model: 'Modelo de prueba', access: 'Credenciales', none: 'Ninguna · desactivado',
    console: 'Raíz de la consola web · opcional', address: 'Indica un espacio HTTPS o una dirección de bucle local. Omite /v1.',
    recipient: 'Clave pública del destinatario · opcional', keyHint: 'Pega solo la clave pública copiada de Wivre. Deja el campo vacío para usar un código aparte. Nunca introduzcas una clave de API.',
    prepare: 'Preparar importación cifrada', clear: 'Borrar', handoff: 'Abrir la vista previa',
    code: 'Código de transferencia', reveal: 'Mostrar', hide: 'Ocultar', copy: 'Copiar',
    private: 'Guarda el código aparte antes de abrir Wivre. Cada generación crea un código y un archivo distintos.',
    app: 'Abrir Wivre', link: 'Copiar enlace de la app', web: 'Abrir consola web', download: 'Descargar JSON cifrado',
    manual: 'Selecciona y copia el enlace cifrado de la app',
    fallback: 'Si el navegador no abre Wivre, indica la raíz de la consola web y vuelve a generar el paquete, o elige el archivo JSON en el diálogo de importación.',
    footer: 'El ejemplo se prepara en este dispositivo. Solo sales de la página al abrir un enlace. No se hacen solicitudes al proveedor.',
    targeted: 'Cifrado para este destinatario', portable: 'Se necesita un código aparte', native: 'App Wivre de este dispositivo',
    pending: 'Cifrando en el dispositivo…', draft: 'Sin importación preparada', changed: 'Prepara una importación con los ajustes actuales.',
    ready: 'Todo listo. Comprueba la pasarela en la vista previa antes de confirmar.',
    webLimit: 'El enlace web es demasiado largo. Usa el enlace de la app o descarga el JSON.',
    fileOnly: 'Los enlaces superan los 24 KiB. Descarga el JSON y selecciónalo en la consola de destino.',
    codeCopied: 'Código copiado. Envíalo por otra vía de confianza.', linkCopied: 'Enlace cifrado de la app copiado.',
    selectCode: 'Portapapeles no disponible. Copia el código seleccionado y guárdalo aparte.',
    selectLink: 'Portapapeles no disponible. Copia el enlace seleccionado de la app.',
    workspace: 'Revisa la raíz de la consola. Usa HTTPS o HTTP de bucle local sin ruta de API, credenciales, consulta ni fragmento.',
    publicKey: 'Clave pública incorrecta. Vuelve a copiarla desde la pasarela de destino.',
    crypto: 'Web Crypto no está disponible. Usa un navegador actualizado con HTTPS o localhost.',
    failed: 'No se pudo preparar el ejemplo. Revisa los ajustes e inténtalo de nuevo.',
  };
  const fr = {
    language: 'Langue', demo: 'Démo pour développeurs', title: 'Importer un canal dans Wivre',
    intro: 'Essayez le transfert avec des canaux fictifs désactivés. Le propriétaire vérifie la destination avant toute création.',
    source: 'Choisir un exemple', dataset: 'Données de démonstration', single: '1 canal · appli ou web', batch: '100 canaux · fichier',
    upstream: 'Fournisseur', model: 'Modèle de test', access: 'Identifiants', none: 'Aucun · désactivé',
    console: 'Racine de la console web · facultative', address: 'Utilisez votre espace HTTPS ou une adresse de bouclage. Retirez /v1.',
    recipient: 'Clé publique du destinataire · facultative', keyHint: 'Collez uniquement la clé publique copiée dans Wivre. Laissez le champ vide pour obtenir un code séparé. Ne saisissez jamais de clé d’API.',
    prepare: 'Préparer l’import chiffré', clear: 'Effacer', handoff: 'Ouvrir l’aperçu',
    code: 'Code de transfert', reveal: 'Afficher', hide: 'Masquer', copy: 'Copier',
    private: 'Conservez le code à part avant d’ouvrir Wivre. Chaque génération produit un nouveau code et un nouveau fichier.',
    app: 'Ouvrir Wivre', link: 'Copier le lien de l’appli', web: 'Ouvrir la console web', download: 'Télécharger le JSON chiffré',
    manual: 'Sélectionnez et copiez le lien chiffré de l’application',
    fallback: 'Si le navigateur ne lance pas Wivre, indiquez la racine de la console web et recommencez, ou choisissez le fichier JSON dans la fenêtre d’import.',
    footer: 'La préparation a lieu sur votre appareil. Seule l’ouverture d’un lien vous fait quitter cette page. Aucune requête ne part vers le fournisseur.',
    targeted: 'Chiffré pour ce destinataire', portable: 'Code séparé requis', native: 'Application Wivre sur cet appareil',
    pending: 'Chiffrement local…', draft: 'Aucun import préparé', changed: 'Préparez un nouvel import avec les paramètres actuels.',
    ready: 'Tout est prêt. Vérifiez la passerelle dans l’aperçu avant de confirmer.',
    webLimit: 'Le lien web est trop long. Utilisez le lien de l’application ou téléchargez le JSON.',
    fileOnly: 'Les liens dépassent 24 KiB. Téléchargez le JSON et sélectionnez-le dans la console de destination.',
    codeCopied: 'Code copié. Transmettez-le séparément par un moyen sûr.', linkCopied: 'Lien chiffré de l’application copié.',
    selectCode: 'Presse-papiers indisponible. Copiez le code sélectionné et conservez-le à part.',
    selectLink: 'Presse-papiers indisponible. Copiez le lien sélectionné de l’application.',
    workspace: 'Vérifiez la racine de la console. Utilisez HTTPS ou HTTP sur une adresse de bouclage, sans chemin d’API, identifiants, paramètres ni fragment.',
    publicKey: 'Clé publique incorrecte. Copiez-la à nouveau depuis la passerelle de destination.',
    crypto: 'Web Crypto est indisponible. Utilisez un navigateur récent en HTTPS ou sur localhost.',
    failed: 'Impossible de préparer cet exemple. Vérifiez les paramètres et réessayez.',
  };
  const ru = {
    language: 'Язык', demo: 'Пример для разработчиков', title: 'Импорт канала в Wivre',
    intro: 'Попробуйте перенос на примере отключённых каналов. Владелец проверяет получателя до создания каналов.',
    source: 'Выберите пример', dataset: 'Данные примера', single: '1 канал · приложение или веб', batch: '100 каналов · файл',
    upstream: 'Поставщик', model: 'Тестовая модель', access: 'Данные доступа', none: 'Нет · выключен',
    console: 'Корень веб-консоли · необязательно', address: 'Введите адрес пространства HTTPS или адрес обратной петли. Уберите /v1.',
    recipient: 'Открытый ключ получателя · необязательно', keyHint: 'Вставьте только открытый ключ из Wivre. Оставьте поле пустым для отдельного кода переноса. Никогда не вводите ключ API.',
    prepare: 'Подготовить импорт', clear: 'Очистить', handoff: 'Предпросмотр',
    code: 'Код переноса', reveal: 'Показать', hide: 'Скрыть', copy: 'Скопировать',
    private: 'Сохраните код отдельно перед открытием Wivre. При повторной подготовке меняются и код, и файл.',
    app: 'Открыть Wivre', link: 'Копировать ссылку', web: 'Открыть веб-консоль', download: 'Скачать зашифрованный JSON',
    manual: 'Выделите и скопируйте зашифрованную ссылку для приложения',
    fallback: 'Если браузер не запускает Wivre, укажите корень веб-консоли и повторите подготовку либо выберите файл JSON в окне импорта.',
    footer: 'Пример готовится на вашем устройстве. Вы покидаете страницу только при открытии ссылки. Запросы поставщику не отправляются.',
    targeted: 'Зашифровано для получателя', portable: 'Нужен отдельный код', native: 'Приложение Wivre на этом устройстве',
    pending: 'Шифрование на устройстве…', draft: 'Пакет не подготовлен', changed: 'Подготовьте новый пакет с текущими настройками.',
    ready: 'Всё готово. Перед подтверждением проверьте шлюз в окне предпросмотра.',
    webLimit: 'Веб-ссылка слишком длинная. Откройте приложение по ссылке или скачайте файл JSON.',
    fileOnly: 'Ссылки длиннее 24 KiB. Скачайте файл JSON и выберите его в консоли получателя.',
    codeCopied: 'Код скопирован. Отправьте его отдельно по доверенному каналу.', linkCopied: 'Зашифрованная ссылка для приложения скопирована.',
    selectCode: 'Буфер обмена недоступен. Скопируйте выделенный код и сохраните его отдельно.',
    selectLink: 'Буфер обмена недоступен. Скопируйте выделенную ссылку для приложения.',
    workspace: 'Проверьте корневой адрес консоли. Используйте HTTPS или HTTP на адресе обратной петли без пути API, данных доступа, параметров и фрагмента.',
    publicKey: 'Неверный открытый ключ. Скопируйте его ещё раз на принимающем шлюзе.',
    crypto: 'Web Crypto недоступен. Используйте современный браузер с HTTPS или localhost.',
    failed: 'Не удалось подготовить пример. Проверьте настройки и повторите попытку.',
  };

  const translations = { en, 'zh-CN': zh, 'zh-TW': zhTW, ja, ko, es, fr, ru };
  const preferred = navigator.language.toLowerCase().split('-');
  const locale = preferred[0] === 'zh'
    ? (preferred.some(code => ['tw', 'hk', 'mo', 'hant'].includes(code)) ? 'zh-TW' : 'zh-CN')
    : preferred[0];
  el('language').value = Object.hasOwn(translations, locale) ? locale : 'en';
  let strings = translations[el('language').value];
  let revision = 0;
  let result = null;
  let destination = '';
  let message = 'changed';

  function status(key, error = false) {
    message = key;
    el('status').textContent = strings[key];
    el('status').toggleAttribute('data-error', error);
  }

  function reveal(show) {
    el('code').type = show ? 'text' : 'password';
    el('reveal').setAttribute('aria-pressed', String(show));
    el('reveal').textContent = show ? strings.hide : strings.reveal;
  }

  function summary() {
    el('mode').textContent = result ? (result.code ? strings.portable : strings.targeted) : strings.draft;
    const targets = result ? [result.appURL ? strings.native : filename, destination] : [];
    el('destination').textContent = targets.filter(Boolean).join('\n');
    el('size').textContent = result ? 'JSON · ' + (result.json.length / 1024).toFixed(1) + ' KiB' : '';
    el('download').classList.toggle('primary', !!result && !result.appURL);
  }

  function language() {
    const picker = el('language');
    strings = translations[picker.value];
    picker.setAttribute('aria-label', strings.language);
    document.documentElement.lang = picker.value;
    document.title = 'Wivre · ' + strings.demo;
    for (const node of labels) node.textContent = strings[node.dataset.label];
    reveal(el('code').type === 'text');
    summary();
    el('status').textContent = strings[message];
  }

  function link(id, url) {
    el(id).hidden = !url;
    if (url) el(id).href = url;
    else el(id).removeAttribute('href');
  }

  function invalidate() {
    ++revision;
    result = null;
    destination = '';
    link('open-app', null);
    link('open-web', null);
    el('code').value = '';
    reveal(false);
    el('separate').hidden = true;
    el('link-text').value = '';
    el('manual').hidden = true;
    el('copy-link').hidden = true;
    el('prepare').disabled = false;
    el('download').disabled = true;
    for (const field of [el('workspace'), el('public-key')]) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-errormessage');
    }
    summary();
    status('changed');
  }

  function sample() {
    const length = el('sample').value === 'batch' ? 100 : 1;
    return {
      channels: Array.from({ length }, (_, i) => ({
        type: 'openai', name: 'Wivre demo ' + (i + 1), status: 'disabled',
        baseURL: 'https://api.example.test/v1', credentials: {},
        supportedModels: ['demo-chat'], defaultTestModel: 'demo-chat',
        tags: ['demo'], orderingWeight: 10,
      })),
    };
  }

  async function prepare(event) {
    invalidate();
    const id = revision;
    el('prepare').disabled = true;
    status('pending');
    const options = {};
    if (el('public-key').value) options.publicKey = el('public-key').value.trim();
    if (el('workspace').value) options.workspace = el('workspace').value.trim();
    try {
      const next = await window.WivreImport.generateWivreImport(sample(), options);
      if (revision !== id) return;
      result = next;
      destination = options.workspace ? new URL(options.workspace).href.replace(/\/$/, '') : '';
      summary();
      link('open-app', next.appURL);
      link('open-web', next.webURL);
      el('copy-link').hidden = !next.appURL;
      el('download').disabled = false;
      el('separate').hidden = !next.code;
      el('code').value = next.code || '';
      status(!next.appURL ? 'fileOnly' : destination && !next.webURL ? 'webLimit' : 'ready');
      if (event && matchMedia('(max-width: 52rem)').matches) {
        el('transfer').focus({ preventScroll: true });
        el('transfer').scrollIntoView({ block: 'start' });
      }
    } catch (error) {
      if (revision !== id) return;
      const key = ['publicKey', 'workspace', 'crypto'].includes(error.code) ? error.code : 'failed';
      status(key, true);
      if (key === 'publicKey' || key === 'workspace') {
        const field = el(key === 'publicKey' ? 'public-key' : 'workspace');
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-errormessage', 'status');
        field.focus();
      }
    } finally {
      if (revision === id) el('prepare').disabled = false;
    }
  }

  async function copy(code) {
    const id = revision;
    const text = code ? result?.code : result?.appURL;
    if (!text) return;
    el('manual').hidden = true;
    el('link-text').value = '';
    try {
      await navigator.clipboard.writeText(text);
      if (revision === id) status(code ? 'codeCopied' : 'linkCopied');
    } catch {
      if (revision !== id) return;
      const field = el(code ? 'code' : 'link-text');
      if (code) reveal(true);
      else {
        field.value = text;
        el('manual').hidden = false;
      }
      field.focus();
      field.select();
      status(code ? 'selectCode' : 'selectLink');
    }
  }

  function clear() {
    invalidate();
    el('workspace').value = '';
    el('public-key').value = '';
    el('sample').value = 'single';
  }

  for (const id of ['workspace', 'public-key', 'sample']) el(id).addEventListener('input', invalidate);
  el('language').onchange = language;
  el('prepare').onclick = prepare;
  el('reveal').onclick = () => reveal(el('code').type === 'password');
  el('copy-code').onclick = () => copy(true);
  el('copy-link').onclick = () => copy(false);
  el('download').onclick = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.json], { type: 'application/json' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = filename;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  el('clear').onclick = clear;
  window.addEventListener('pagehide', clear);
  language();
  prepare();
})();
