package biz

import "github.com/tinelese/wivre/internal/objects"

// ChannelPriceLink describes the reference used when a channel has no override.
type ChannelPriceLink struct {
	ModelID           string
	ReferenceModel    string
	Provider          string
	Source            string
	Price             *objects.ModelPrice
	ContextThresholds []int
}
