package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
	"github.com/tinelese/wivre/internal/server/biz"
)

// ChannelPrices previews prices for a saved channel. A caller cannot supply a
// network destination, request headers, credentials or a provider response.
func ChannelPrices(svc *biz.ChannelService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var input struct {
			ChannelID string    `json:"channelID"`
			Revision  time.Time `json:"revision"`
			Models    []string  `json:"models"`
			Group     string    `json:"group"`
			KeyIndex  *int      `json:"keyIndex,omitempty"`
		}
		dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20))
		dec.DisallowUnknownFields()
		if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF || input.Revision.IsZero() || len(input.Group) > 160 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		id, err := objects.ParseGUID(input.ChannelID)
		if err != nil || id.Type != ent.TypeChannel || id.ID < 1 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}

		ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
		defer cancel()
		result, err := svc.QuoteChannelGroupPricesForKey(ctx, id.ID, input.Revision, input.Models, input.Group, input.KeyIndex)
		coded, _ := xerrors.IsCodedError(err)
		switch {
		case coded != nil && coded.Code == xerrors.ErrCodeForbidden:
			c.AbortWithStatus(http.StatusForbidden)
		case errors.Is(err, biz.ErrChannelUpdatedConcurrently):
			c.AbortWithStatus(http.StatusConflict)
		case err != nil:
			c.AbortWithStatus(http.StatusBadRequest)
		default:
			c.Header("Cache-Control", "no-store")
			c.JSON(http.StatusOK, result)
		}
	}
}
