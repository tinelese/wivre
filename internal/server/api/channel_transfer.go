package api

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/tinelese/wivre/internal/server/biz"
)

// ChannelTransfer is available on the authenticated admin listener only.
// Keep transport failures generic and never echo a request body or key.
func ChannelTransfer(svc *biz.ChannelService) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		if c.ContentType() != "application/json" {
			c.AbortWithStatus(http.StatusUnsupportedMediaType)
			return
		}
		var req biz.ChannelTransferRequest
		decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, (5<<20)+1024))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&req) != nil || decoder.Decode(new(any)) != io.EOF {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		result, err := svc.TransferChannels(c.Request.Context(), req)
		switch {
		case errors.Is(err, biz.ErrTransferForbidden):
			c.AbortWithStatus(http.StatusForbidden)
		case errors.Is(err, biz.ErrTransferConflict):
			c.AbortWithStatus(http.StatusConflict)
		case err != nil:
			c.AbortWithStatus(http.StatusBadRequest)
		default:
			c.JSON(http.StatusOK, result)
		}
	}
}
