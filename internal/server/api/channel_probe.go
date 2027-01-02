package api

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/orchestrator"
)

// Never retry a potentially billable probe or allow multiple tabs to fan out
// simultaneous probes for one channel.
func ChannelProbes(svc *biz.ChannelService) gin.HandlerFunc {
	var active sync.Map
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		if !scopes.UserHasScope(ctx, scopes.ScopeWriteChannels) || !scopes.UserHasScope(ctx, scopes.ScopeReadChannels) {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8<<10)
		var input biz.ChannelProbeInput
		if c.ShouldBindJSON(&input) != nil || input.Revision.IsZero() {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		id, err := objects.ParseGUID(input.ChannelID)
		if err != nil || id.Type != ent.TypeChannel || id.ID < 1 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		if _, loaded := active.LoadOrStore(id.ID, struct{}{}); loaded {
			c.AbortWithStatus(http.StatusTooManyRequests)
			return
		}
		defer active.Delete(id.ID)
		ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
		defer cancel()
		input.Policy = orchestrator.ChannelProbePolicy{}
		result, err := svc.ProbeChannel(ctx, id.ID, input)
		if errors.Is(err, biz.ErrChannelUpdatedConcurrently) {
			c.AbortWithStatus(http.StatusConflict)
			return
		}
		if err != nil {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		c.Header("Cache-Control", "no-store")
		c.JSON(http.StatusOK, result)
	}
}
