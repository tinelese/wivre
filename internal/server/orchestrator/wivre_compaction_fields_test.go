package orchestrator

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWivreCompactionEnvelopeKeepsEscapedCheckpoint(t *testing.T) {
	base := `{"model":"test","client_metadata":{"thread_id":"w"},"input":[{"type":"message","content":"` + strings.Repeat("x", 65536) + `"}`
	ref, thread, model, err := parseRemoteCompactionRequest([]byte(base + `]}`))
	require.NoError(t, err)
	require.Nil(t, ref)
	require.Equal(t, "w", thread)
	require.Equal(t, "test", model)
	ref, _, _, err = parseRemoteCompactionRequest([]byte(base + `,{"type":"\u0063ompaction","id":"checkpoint"}]}`))
	require.NoError(t, err)
	require.NotNil(t, ref)
	require.Equal(t, "checkpoint", ref.ID)
	require.Equal(t, 1, ref.Index)
	for _, invalid := range []string{base, `{"input":42}`, `{"input":{"type":"message"}}`} {
		_, _, _, err := parseRemoteCompactionRequest([]byte(invalid))
		require.Error(t, err)
	}
}

func TestWivreToolDeclarationPaths(t *testing.T) {
	for _, name := range []string{"additional_tools", `\u0061dditional_tools`} {
		body := []byte(`{"tools":[],"input":[{"type":"message"},{"type":"` + name + `","tools":[]}]}`)
		require.Equal(t, []string{"tools", "input.1.tools"}, responsesAgentToolPaths(body))
	}
	require.Equal(t, []string{"tools"}, responsesAgentToolPaths([]byte(`{"input":[{"content":"additional_tools"}]}`)))
}
