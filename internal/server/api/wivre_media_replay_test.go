// Compare the same generated PNG and complete client conversation on two
// Wivre revisions. Use a real handler, SQLite, loopback provider and socket.
// Reports contain only counts, timings, digests and synthetic case labels.
package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"log/slog"
	"math/rand"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
)

type mediaListener struct {
	net.Listener
	wire atomic.Int64
}

type mediaConn struct {
	net.Conn
	listener *mediaListener
}

func (l *mediaListener) Accept() (net.Conn, error) {
	c, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	return &mediaConn{c, l}, nil
}

func (c *mediaConn) Read(p []byte) (int, error) {
	n, err := c.Conn.Read(p)
	c.listener.wire.Add(int64(n))
	return n, err
}

type mediaSample struct {
	Scenario    string
	Turn        int
	InputSHA    string
	InboundJSON int
	OutJSON     int
	OutTCP      int64
	Delta       bool
	FirstUS     int64
	CompleteUS  int64
	AllocBytes  uint64
}

type mediaFrame struct {
	conn int32
	data []byte
	wire int64
}

func mediaProvider(t *testing.T) (*httptest.Server, <-chan mediaFrame) {
	t.Helper()
	requests := make(chan mediaFrame, 2)
	var sockets, calls atomic.Int32
	var listener *mediaListener
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := (&websocket.Upgrader{EnableCompression: true}).Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		socket := sockets.Add(1)
		for {
			if conn.SetReadDeadline(time.Now().Add(time.Minute)) != nil {
				return
			}
			_, body, err := conn.ReadMessage()
			if err != nil {
				return
			}
			number := calls.Add(1)
			select {
			case requests <- mediaFrame{socket, body, listener.wire.Swap(0)}:
			default:
				t.Error("unexpected extra upstream request")
				return
			}
			id := fmt.Sprintf("resp_%02d", number)
			item := fmt.Sprintf("msg_%02d", number)
			output := mediaAnswer(int(number))
			for _, event := range []string{
				fmt.Sprintf(`{"type":"response.created","sequence_number":0,"response":{"id":%q,"object":"response","model":"synthetic-model","status":"in_progress","output":[]}}`, id),
				fmt.Sprintf(`{"type":"response.output_item.added","sequence_number":1,"output_index":0,"item":{"type":"message","id":%q,"status":"in_progress","role":"assistant","content":[]}}`, item),
				fmt.Sprintf(`{"type":"response.output_text.delta","sequence_number":2,"output_index":0,"content_index":0,"item_id":%q,"delta":"ok-%02d"}`, item, number),
				fmt.Sprintf(`{"type":"response.output_item.done","sequence_number":3,"output_index":0,"item":%s}`, output),
				fmt.Sprintf(`{"type":"response.completed","sequence_number":4,"response":{"id":%q,"object":"response","model":"synthetic-model","status":"completed","output":[%s],"usage":{"input_tokens":48,"output_tokens":12,"total_tokens":60}}}`, id, output),
			} {
				if err := conn.WriteMessage(websocket.TextMessage, []byte(event)); err != nil {
					t.Error(err)
					return
				}
			}
		}
	}))
	listener = &mediaListener{Listener: srv.Listener}
	srv.Listener = listener
	srv.Start()
	t.Cleanup(srv.Close)
	return srv, requests
}

func mediaAnswer(turn int) string {
	return fmt.Sprintf(`{"type":"message","id":"msg_%02d","role":"assistant","content":[{"type":"output_text","text":"ok-%02d"}]}`, turn, turn)
}

func mediaImagePair(t *testing.T, width int) []string {
	t.Helper()
	frame := image.NewRGBA(image.Rect(0, 0, width, width))
	_, err := rand.New(rand.NewSource(26001)).Read(frame.Pix)
	require.NoError(t, err)
	for i := 3; i < len(frame.Pix); i += 4 {
		frame.Pix[i] = 255
	}
	var urls []string
	for range 2 {
		var data bytes.Buffer
		require.NoError(t, png.Encode(&data, frame))
		urls = append(urls, "data:image/png;base64,"+base64.StdEncoding.EncodeToString(data.Bytes()))
		frame.Pix[0] ^= 1
	}
	return urls
}

func mediaTurn(t *testing.T, conn *websocket.Conn, body []byte, index int) (time.Duration, time.Duration) {
	t.Helper()
	require.NoError(t, conn.SetReadDeadline(time.Now().Add(time.Minute)))
	start := time.Now()
	require.NoError(t, conn.WriteMessage(websocket.TextMessage, body))
	var first time.Duration
	for {
		_, event, err := conn.ReadMessage()
		require.NoError(t, err)
		elapsed := time.Since(start)
		switch gjson.GetBytes(event, "type").String() {
		case "response.output_text.delta":
			if first == 0 && gjson.GetBytes(event, "delta").String() != "" {
				first = elapsed
			}
		case "response.completed":
			require.Positive(t, first)
			require.Equal(t, fmt.Sprintf("resp_%02d", index), gjson.GetBytes(event, "response.id").String())
			require.Equal(t, fmt.Sprintf("ok-%02d", index), gjson.GetBytes(event, "response.output.0.content.0.text").String())
			return first, elapsed
		case "response.incomplete", "response.failed", "response.cancelled", "error":
			t.Fatalf("unexpected terminal event on media turn %d (%s)", index, gjson.GetBytes(event, "error.code"))
		}
	}
}

func TestWivreMediaReplay(t *testing.T) {
	report := os.Getenv("WIVRE_MEDIA_REPORT")
	baseline := report != "" && os.Getenv("WIVRE_REPLAY_BASELINE") == "beta25"
	size, rounds := 112, 3
	if report != "" {
		size, rounds = 384, 25
	}
	images := mediaImagePair(t, size)
	var samples []mediaSample
	for _, scenario := range []string{"native", "codex", "text", "disabled", "explicit"} {
		t.Run(scenario, func(t *testing.T) {
			if report != "" && !baseline {
				previous := slog.Default()
				slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelDebug})))
				t.Cleanup(func() { slog.SetDefault(previous) })
			}
			server, requests := mediaProvider(t)
			client, handlers, project := newResponsesIntegrationFixture(t, server.URL, func(c *ent.ChannelCreate) {
				if scenario == "codex" {
					c.SetType(channel.TypeCodex)
				}
				c.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
				c.SetSettings(&objects.ChannelSettings{
					PreferResponsesWebSocket: scenario != "disabled",
					ModelProtocols:           []objects.ModelProtocol{{Model: "synthetic-model", APIFormats: []string{"openai/responses-ws"}}},
				})
			})
			ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
			gateway := responsesIntegrationGateway(t, client, handlers, project)
			conn := responsesIntegrationDial(t, gateway)
			turns := rounds
			history := []string{}
			hasMedia := scenario != "text"
			canShorten := scenario == "native" || scenario == "codex"
			if canShorten {
				turns++ // final negative control changes just one pixel
			} else if scenario != "text" {
				turns = 3
			}
			var lastConn int32
			var firstFrame []byte
			for step := 1; step <= turns; step++ {
				pixel := 0
				if canShorten && step == turns {
					pixel = 1
				}
				if hasMedia && (step == 1 || pixel == 1) {
					imageItem := fmt.Sprintf(`{"type":"message","role":"user","content":[{"type":"input_text","text":"look"},{"type":"input_image","image_url":%q}]}`, images[pixel])
					if step == 1 {
						history = append(history, imageItem)
					} else {
						history[0] = imageItem
					}
				} else if step == 1 {
					history = append(history, `{"type":"message","role":"user","content":[{"type":"input_text","text":"look"}]}`)
				}
				extra := ""
				if step > 1 {
					next := fmt.Sprintf(`{"type":"message","role":"user","content":[{"type":"input_text","text":"next-%02d"}]}`, step)
					if scenario == "explicit" {
						extra = fmt.Sprintf(`"previous_response_id":"resp_%02d",`, step-1)
						history = []string{next}
					} else {
						history = append(history, mediaAnswer(step-1), next)
					}
				}
				body := []byte(`{"type":"response.create","model":"synthetic-model",` + extra + `"input":[` + strings.Join(history, ",") + `]}`)
				var before, after runtime.MemStats
				if report != "" {
					runtime.ReadMemStats(&before)
				}
				first, total := mediaTurn(t, conn, body, step)
				if report != "" {
					runtime.ReadMemStats(&after)
				}
				received := <-requests
				previous := gjson.GetBytes(received.data, "previous_response_id").String()
				delta := previous != ""
				expectDelta := step > 1 && (scenario == "explicit" || (!baseline && canShorten && pixel == 0))
				if step == 1 {
					firstFrame = received.data
				}
				if expectDelta != delta {
					// Report key names and equality only, never account, user or prompt values.
					var changed, fields []string
					gjson.ParseBytes(received.data).ForEach(func(key, value gjson.Result) bool {
						if key.Str != "input" && value.Raw != gjson.GetBytes(firstFrame, key.Str).Raw {
							changed = append(changed, key.Str)
						}
						return true
					})
					for _, query := range []string{"input.1", "input.1.content.0"} {
						gjson.GetBytes(received.data, query).ForEach(func(key, _ gjson.Result) bool {
							fields = append(fields, key.Str)
							return true
						})
					}
					t.Logf("Replay difference case=%s opts=%v item0Same=%t assistantFields=%v", scenario, changed,
						gjson.GetBytes(received.data, "input.0").Raw == gjson.GetBytes(firstFrame, "input.0").Raw, fields)
					check := gjson.GetBytes(received.data, "input.1")
					t.Logf("Replay difference case=%s step=%d conn=%d previous=%d items=%d message=%t hasID=%t text=%t",
						scenario, step, received.conn, lastConn, gjson.GetBytes(received.data, "input.#").Int(),
						check.Get("type").String() == "message", check.Get("id").Exists(), check.Get("content.0.text").Exists())
				}
				require.Equal(t, expectDelta, delta, "step %d, input count %d, bytes %d", step, gjson.GetBytes(received.data, "input.#").Int(), len(received.data))
				if delta {
					require.Equal(t, lastConn, received.conn)
					require.Equal(t, fmt.Sprintf("resp_%02d", step-1), previous)
					require.Equal(t, int64(1), gjson.GetBytes(received.data, "input.#").Int())
					require.Equal(t, fmt.Sprintf("next-%02d", step), gjson.GetBytes(received.data, "input.0.content.0.text").String())
				} else if hasMedia {
					actual := gjson.GetBytes(received.data, "input.0.content.1.image_url").String()
					require.Equal(t, sha256.Sum256([]byte(images[pixel])), sha256.Sum256([]byte(actual)))
				}
				lastConn = received.conn
				samples = append(samples, mediaSample{
					Scenario: scenario, Turn: step, InputSHA: fmt.Sprintf("%x", sha256.Sum256(body)), InboundJSON: len(body),
					OutJSON: len(received.data), OutTCP: received.wire, Delta: delta, FirstUS: first.Microseconds(),
					CompleteUS: total.Microseconds(), AllocBytes: after.TotalAlloc - before.TotalAlloc,
				})
			}
			require.Eventually(t, func() bool {
				count, err := client.RequestExecution.Query().Count(ctx)
				return err == nil && count == turns
			}, 5*time.Second, 20*time.Millisecond)
			require.Empty(t, requests)
		})
	}
	if report != "" && !t.Failed() {
		result, err := json.MarshalIndent(samples, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(report, result, 0o600))
	}
}
