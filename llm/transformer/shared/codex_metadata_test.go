package shared

import (
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCodexMetadataAcrossLargeInputs(t *testing.T) {
	header := http.Header{}
	header.Set("Session-Id", "header")
	image := strings.Repeat("b64+", 32<<10)
	input := `{"input":"` + image + `"`
	require.False(t, mayHaveClientMetadata([]byte(input+`}`)))
	require.Equal(t, "header", ReadCodexRequestMetadata(header, []byte(input+`}`)).SessionID)
	for _, key := range []string{"client_metadata", "ClIeNt_METADATA", `\u0063lient_metadata`} {
		body := []byte(input + `,"` + key + `":{"thread_id":"body","session_id":"other"}}`)
		got := ReadCodexRequestMetadata(header, body)
		require.Equal(t, "body", got.ThreadID, key)
		require.Equal(t, "header", got.SessionID, key)
	}
}
