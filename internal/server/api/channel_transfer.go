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

// Channel exchange operations accept no destination URL and never proxy data
// back to a referring website. Keep the transfer code in the owner's response.
func transferInput(c *gin.Context, input any) bool {
	c.Header("Cache-Control", "no-store")
	if c.ContentType() != "application/json" {
		c.AbortWithStatus(http.StatusUnsupportedMediaType)
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 128<<10))
	d.DisallowUnknownFields()
	if d.Decode(input) != nil || d.Decode(new(any)) != io.EOF {
		c.AbortWithStatus(http.StatusBadRequest)
		return false
	}
	return true
}

func transferReply(c *gin.Context, data any, err error) {
	switch {
	case errors.Is(err, biz.ErrTransferForbidden):
		c.AbortWithStatus(http.StatusForbidden)
	case err != nil:
		c.AbortWithStatus(http.StatusBadRequest)
	default:
		c.JSON(http.StatusOK, data)
	}
}

func ChannelTransferExport(svc *biz.ChannelService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var input biz.TransferExportRequest
		if !transferInput(c, &input) {
			return
		}
		result, err := svc.ExportChannelTransfer(c.Request.Context(), input)
		transferReply(c, result, err)
	}
}

func ChannelTransferRecipient(svc *biz.ChannelService) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !transferInput(c, &struct{}{}) {
			return
		}
		key, err := svc.ChannelRecipientPublicKey(c.Request.Context())
		transferReply(c, gin.H{"publicKey": key}, err)
	}
}
