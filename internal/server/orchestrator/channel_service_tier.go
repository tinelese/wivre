package orchestrator

import (
	"bytes"
	"context"
	"fmt"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"

	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/pipeline"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
)

// applyChannelServiceTier runs after pass-through and continuation replay, before
// request overrides. Apply a default to this attempt only. Codex and Fenno use
// their own model alias and speed handling in the outbound transformer.
func applyChannelServiceTier(outbound *PersistentOutboundTransformer) pipeline.Middleware {
	return pipeline.OnRawRequest("channel-service-tier", func(_ context.Context, request *httpclient.Request) (*httpclient.Request, error) {
		current := outbound.GetCurrentChannel()
		if request == nil || current == nil || current.Channel == nil ||
			(current.Type != channel.TypeOpenai && current.Type != channel.TypeOpenaiResponses) {
			return request, nil
		}
		tier := current.Policies.CodexDefaultServiceTier()
		if tier != "default" && tier != "priority" {
			return request, nil
		}
		format := llm.APIFormat(request.APIFormat)
		if format != llm.APIFormatOpenAIChatCompletion && !responses.IsResponsesFormat(format) {
			return request, nil
		}

		inbound := outbound.state.LlmRequest
		if inbound == nil || inbound.RequestType != llm.RequestTypeChat || inbound.ServiceTier != nil ||
			(request.RequestType != "" && request.RequestType != string(llm.RequestTypeChat)) {
			return request, nil
		}

		// Preserve explicit values including null even when format conversion
		// dropped the original field. Never rewrite non-object bodies.
		original := rawRequestPayload(inbound.RawRequest)
		if len(original) == 0 {
			original = rawRequestPayload(outbound.state.RawRequest)
		}
		if !bodyOverrideSupported(request) || !bytes.HasPrefix(bytes.TrimSpace(request.Body), []byte("{")) ||
			gjson.GetBytes(request.Body, "service_tier").Exists() ||
			gjson.GetBytes(original, "service_tier").Exists() {
			return request, nil
		}
		body, err := sjson.SetBytes(request.Body, "service_tier", tier)
		if err != nil {
			return nil, fmt.Errorf("set channel service tier: %w", err)
		}
		request.Body = body
		return request, nil
	})
}
