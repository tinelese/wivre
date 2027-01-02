package orchestrator

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
)

func TestChannelProbePolicyUsesMappedModelAndConfiguredAuth(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/team/messages-v2" || r.Header.Get("X-Access") != "second" ||
			r.Header.Get("X-Model") != "alias/sample" || r.Header.Get("X-API-Key") != "" ||
			r.Header.Get("Authorization") != "" || r.Header.Get("Anthropic-Version") != "2023-06-01" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body struct {
			Model  string `json:"model"`
			Region string `json:"region"`
			Budget int    `json:"max_tokens"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Model != "sample" ||
			body.Region != "private-region" || body.Budget != 1 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"fixture","type":"message","role":"assistant","model":"sample","stop_reason":"end_turn","content":[{"type":"text","text":"ok"}],"usage":{"input_tokens":7,"output_tokens":1,"cache_read_input_tokens":2,"cache_creation_input_tokens":1}}`)
	}))
	defer server.Close()
	db := enttest.NewEntClient(t, "sqlite3", "file:ent?mode=memory&_fk=1")
	defer db.Close()
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), db))
	svc := biz.NewChannelServiceForTest(db)
	defer svc.Stop()
	settings := &objects.ChannelSettings{
		ModelMappings:  []objects.ModelMapping{{From: "alias", To: "sample"}},
		ModelProtocols: []objects.ModelProtocol{{Model: "sample", APIFormats: []string{llm.APIFormatAnthropicMessage.String()}}},
		HeaderOverrideOperations: []objects.OverrideOperation{
			{Op: objects.OverrideOpRename, From: "X-API-Key", To: "X-Access"},
			{Op: objects.OverrideOpSet, Path: "X-Model", Value: "{{.RequestModel}}/{{.Model}}", Condition: `{{eq .Model "sample"}}`},
		},
		BodyOverrideOperations: []objects.OverrideOperation{{Op: objects.OverrideOpSet, Path: "region", Value: "private-region"}},
	}
	ch := db.Channel.Create().SetName("mapped-pricing").SetType(channel.TypeOpenai).
		SetBaseURL(server.URL + "/incorrect").SetStatus(channel.StatusDisabled).
		SetCredentials(objects.ChannelCredentials{APIKeys: []string{"first", "second"}}).
		SetSupportedModels([]string{"sample"}).SetDefaultTestModel("sample").
		SetEndpoints([]objects.ChannelEndpoint{{APIFormat: llm.APIFormatAnthropicMessage.String(), BaseURL: server.URL + "/team", Path: "/messages-v2"}}).
		SetSettings(settings).SaveX(ctx)
	ch = db.Channel.GetX(ctx, ch.ID)
	in := biz.ChannelProbeInput{Kind: "billing", Provider: "local", Model: "alias", KeyIndex: lo.ToPtr(1), Revision: ch.UpdatedAt, Policy: ChannelProbePolicy{}}
	result, err := svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.True(t, result.Success, "%+v", result)
	require.Equal(t, llm.APIFormatAnthropicMessage.String(), result.APIFormat)
	require.NotNil(t, result.Usage)
	require.Equal(t, int64(7), result.Usage.InputTokens)
	require.Equal(t, int64(1), result.Usage.OutputTokens)
	require.Equal(t, int64(2), result.Usage.CacheReadTokens)
	require.Equal(t, int64(1), result.Usage.CacheWriteTokens)
	require.Empty(t, result.ExpectedCost)
	require.Equal(t, "unpriced", result.PriceReason)

	in.APIFormat = llm.APIFormatOpenAIChatCompletion.String()
	result, err = svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.Equal(t, "unsupported", result.Reason)
	in.APIFormat = ""
	settings.BodyOverrideOperations = append(settings.BodyOverrideOperations,
		objects.OverrideOperation{Op: objects.OverrideOpSet, Path: "max_tokens", Value: "5000"})
	db.Channel.UpdateOneID(ch.ID).SetSettings(settings).ExecX(ctx)
	in.Revision = db.Channel.GetX(ctx, ch.ID).UpdatedAt
	result, err = svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.Equal(t, "unsupported", result.Reason)
	require.Zero(t, result.Requests)
	require.Equal(t, int32(1), calls.Load())
	require.Zero(t, db.ChannelModelPrice.Query().CountX(ctx))
	require.Zero(t, db.UsageLog.Query().CountX(ctx))
}
