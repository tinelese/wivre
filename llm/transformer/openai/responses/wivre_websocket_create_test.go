package responses

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestWivreLargeCreateEntry(t *testing.T) {
	for _, length := range []int{directCreateMinBytes - 1, directCreateMinBytes, directCreateMinBytes + 1} {
		for _, shape := range []struct{ head, tail string }{
			{`{"input":[{"type":"input_image","image_url":"data:image/png;base64,`, `","z":9007199254740993,"extra":[-0,1.2300,1e-400,2e+800,"a\nb"]}],"stream":true,"type":"other","background":false,"a":1,"a":2}`},
			{`{"input":"data:image/png;base64,`, `","client_metadata":{"k":"\u0000"},"x":null}`},
			{`{"input":"data:image/png;base64,`, `","z":-0.01e-4} true`},
			{`{"input":"data:image/png;base64,`, `","z":1e+}`},
			{`{"input":"data:image/png;base64,`, `","z":`},
			{`["data:image/png;base64,`, `",false]`},
			{`"data:image/png;base64,`, `"`},
		} {
			body := []byte(shape.head + strings.Repeat("W", length-len(shape.head)-len(shape.tail)) + shape.tail)
			initial := sha256.Sum256(body)
			expected, wantErr := decodeJSONValue(bytes.NewBuffer(body))
			want, object := expected.(map[string]any)
			actual, err := buildWebSocketCreatePayload(body)
			require.Equal(t, initial, sha256.Sum256(body))
			if wantErr != nil {
				require.Nil(t, actual)
				wrapped := fmt.Errorf("failed to decode responses request body: %w", wantErr)
				require.EqualError(t, err, wrapped.Error())
				require.IsType(t, wantErr, errors.Unwrap(err))
				continue
			}
			if !object {
				require.Nil(t, actual)
				require.EqualError(t, err, "expected a Responses request object")
				continue
			}
			require.NoError(t, err)
			clear(body)
			want["type"] = "response.create"
			delete(want, "stream")
			delete(want, "background")
			require.Equal(t, want, actual)
			wire, err := json.Marshal(actual)
			require.NoError(t, err)
			control, err := json.Marshal(want)
			require.NoError(t, err)
			require.Equal(t, sha256.Sum256(control), sha256.Sum256(wire))
		}
	}
}

func TestWivreLargeCreatePrefix(t *testing.T) {
	image := "data:image/png;base64," + strings.Repeat("A", directCreateMinBytes)
	create := func(n, more string) map[string]any {
		frame := fmt.Sprintf(`{"model":"m","input":[{"role":"user","content":[{"type":"input_image","image_url":%q}],"n":%s}%s]}`, image, n, more)
		payload, err := buildWebSocketCreatePayload([]byte(frame))
		require.NoError(t, err)
		return payload
	}
	first := create("9007199254740992", "")
	previous, _, err := fingerprintWebSocketInput(first["model"], first["input"].([]any), webSocketInput{})
	require.NoError(t, err)
	for _, n := range []string{"9007199254740993", "9007199254740992", "9007199254740992.0"} {
		next := create(n, `,{"role":"user","content":"more"}`)
		_, matched, err := fingerprintWebSocketInput(next["model"], next["input"].([]any), previous)
		require.NoError(t, err)
		require.Equal(t, n == "9007199254740992", matched)
	}
}

func TestWivreLargeCreateNumbers(t *testing.T) {
	data := strings.Repeat("WVRE", 256<<10)
	for _, ending := range []string{
		`"n":9007199254740993,"v":[-0,0.0100,1e+2600,2.0e-12,1e-2000,{"max":18446744073709551615,"k":null}]}`,
		`"n":1,"n":{"n":-0.00e-10},"INPUT":true,"input":[1,2,3],"in\u0070ut":[5,"x"]}`,
		`"input":[{"role":"user","content":"\uD800"}],"pending":false,"key":"\t\n🌊","tools":[]}`,
		"\"input\":[{\"role\":\"user\",\"text\":\"\xff\"}]}\n",
		`"input":[]} true`,
		`"input":[9e]}`,
		`"input":{"unknown":`,
	} {
		body := []byte(`{"image_url":"data:image/png;base64,` + data + `",` + ending)
		initial := sha256.Sum256(body)
		want, wantErr := decodeJSONValue(bytes.NewBuffer(body))
		got, err := decodeLargeCreate(body)
		require.Equal(t, initial, sha256.Sum256(body))
		require.Equal(t, wantErr == nil, err == nil, ending)
		if wantErr != nil {
			continue
		}
		clear(body)
		require.Equal(t, want, got, ending)
	}
}

func TestWivreLargeCreateProfile(t *testing.T) {
	out := os.Getenv("WIVRE_DECODE_REPORT")
	if out == "" {
		t.Skip("isolated payload timing")
	}
	type sample struct {
		Name      string
		Mode      string
		Bytes     int
		ElapsedNS int64
		Allocated uint64
	}
	var observed []sample
	for _, tc := range []struct {
		name   string
		images int
		size   int
		tools  int
	}{
		{"small", 1, 384 << 10, 5},
		{"screen", 1, 6 << 20, 140},
		{"history", 3, 6 << 20, 409},
		{"tools", 0, 0, 10000},
		{"mixed", 1, 1 << 20, 10000},
	} {
		var raw bytes.Buffer
		raw.WriteString(`{"model":"m","stream":true,"input":[{"role":"user","content":"hello"}`)
		r := rand.New(rand.NewSource(26007))
		for range tc.images {
			b := make([]byte, tc.size)
			_, _ = r.Read(b)
			fmt.Fprintf(&raw, `,{"type":"function_call_output","output":[{"type":"input_image","image_url":"data:image/png;base64,%s"}]}`, base64.StdEncoding.EncodeToString(b))
		}
		for i := range tc.tools {
			fmt.Fprintf(&raw, `,{"type":"function_call_output","call_id":"c%d","output":"answer-%d","metadata":{"raw":9007199254740993,"n":%d,"data":[true,null,"v",0.0100]}}`, i, i, i)
		}
		raw.WriteString(`]}`)
		body := raw.Bytes()
		want, err := decodeJSONValue(bytes.NewBuffer(body))
		require.NoError(t, err)
		got, err := decodeCreateBody(body)
		require.NoError(t, err)
		require.Equal(t, want, got)
		for range 5 {
			for _, mode := range []string{"stream", "selected", "selected", "stream"} {
				runtime.GC()
				var before, after runtime.MemStats
				runtime.ReadMemStats(&before)
				start := time.Now()
				var result any
				if mode == "stream" {
					result, err = decodeJSONValue(bytes.NewBuffer(body))
				} else {
					result, err = decodeCreateBody(body)
				}
				elapsed := time.Since(start)
				runtime.ReadMemStats(&after)
				require.NoError(t, err)
				runtime.KeepAlive(result)
				observed = append(observed, sample{tc.name, mode, len(body), elapsed.Nanoseconds(), after.TotalAlloc - before.TotalAlloc})
			}
		}
	}
	b, err := json.Marshal(observed)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(out, b, 0o600))
}
