package api

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/internal/server/plugin"
)

func MarketSources(manager *plugin.Manager) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		if !scopes.IsDirectOwner(ctx) {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
		c.Header("Cache-Control", "no-store")
		if c.Request.Method == http.MethodPut {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
			var cfg plugin.MarketSettings
			if c.ShouldBindJSON(&cfg) != nil {
				c.AbortWithStatus(http.StatusBadRequest)
				return
			}
			err := manager.SaveMarketSettings(ctx, cfg)
			switch {
			case errors.Is(err, plugin.ErrMarketConflict):
				c.AbortWithStatus(http.StatusConflict)
				return
			case errors.Is(err, plugin.ErrMarketInvalid):
				c.AbortWithStatus(http.StatusBadRequest)
				return
			case errors.Is(err, plugin.ErrMarketVerify):
				c.AbortWithStatus(http.StatusUnprocessableEntity)
				return
			case err != nil:
				c.AbortWithStatus(http.StatusInternalServerError)
				return
			}
		}
		cfg, err := manager.MarketSettings(ctx)
		if err != nil {
			c.AbortWithStatus(http.StatusInternalServerError)
			return
		}
		c.JSON(http.StatusOK, cfg)
	}
}
