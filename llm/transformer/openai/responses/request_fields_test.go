package responses

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRequestFieldViewsMatchJSON(t *testing.T) {
	padding := strings.Repeat("X", minInlineImage)
	for _, tail := range []string{
		` "model" : "one", "in\u0070ut" : [ { "number" : 9007199254740993 } ], "a\tb" : null } `,
		`"input":[1],"input":[2]}`,
		`"input":[{"type":"message","type":"tool"}]}`,
		`"input":"\ud800"}`,
		`"input":[ }`,
		`"input":[]} null`,
		`"input":null`,
	} {
		body := []byte(` {"padding":"` + padding + `",` + tail)
		original := bytes.Clone(body)
		var want map[string]json.RawMessage
		err := json.Unmarshal(body, &want)
		got, actual := ReadRequestFields(body)
		require.Equal(t, err == nil, actual == nil, tail)
		if err == nil {
			require.Equal(t, want, got, tail)
		}
		require.Equal(t, original, body)
	}

	body := []byte(`{"model":"one","input":["` + padding + `"]}`)
	fields, ok := requestFieldViews(body)
	require.True(t, ok)
	input := fields["input"]
	require.Same(t, &body[bytes.IndexByte(body, '[')], &input[0])
	require.Equal(t, len(input), cap(input))
}

func TestRequestFragmentsOnlyRetainSelectedFields(t *testing.T) {
	image := strings.Repeat("A", minInlineImage)
	body := []byte(`{"input":[{"type":"message","text":"` + image + `"},{"type":"future","value":9007199254740993}],"client_metadata":{"thread_id":"sample"}}`)
	require.Empty(t, parseRawRequestFragments(body, false).InputItems)
	raw := parseRawRequestFragments(body, true)
	selected := selectRawRequestFields(raw.Fields, rawCreateRequestFields)
	fragments := buildRawOnlyInputFragments(Input{Items: []Item{{Type: "message"}, {Type: "future"}}}, raw.InputItems)
	clear(body)
	require.JSONEq(t, `{"thread_id":"sample"}`, string(selected["client_metadata"]))
	require.Len(t, fragments, 1)
	require.Equal(t, 1, fragments[0].OriginalIndex)
	require.Equal(t, `{"type":"future","value":9007199254740993}`, string(fragments[0].Raw))
	folded := parseRawRequestFragments([]byte(`{"input":[1],"INPUT":[2],"TOOLS":[3],"TOOL_CHOICE":"auto"}`), true)
	require.Equal(t, "2", string(folded.InputItems[0]))
	require.Equal(t, "3", string(folded.Tools[0]))
	require.Equal(t, `"auto"`, string(folded.ToolChoice))
}
