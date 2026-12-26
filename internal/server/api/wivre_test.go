package api

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/server/biz"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWivreMetadata(t *testing.T) {
	db := enttest.NewEntClient(t, "sqlite3", "file:metadata?mode=memory&_fk=0")
	defer db.Close()
	h := &SystemHandlers{SystemService: biz.NewSystemService(biz.SystemServiceParams{Ent: db})}
	router := gin.New()
	router.GET("/team/meta/wivre.json", h.WivreMetadata)
	var previous string
	for range 2 {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/team/meta/wivre.json", nil))
		require.Equal(t, 200, w.Code, w.Body.String())
		require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
		var result WivreMetadataResponse
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
		require.Equal(t, "wivre", result.Product)
		require.Equal(t, 1, result.ManagementProtocolVersion)
		require.Len(t, result.InstanceID, 36)
		if previous != "" {
			require.Equal(t, previous, result.InstanceID)
		}
		previous = result.InstanceID
	}
}
