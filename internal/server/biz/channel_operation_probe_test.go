package biz

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"image"
	"image/png"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
	"github.com/tinelese/wivre/llm/transformer/openai"
	"github.com/tinelese/wivre/llm/transformer/openai/decisions"
)

// Exercise the actual wire encoders and decoders without constructing a client.
func operationFixture(t *testing.T, kind string) (transformer.Outbound, *httpclient.Request) {
	t.Helper()
	const base = "https://fixture.invalid/v1"
	probe := newOperationProbe(kind, "sample")
	require.NotNil(t, probe)
	require.NotNil(t, probe.Stream)
	require.False(t, *probe.Stream)
	require.Equal(t, "openai/"+kind, probe.APIFormat.String())
	out, err := openai.NewOutboundTransformer(base, "fixture")
	require.NoError(t, err)
	if kind == "decisions" {
		out, err = decisions.NewOutboundTransformerWithKey(base, "fixture")
		require.NoError(t, err)
	}
	wire, err := out.TransformRequest(t.Context(), probe)
	require.NoError(t, err)
	require.Equal(t, http.MethodPost, wire.Method)
	require.Equal(t, probe.APIFormat.String(), wire.APIFormat)
	require.Less(t, len(wire.Body), 20<<10)
	return out, wire
}

func TestChannelOperationProbeRoundTrip(t *testing.T) {
	var variation bytes.Buffer
	require.NoError(t, png.Encode(&variation, image.NewGray(image.Rect(0, 0, 256, 256))))
	wav := probeSilentWAV()
	for i := 44; i < len(wav); i += 4 {
		wav[i] = 32
	}
	for _, tc := range []struct {
		kind, path, body string
	}{
		{"embeddings", "embeddings", `{"object":"list","data":[{"index":0,"object":"embedding","embedding":[0,0.125,-0.5]}]}`},
		{"moderations", "moderations", `{"results":[{"flagged":false,"categories":{"hate":false},"category_scores":{"hate":0}}]}`},
		{"image_variation", "images/variations", `{"data":[{"b64_json":"` + base64.StdEncoding.EncodeToString(variation.Bytes()) + `"}]}`},
		{"audio_speech", "audio/speech", string(wav)},
		{"audio_transcriptions", "audio/transcriptions", `{"task":"transcribe","duration":0.5,"text":""}`},
		{"audio_translations", "audio/translations", `{"task":"translate","duration":0.5,"text":""}`},
		{"decisions", "decisions", `{"answers":[{"type":"predicate","probability":0.98}]}`},
		{"video", "videos", `{"object":"video","id":"video_123","status":"queued"}`},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			out, wire := operationFixture(t, tc.kind)
			require.Equal(t, "https://fixture.invalid/v1/"+tc.path, wire.URL)
			contentType := "application/json"
			status := http.StatusOK
			switch tc.kind {
			case "image_variation":
				require.Contains(t, string(wire.Body), "image/png")
				require.Contains(t, string(wire.Body), "b64_json")
				require.NotContains(t, string(wire.Body), `name="prompt"`)
			case "audio_speech":
				contentType = "audio/wav"
				require.JSONEq(t, `{"model":"sample","input":"Hi","voice":"alloy","response_format":"wav"}`, string(wire.Body))
			case "audio_transcriptions", "audio_translations":
				require.True(t, bytes.Contains(wire.Body, probeSilentWAV()))
				require.Contains(t, string(wire.Body), "verbose_json")
			case "video":
				status = http.StatusAccepted
				require.JSONEq(t, `{"model":"sample","prompt":"A blue dot moves right on a white background.","seconds":"4","size":"1280x720"}`, string(wire.Body))
			}
			resp := &httpclient.Response{StatusCode: status, Request: wire, Headers: http.Header{"Content-Type": {contentType}}, Body: []byte(tc.body)}
			answer, err := out.TransformResponse(t.Context(), resp)
			require.NoError(t, err)
			ok, reason := validOperationResponse(tc.kind, answer, resp)
			if tc.kind == "video" {
				require.False(t, ok)
				require.Equal(t, "accepted", reason)
			} else {
				require.True(t, ok, reason)
				require.Empty(t, reason)
			}
			resp.StatusCode = http.StatusBadGateway
			ok, _ = validOperationResponse(tc.kind, answer, resp)
			require.False(t, ok)
		})
	}
}

func TestChannelOperationProbeRejectsInconclusiveReplies(t *testing.T) {
	require.Nil(t, newOperationProbe("chat", "sample"))
	require.Nil(t, newOperationProbe("video", " "))
	ok, reason := validOperationResponse("chat", nil, nil)
	require.False(t, ok)
	require.Equal(t, "unsupported", reason)
	upload := newOperationProbe("image_variation", "sample").Image.Images[0]
	for kind, invalid := range map[string][]string{
		"embeddings": {
			`{"object":"list","data":[{"object":"embedding","index":0,"embedding":[]}]}`,
			`{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.2,null]}]}`,
			`{"object":"list","data":[{"object":"embedding","embedding":[1]}]}`,
			`{"object":"list","data":[{"object":"embedding","index":0,"embedding":[1]}],"error":"rejected"}`,
		},
		"moderations": {
			`{"results":[{}]}`,
			`{"results":[{"categories":{"hate":false},"category_scores":{"hate":0}}]}`,
			`{"results":[{"flagged":false,"categories":{"hate":false},"category_scores":{"hate":1.1}}]}`,
		},
		"image_variation": {
			`{"data":[{"url":"https://fixture.invalid/image"}]}`,
			`{"data":[{"b64_json":"` + base64.StdEncoding.EncodeToString(upload) + `"}]}`,
			`{"data":[{"b64_json":"` + base64.StdEncoding.EncodeToString(upload[:32]) + `"}]}`,
		},
		"audio_speech":         {string(probeSilentWAV()), "RIFFjunkWAVE"},
		"audio_transcriptions": {`{"text":"echo"}`, `{"task":"translate","duration":0.5,"text":""}`},
		"audio_translations":   {`{"task":"translate","duration":0.5}`, `{"task":"translate","duration":10,"text":""}`},
		"decisions": {
			`{"answers":[{"type":"refusal"}]}`,
			`{"answers":[{"type":"predicate"}]}`,
			`{"answers":[{"type":"predicate","probability":-1}]}`,
		},
		"video": {
			`{"id":"chat_abc","status":"completed"}`,
			`{"id":"video_abc","object":"video"}`,
			`{"id":"video_abc","object":"video","status":"failed"}`,
			`{"id":"video_abc","object":"video","status":"queued","error":{"code":"failed"}}`,
		},
	} {
		t.Run(kind, func(t *testing.T) {
			out, wire := operationFixture(t, kind)
			ok, reason := validOperationResponse(kind, nil, nil)
			require.False(t, ok)
			require.Equal(t, "unexpected", reason)
			for _, body := range append(invalid, `{"id":"chat","choices":[{"message":{"content":"ok"}}]}`, `{"model":"sample"}`, "<html>login</html>") {
				resp := &httpclient.Response{StatusCode: 200, Request: wire, Body: []byte(body)}
				answer, _ := out.TransformResponse(t.Context(), resp)
				ok, reason := validOperationResponse(kind, answer, resp)
				require.False(t, ok)
				require.Equal(t, "unexpected", reason)
			}
		})
	}
}

func TestChannelOperationProbeAudioBounds(t *testing.T) {
	wav := probeSilentWAV()
	wav[44] = 32
	binary.LittleEndian.PutUint32(wav[4:], 0xffffffff)
	binary.LittleEndian.PutUint32(wav[40:], 0xffffffff)
	require.True(t, validProbeSpeechWAV(wav))
	binary.LittleEndian.PutUint32(wav[40:], uint32(len(wav)))
	require.False(t, validProbeSpeechWAV(wav))
	binary.LittleEndian.PutUint32(wav[16:], 0xffffffff)
	require.False(t, validProbeSpeechWAV(wav))
	huge := make([]byte, operationProbeResponseLimit("audio_speech")+1)
	ok, reason := validOperationResponse("audio_speech", &llm.Response{Speech: &llm.SpeechResponse{Audio: huge}}, &httpclient.Response{StatusCode: 200, Body: huge})
	require.False(t, ok)
	require.Equal(t, "unexpected", reason)
}
