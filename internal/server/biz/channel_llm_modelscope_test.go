package biz

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/transformer/modelscope"
)

// TestBuildChannelWithOutbounds_ModelScopeBindsImageEndpoint covers the real
// channel build path: the default ModelScope image endpoint must resolve to the
// ModelScope transformer so image requests never fall back to the OpenAI one.
func TestBuildChannelWithOutbounds_ModelScopeBindsImageEndpoint(t *testing.T) {
	t.Parallel()

	client := enttest.NewEntClient(t, "sqlite3", "file:modelscope_outbounds?mode=memory&_fk=0")
	t.Cleanup(func() { client.Close() })

	svc := NewChannelServiceForTest(client)

	built, err := svc.buildChannelWithOutbounds(&ent.Channel{
		ID:          1,
		Name:        "modelscope",
		Type:        channel.TypeModelscope,
		BaseURL:     "https://api-inference.modelscope.cn/v1",
		Credentials: objects.ChannelCredentials{APIKey: "test-key"},
	})
	require.NoError(t, err)

	imageOutbound := built.Outbounds[llm.APIFormatModelScopeImage.String()]
	require.IsType(t, &modelscope.OutboundTransformer{}, imageOutbound)

	// The chat endpoint stays on the same provider transformer, which keeps
	// pass-through enabled for chat because both sides use openai/chat_completions.
	chatOutbound := built.Outbounds[llm.APIFormatOpenAIChatCompletion.String()]
	require.Same(t, built.Outbound, chatOutbound)
}
