package biz

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

// Probes target one saved channel. Clients never supply an upstream address,
// an arbitrary request body, or a credential. KeyIndex is a slot, not a secret.
type ChannelProbeInput struct {
	ChannelID string             `json:"channelID"`
	Revision  time.Time          `json:"revision"`
	Kind      string             `json:"kind"`
	Model     string             `json:"model"`
	KeyIndex  *int               `json:"keyIndex,omitempty"`
	Target    int                `json:"target,omitempty"`
	Provider  string             `json:"provider,omitempty"`
	APIFormat string             `json:"apiFormat,omitempty"`
	Policy    ChannelProbePolicy `json:"-"`
}

type ChannelProbeResult struct {
	Success      bool                       `json:"success"`
	StatusCode   int                        `json:"statusCode,omitempty"`
	Reason       string                     `json:"reason,omitempty"`
	Declared     int                        `json:"declared,omitempty"`
	Measured     int                        `json:"measured,omitempty"`
	Queued       bool                       `json:"queued,omitempty"`
	Observed     int                        `json:"observed,omitempty"`
	Requests     int                        `json:"requests,omitempty"`
	Target       int                        `json:"target,omitempty"`
	Succeeded    int                        `json:"succeeded,omitempty"`
	Overlap      int                        `json:"overlap,omitempty"`
	Limited      int                        `json:"limited,omitempty"`
	Billing      *ChannelProbeBillingResult `json:"billing,omitempty"`
	Usage        *ChannelProbeUsage         `json:"usage,omitempty"`
	ExpectedCost string                     `json:"expectedCost,omitempty"`
	ExpectedUnit string                     `json:"expectedUnit,omitempty"`
	Difference   string                     `json:"difference,omitempty"`
	CostItems    []ChannelProbeCostItem     `json:"costItems,omitempty"`
	PriceSource  string                     `json:"priceSource,omitempty"`
	PriceReason  string                     `json:"priceReason,omitempty"`
	APIFormat    string                     `json:"apiFormat,omitempty"`
}

// The slot is relative to the saved, unfiltered list. Never use a different
// enabled key to stand in for an unavailable slot.
func savedProbeKey(ch *ent.Channel, index int) string {
	keys := ch.Credentials.GetAllAPIKeys()
	if index < 0 || index >= len(keys) || ch.Credentials.IsOAuth() || ch.Type == channel.TypeGeminiVertex {
		return ""
	}
	key := keys[index]
	if _, bound := ch.Credentials.VertexAPIKey(key); bound || strings.TrimSpace(key) == "" ||
		strings.ContainsAny(key, " \t\r\n") || !slices.Contains(ch.Credentials.GetEnabledAPIKeys(ch.DisabledAPIKeys), key) {
		return ""
	}
	return key
}

// Resolve the normal policy once, then pin the selection across the entire
// measurement, including both ledger reads and any parallel requests.
func (svc *ChannelService) selectProbeKey(ctx context.Context, entity *ent.Channel, index *int) string {
	if index != nil {
		return savedProbeKey(entity, *index)
	}
	if entity.Credentials.IsOAuth() || entity.Type == channel.TypeGeminiVertex {
		return ""
	}
	candidate := buildChannel(entity, svc.httpClient)
	candidate.apiKeyState = svc.apiKeySelectionStateFor(candidate)
	provider, err := getAPIKeyProvider(candidate)
	if err != nil {
		return ""
	}
	selected := provider.Get(billingProbeContext{ctx})
	return savedProbeKey(entity, slices.Index(entity.Credentials.GetAllAPIKeys(), selected))
}

func (svc *ChannelService) ProbeChannel(ctx context.Context, id int, in ChannelProbeInput) (ChannelProbeResult, error) {
	if err := authz.RequireScope(ctx, scopes.ScopeWriteChannels); err != nil {
		return ChannelProbeResult{}, err
	}
	db := svc.entFromContext(ctx)
	entity, err := authz.RunAsHost(ctx, db, "channel-probe", func(host context.Context) (*ent.Channel, error) {
		return db.Channel.Get(host, id)
	})
	if err != nil {
		return ChannelProbeResult{}, err
	}
	if !in.Revision.Equal(entity.UpdatedAt) {
		return ChannelProbeResult{}, ErrChannelUpdatedConcurrently
	}
	// A saved draft can be checked without putting it into the routing pool.
	// Never change its status or dispatch through the shared routing path.
	if (entity.Status != channel.StatusEnabled && entity.Status != channel.StatusDisabled) || (entity.Settings != nil && entity.Settings.Realtime != nil && entity.Settings.Realtime.Enabled) {
		return ChannelProbeResult{Reason: "disabled"}, nil
	}
	models := &Channel{Channel: entity}
	entry, found := models.GetModelEntries()[in.Model]
	if !found {
		entry, found = models.GetDirectModelEntries()[in.Model]
	}
	if in.Model == "" || !found || entry.ActualModel == "" {
		return ChannelProbeResult{Reason: "model"}, nil
	}
	keys := entity.Credentials.GetAllAPIKeys()
	key := ""
	if len(keys) > 0 && !entity.Credentials.IsOAuth() && len(entity.Credentials.GetEnabledAPIKeys(entity.DisabledAPIKeys)) == 0 && len(entity.Credentials.VertexServiceAccounts) == 0 {
		return ChannelProbeResult{Reason: "key"}, nil
	}
	measurement := in.Kind == "concurrency" || in.Kind == "billing"
	if in.KeyIndex != nil || measurement || len(keys) > 0 && !entity.Credentials.IsOAuth() && entity.Type != channel.TypeGeminiVertex {
		key = svc.selectProbeKey(ctx, entity, in.KeyIndex)
		if key == "" {
			return ChannelProbeResult{Reason: "key"}, nil
		}
	}
	ch, err := svc.buildChannelWithOutbounds(entity, key)
	if err != nil {
		return ChannelProbeResult{Reason: "configuration"}, nil
	}
	defer svc.cleanupSwappedChannels([]*Channel{ch})
	plan := probePlan{policy: in.Policy, originalModel: in.Model}
	if measurement {
		plan.format = llm.APIFormat(in.APIFormat)
		if plan.policy != nil {
			plan.format = plan.policy.SelectProbeFormat(ctx, ch, entry, plan.format)
			if plan.format == "" {
				return ChannelProbeResult{Reason: "unsupported"}, nil
			}
		}
		if in.Kind == "concurrency" {
			return plan.probeConcurrency(ctx, ch, entry.ActualModel, in.Target), nil
		}
		rate := svc.probePrice(ctx, entity, entry.ActualModel)
		result := plan.probeBilling(ctx, ch, entry.ActualModel, key, in.Provider)
		rate.apply(&result)
		return result, nil
	}
	probe := newToolProbe(in.Kind, entry.ActualModel)
	if probe == nil {
		return ChannelProbeResult{Reason: "unsupported"}, nil
	}
	if !ch.AllowsWorkload(probe, false) || (in.Kind == "search" && !ch.allowsSearchProbe()) {
		return ChannelProbeResult{Reason: "disabled"}, nil
	}
	format := probe.APIFormat.String()
	out := ch.Outbounds[format]
	if in.Kind == "video" {
		// The video adapter builds a fixed /videos path. Do not create jobs
		// on its default path when the user requested a custom one.
		for _, e := range entity.Endpoints {
			if e.APIFormat == format && e.Path != "" && e.Path != "/videos" {
				return ChannelProbeResult{Reason: "unsupported"}, nil
			}
		}
	}
	if out == nil && (in.Kind == "image_edit" || in.Kind == "image_generation") {
		for _, alias := range []string{"modelscope/image_generation", "gemini/contents", "gemini/interactions"} {
			if ch.Outbounds[alias] != nil {
				out = ch.Outbounds[alias]
				break
			}
		}
	}
	if out == nil {
		// Discover search and image routes on compatible relays. The other
		// operations are only tested against explicitly resolved endpoints.
		if !slices.Contains([]string{"search", "alpha_search", "image_edit", "image_generation"}, in.Kind) {
			return ChannelProbeResult{Reason: "unsupported"}, nil
		}
		out, err = svc.buildNonDefaultEndpointOutbound(entity, ch, objects.ChannelEndpoint{APIFormat: format, Transport: objects.ChannelEndpointTransportHTTP})
		if err != nil || out == nil {
			return ChannelProbeResult{Reason: "configuration"}, nil
		}
		if closer, ok := out.(stoppableOutbound); ok {
			defer closer.Stop()
		}
	}
	ctx = billingProbeContext{ctx}
	req, err := out.TransformRequest(ctx, probe)
	if err != nil || req == nil || !plan.finalize(ctx, ch, probe, req) {
		return ChannelProbeResult{Reason: "configuration"}, nil
	}
	release, ok := reserveProbe(key)
	if !ok {
		return ChannelProbeResult{Reason: billingAmbiguous}, nil
	}
	defer release()
	resp, err := sendProbe(ctx, ch, req, operationProbeResponseLimit(in.Kind))
	if err != nil {
		return ChannelProbeResult{Reason: "network"}, nil
	}
	result := ChannelProbeResult{StatusCode: resp.StatusCode, Requests: 1}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		result.Reason = "rejected"
		return result, nil
	}
	answer, err := out.TransformResponse(ctx, resp)
	if err == nil && answer != nil {
		switch in.Kind {
		case "search":
			result.Success = answer.Search != nil && validSearchResult(answer.Search.Raw)
		case "alpha_search":
			result.Success = answer.AlphaSearch != nil && validSearchResult(answer.AlphaSearch.Body)
		case "image_generation", "image_edit":
			result.Success = validProbeImage(answer.Image)
		default:
			result.Success, result.Reason = validOperationResponse(in.Kind, answer, resp)
		}
	}
	if !result.Success && result.Reason == "" {
		result.Reason = "unexpected"
	}
	return result, nil
}

func newToolProbe(kind, model string) *llm.Request {
	req := &llm.Request{Model: model, Stream: lo.ToPtr(false)}
	switch kind {
	case "search", "alpha_search":
		raw, _ := json.Marshal(map[string]any{"model": model, "commands": map[string]any{"search_query": []map[string]string{{"q": "IANA example domains"}}}})
		req.RawRequest = &httpclient.Request{Body: raw, Headers: http.Header{"Content-Type": {"application/json"}}}
		if kind == "search" {
			req.RequestType, req.APIFormat = llm.RequestTypeSearch, llm.APIFormatOpenAISearch
			req.Search = &llm.SearchRequest{Raw: raw}
		} else {
			req.RequestType, req.APIFormat = llm.RequestTypeAlphaSearch, llm.APIFormatOpenAIAlphaSearch
			req.AlphaSearch = &llm.AlphaSearchRequest{Body: raw}
		}
	case "image_generation", "image_edit":
		req.RequestType, req.APIFormat = llm.RequestTypeImage, llm.APIFormatOpenAIImageGeneration
		req.Image = &llm.ImageRequest{ModelSpecified: true, N: lo.ToPtr(int64(1)), Prompt: "A small blue dot centered on a white background."}
		if kind == "image_edit" {
			req.APIFormat = llm.APIFormatOpenAIImageEdit
			req.Image.Prompt = "Add a small blue dot in the center."
			blank := image.NewPaletted(image.Rect(0, 0, 256, 256), color.Palette{color.White, color.Black})
			var buf bytes.Buffer
			if png.Encode(&buf, blank) != nil {
				return nil
			}
			req.Image.Images = [][]byte{buf.Bytes()}
		}
	default:
		return newOperationProbe(kind, model)
	}
	return req
}

// A 2xx alone can be a login page, an ordinary chat reply or a provider error.
func validSearchResult(body []byte) bool {
	var response struct {
		Error   any             `json:"error"`
		Status  string          `json:"status"`
		Output  json.RawMessage `json:"output"`
		Results []struct {
			URL   string `json:"url"`
			Title string `json:"title"`
			Text  string `json:"text"`
		} `json:"results"`
	}
	if json.Unmarshal(body, &response) != nil || response.Error != nil || (response.Status != "" && response.Status != "completed" && response.Status != "success") {
		return false
	}
	for _, item := range response.Results {
		if strings.TrimSpace(item.URL+item.Title+item.Text) != "" {
			return true
		}
	}
	var text string
	if json.Unmarshal(response.Output, &text) == nil {
		return strings.TrimSpace(text) != "" && response.Results != nil
	}
	var items []struct {
		Type   string `json:"type"`
		Status string `json:"status"`
	}
	if json.Unmarshal(response.Output, &items) != nil {
		return false
	}
	for _, item := range items {
		if item.Type == "web_search_call" && item.Status == "completed" {
			return true
		}
	}
	return false
}

func validProbeImage(img *llm.ImageResponse) bool {
	if img == nil {
		return false
	}
	for _, item := range img.Data {
		if u, err := url.Parse(item.URL); err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" {
			return true
		}
		var header [64]byte
		n, _ := io.ReadFull(base64.NewDecoder(base64.StdEncoding, strings.NewReader(item.B64JSON)), header[:])
		if n >= 12 && strings.HasPrefix(http.DetectContentType(header[:n]), "image/") {
			return true
		}
	}
	return false
}

func openProbe(ctx context.Context, ch *Channel, req *httpclient.Request) (*http.Response, error) {
	client := ch.HTTPClient.WithRejectRedirects()
	raw, err := client.BuildHttpRequest(ctx, req)
	if err != nil {
		return nil, err
	}
	// Keep the private client isolated from login cookies. A non-rewindable
	// body prevents a transport replay even if a saved header sets idempotency.
	client.GetNativeClient().Jar = nil
	raw.GetBody = nil
	return client.GetNativeClient().Do(raw)
}

func sendProbe(ctx context.Context, ch *Channel, req *httpclient.Request, limit int64) (*httpclient.Response, error) {
	resp, err := openProbe(ctx, ch, req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	result := &httpclient.Response{Request: req, StatusCode: resp.StatusCode, Headers: resp.Header, RawResponse: resp}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return result, nil
	}
	result.Body, err = io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || int64(len(result.Body)) > limit {
		return nil, errors.New("invalid probe response length")
	}
	return result, nil
}
