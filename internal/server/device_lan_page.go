package server

import (
	_ "embed"
	"html/template"
	"net/http"
	"net/netip"

	"golang.org/x/text/language"

	"github.com/tinelese/wivre/internal/contexts"
)

// This document has no workspace scripts, cookies or access to account data.
// The address comes from the bound socket, never from Host or proxy headers.
//
//go:embed device_lan_page.html
var lanPageSource string

var lanPage = template.Must(template.New("lan").Parse(lanPageSource))

var lanLanguages = language.NewMatcher([]language.Tag{
	language.English, language.Chinese, language.Japanese, language.Korean, language.French, language.Spanish, language.Russian,
})

type lanLabels struct {
	Lang, Online, Title, Guide, Copy, Copied, Manual, Models, Warning string
}

var lanText = [...]lanLabels{
	{"en", "Connected", "Use this gateway", "In your OpenAI-compatible client, enter this base URL and a dedicated project key from the gateway owner.", "Copy", "Copied", "Select and copy the address", "List models with your project key", "HTTP is unencrypted. Use a trusted network only. Manage the gateway on its host device."},
	{"zh", "已连接", "接入局域网网关", "将下方地址填入兼容 OpenAI 的客户端，再输入由网关所有者提供的专用项目密钥。", "复制地址", "已复制", "请选中地址后复制", "使用项目密钥查看可用模型", "HTTP 明文传输，仅在可信网络使用。请在运行网关的设备上管理工作区。"},
	{"ja", "接続済み", "ゲートウェイに接続", "OpenAI 互換クライアントにこの URL と所有者から受け取った専用プロジェクトキーを入力します。", "コピー", "コピー済み", "アドレスを選択してコピー", "プロジェクトキーでモデルを一覧表示", "HTTP は暗号化されません。信頼できるネットワークだけで使用し、管理はホスト端末で行ってください。"},
	{"ko", "연결됨", "게이트웨이 연결", "OpenAI 호환 클라이언트에 아래 주소와 소유자가 제공한 전용 프로젝트 키를 입력하세요.", "복사", "복사됨", "주소를 선택하여 복사하세요", "프로젝트 키로 모델 목록 확인", "HTTP는 암호화되지 않습니다. 신뢰할 수 있는 네트워크에서만 사용하고 호스트 기기에서 관리하세요."},
	{"fr", "Connecté", "Utiliser la passerelle", "Dans votre client compatible OpenAI, indiquez cette URL et une clé de projet dédiée fournie par le propriétaire.", "Copier", "Copié", "Sélectionnez et copiez l’adresse", "Lister les modèles avec la clé de projet", "HTTP est en clair. Utilisez un réseau de confiance. La gestion se fait sur l’appareil hôte."},
	{"es", "Conectado", "Usar la pasarela", "Introduce esta URL y la clave de proyecto dedicada que te facilite el propietario en tu cliente compatible con OpenAI.", "Copiar", "Copiado", "Selecciona y copia la dirección", "Ver modelos con la clave del proyecto", "HTTP no cifra los datos. Usa una red de confianza. La gestión se realiza en el dispositivo anfitrión."},
	{"ru", "Подключено", "Подключение к шлюзу", "В клиенте с поддержкой OpenAI укажите этот адрес и отдельный ключ проекта, полученный у владельца.", "Копировать", "Скопировано", "Выделите и скопируйте адрес", "Список моделей по ключу проекта", "HTTP не шифрует данные. Используйте доверенную сеть. Управление доступно на устройстве со шлюзом."},
}

func serveLANPage(w http.ResponseWriter, r *http.Request, local netip.AddrPort) {
	_, index := language.MatchStrings(lanLanguages, r.Header.Get("Accept-Language"))
	data := struct {
		lanLabels
		Base string
	}{lanText[index], "http://" + local.String() + contexts.GetBasePath(r.Context()) + "/v1"}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Language", data.Lang)
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusOK)
		return
	}
	_ = lanPage.Execute(w, data)
}
