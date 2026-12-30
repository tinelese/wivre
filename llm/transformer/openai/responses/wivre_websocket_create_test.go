package responses

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"encoding/json/jsontext"
	jsonv2 "encoding/json/v2"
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

// Use the same token representation as Decoder.UseNumber. Parsing the
// caller's bytes directly avoids the streaming decoder's staging buffer.
var createNumbers = jsonv2.WithUnmarshalers(jsonv2.UnmarshalFromFunc(func(d *jsontext.Decoder, value *any) error {
	if d.PeekKind() != '0' {
		return errors.ErrUnsupported
	}
	token, err := d.ReadToken()
	if err != nil {
		return err
	}
	*value = json.Number(token.String())
	return nil
}))

func decodeLargeCreate(body []byte) (any, error) {
	var decoded any
	err := jsonv2.Unmarshal(body, &decoded, json.DefaultOptionsV1(), createNumbers)
	return decoded, err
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
		got, err := decodeLargeCreate(body)
		require.NoError(t, err)
		require.Equal(t, want, got)
		for range 5 {
			for _, mode := range []string{"stream", "slice", "slice", "stream"} {
				runtime.GC()
				var before, after runtime.MemStats
				runtime.ReadMemStats(&before)
				start := time.Now()
				var result any
				if mode == "stream" {
					result, err = decodeJSONValue(bytes.NewBuffer(body))
				} else {
					result, err = decodeLargeCreate(body)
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
