// 职责: 验证实时入口使用的 Header 严格鉴权不会回退到 No-Auth。
// 关联文件:
//
//	internal/server/middleware/auth.go
//	internal/server/routes.go
package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
)

func TestRealtimeStrictAuthorizationBeforeUpgrade(t *testing.T) {
	fixture := setupAdminGraphqlAuth(t)
	fixture.auth.AllowNoAuth = true
	router := gin.New()
	router.Use(WithEntClient(fixture.client))
	upgraded := false
	router.GET("/v1/realtime", WithStrictAPIKeyConfig(fixture.auth, &APIKeyConfig{Headers: []string{"Authorization"}, RequireBearer: true}), func(c *gin.Context) { upgraded = true; c.Status(http.StatusNoContent) })
	for _, tc := range []struct {
		authorization string
		status        int
	}{{"", 401}, {"Bearer invalid", 401}, {fixture.userKey, 401}, {"Bearer " + fixture.userKey, 204}} {
		upgraded = false
		req := httptest.NewRequest(http.MethodGet, "/v1/realtime?model=voice", nil)
		req.Header.Set("Authorization", tc.authorization)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		require.Equal(t, tc.status, res.Code)
		require.Equal(t, tc.status == 204, upgraded)
	}
}

func TestSharedListenerRequiresExplicitKeyEvenWithLocalNoAuth(t *testing.T) {
	fixture := setupAdminGraphqlAuth(t)
	// Only the local, unshared control request may use the owner's no-auth key.
	ctx := authz.WithTestBypass(t.Context())
	count, err := fixture.client.User.Update().SetIsOwner(true).Save(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, count)
	fixture.auth.AllowNoAuth = true
	router := gin.New()
	router.Use(WithEntClient(fixture.client))
	router.GET("/v1/models", WithAPIKeyConfig(fixture.auth, nil), func(c *gin.Context) { c.Status(http.StatusNoContent) })
	for _, tc := range []struct {
		shared bool
		header string
		status int
	}{
		{true, "", http.StatusUnauthorized},
		{true, "Bearer invalid", http.StatusUnauthorized},
		{true, "Bearer " + fixture.userKey, http.StatusNoContent},
		{false, "", http.StatusNoContent},
		{true, "", http.StatusUnauthorized},
	} {
		req := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
		if tc.shared {
			req = req.WithContext(RequireExplicitAPIKey(req.Context()))
		}
		req.Header.Set("Authorization", tc.header)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if tc.status != rec.Code {
			t.Fatalf("shared=%t, credential present=%t: got HTTP %d, want %d", tc.shared, tc.header != "", rec.Code, tc.status)
		}
	}
}
