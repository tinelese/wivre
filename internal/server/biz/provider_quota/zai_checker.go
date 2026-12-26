package provider_quota

import (
	"context"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/llm/httpclient"
)

const zaiDefaultQuotaBaseURL = "https://api.z.ai"

type ZaiQuotaChecker struct {
	httpClient *httpclient.HttpClient
}

func NewZaiQuotaChecker(httpClient *httpclient.HttpClient) *ZaiQuotaChecker {
	return &ZaiQuotaChecker{httpClient: httpClient}
}

func (c *ZaiQuotaChecker) CheckQuota(ctx context.Context, ch *ent.Channel) (QuotaData, error) {
	return collectZhipuFamilyQuota(ctx, c.httpClient, ch, "zai", zaiDefaultQuotaBaseURL+"/api/monitor/usage/quota/limit")
}

func (c *ZaiQuotaChecker) SupportsChannel(ch *ent.Channel) bool {
	return ch.Type == channel.TypeZai ||
		ch.Type == channel.TypeZaiAnthropic
}

// parseZaiQuotaResponse parses a single-account Z.ai payload.
func parseZaiQuotaResponse(body []byte) (QuotaData, error) {
	return parseZhipuFamilyQuotaResponse(body, "zai")
}
