package anthropic

import (
	"github.com/tinelese/wivre/llm/pipeline"
	"github.com/tinelese/wivre/llm/transformer"
	"github.com/tinelese/wivre/llm/vertex"
)

// VertexTransformer implements the transformer for Anthropic Claude models on Google Vertex AI.
// It embeds an OutboundTransformer and implements CustomizeExecutor for Vertex AI integration.
type VertexTransformer struct {
	transformer.Outbound

	executor *vertex.Executor
}

func (t *VertexTransformer) CustomizeExecutor(defaultExecutor pipeline.Executor) pipeline.Executor {
	return t.executor
}

// Ensure VertexTransformer implements the ChannelCustomizedExecutor interface.
var _ pipeline.ChannelCustomizedExecutor = (*VertexTransformer)(nil)
