package api

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/internal/server/biz"
)

func TestChannelPricesOnlyUsesSavedChannel(t *testing.T) {
	db := enttest.NewEntClient(t, "sqlite3", "file:channel-price-preview?mode=memory&_fk=0")
	defer db.Close()
	svc := biz.NewChannelServiceForTest(db)
	handler := ChannelPrices(svc)
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), db))
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if r.URL.Path != "/api/pricing" || r.Header.Get("Authorization") != "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"public":0.5},"data":[{"model_name":"example","quota_type":0,"enable_groups":["public"],"model_ratio":2.5,"completion_ratio":4}]}`))
	}))
	defer server.Close()
	ch, err := db.Channel.Create().SetType(channel.TypeOpenai).SetName("relay").SetBaseURL(server.URL + "/v1").
		SetCredentials(objects.ChannelCredentials{APIKey: "test-key"}).SetSupportedModels([]string{"example"}).
		SetDefaultTestModel("example").Save(ctx)
	require.NoError(t, err)
	ch, err = db.Channel.Get(ctx, ch.ID)
	require.NoError(t, err)
	call := func(body string, permissions ...string) *httptest.ResponseRecorder {
		t.Helper()
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		user := &ent.User{ID: 27, Scopes: permissions}
		requestCtx := authz.NewUserContext(contexts.WithUser(t.Context(), user), user.ID)
		c.Request = httptest.NewRequest(http.MethodPost, "/admin/channel-prices", strings.NewReader(body)).WithContext(requestCtx)
		handler(c)
		return rec
	}
	body := fmt.Sprintf(`{"channelID":"gid://wivre/Channel/%d","revision":"%s","models":["example"]}`, ch.ID, ch.UpdatedAt.Format(time.RFC3339Nano))
	read, write := string(scopes.ScopeReadChannels), string(scopes.ScopeWriteChannels)
	require.Equal(t, http.StatusForbidden, call(body).Code)
	require.Equal(t, http.StatusForbidden, call(body, read).Code)
	require.Equal(t, http.StatusForbidden, call(body, write).Code)
	for _, bad := range []string{
		`{}`, body + body, strings.Replace(body, "Channel/", "User/", 1),
		strings.Replace(body, "example", "absent", 1),
		strings.Replace(body, `"models"`, `"baseURL":"https://other.example","models"`, 1),
		strings.Replace(body, `"models"`, `"apiKey":"not-accepted","models"`, 1),
	} {
		require.Equal(t, http.StatusBadRequest, call(bad, read, write).Code)
	}
	stale := strings.Replace(body, ch.UpdatedAt.Format(time.RFC3339Nano), ch.UpdatedAt.Add(time.Minute).Format(time.RFC3339Nano), 1)
	require.Equal(t, http.StatusConflict, call(stale, read, write).Code)
	require.Zero(t, requests.Load())
	answer := call(body, read, write)
	require.Equal(t, http.StatusOK, answer.Code)
	require.Equal(t, "no-store", answer.Header().Get("Cache-Control"))
	require.JSONEq(t, `{"source":"new_api","models":[{"source":"new_api","id":"example","pricing":{"items":[
		{"itemCode":"prompt_tokens","pricing":{"mode":"usage_per_unit","usagePerUnit":"2.5"}},
		{"itemCode":"completion_tokens","pricing":{"mode":"usage_per_unit","usagePerUnit":"10"}}
	]}}]}`, answer.Body.String())
	require.Equal(t, int32(1), requests.Load())
	group := func(key string) *httptest.ResponseRecorder {
		return call(strings.Replace(body, `"models"`, `"group":"`+key+`","models"`, 1), read, write)
	}
	liveGroup := group("new_api:public")
	require.Equal(t, http.StatusOK, liveGroup.Code)
	require.JSONEq(t, strings.Replace(answer.Body.String(), `"source":"new_api"`,
		`"source":"new_api","group":{"id":"new_api:public","name":"public","rate":"0.5"}`, 1), liveGroup.Body.String())
	staleGroup := group("new_api:gone")
	require.Equal(t, http.StatusOK, staleGroup.Code)
	require.Contains(t, staleGroup.Body.String(), `"reason":"ambiguous"`)
	require.Contains(t, staleGroup.Body.String(), `"models":[]`)
	require.Contains(t, staleGroup.Body.String(), `"id":"new_api:public"`)
	require.Equal(t, int32(3), requests.Load())
	require.Equal(t, http.StatusBadRequest, group(strings.Repeat("a", 161)).Code)
	require.Equal(t, int32(3), requests.Load())
}
