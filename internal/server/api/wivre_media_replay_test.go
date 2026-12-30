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

func mediaProvider(t *testing.T, reject string) (*httptest.Server, <-chan mediaFrame) {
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
			if reject != "" && (number == 2 || reject == "repeat" && number == 3) {
				if reject == "late" {
					if err := conn.WriteMessage(websocket.TextMessage, []byte(`{"type":"response.created","response":{"id":"resp_02","status":"in_progress","output":[]}}`)); err != nil {
						t.Error(err)
						return
					}
				}
				if err := conn.WriteMessage(websocket.TextMessage, []byte(`{"type":"error","error":{"type":"invalid_request_error","code":"previous_response_not_found","message":"missing"}}`)); err != nil {
					t.Error(err)
				}
				continue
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
	for _, scenario := range []string{"native", "codex", "text", "disabled", "explicit", "tool"} {
		t.Run(scenario, func(t *testing.T) {
			server, requests := mediaProvider(t, "")
			client, handlers, project := newResponsesIntegrationFixture(t, server.URL, func(c *ent.ChannelCreate) {
				if scenario == "codex" || scenario == "tool" {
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
			canShorten := scenario == "native" || scenario == "codex" || scenario == "tool"
			imagePath := "input.0.content.1.image_url"
			if scenario == "tool" {
				imagePath = "input.2.output.1.image_url"
			}
			if canShorten {
				turns++ // final negative control changes just one pixel
			} else if scenario != "text" {
				turns = 3
			}
			var lastConn int32
			for step := 1; step <= turns; step++ {
				pixel := 0
				if canShorten && step == turns {
					pixel = 1
				}
				if hasMedia && (step == 1 || pixel == 1) {
					imageItem := fmt.Sprintf(`{"type":"message","role":"user","content":[{"type":"input_text","text":"look"},{"type":"input_image","image_url":%q}]}`, images[pixel])
					if scenario == "tool" {
						imageItem = fmt.Sprintf(`{"type":"function_call_output","call_id":"call_shot","output":[{"type":"input_text","text":"screen"},{"type":"input_image","detail":"auto","image_url":%q}]}`, images[pixel])
						if step == 1 {
							history = append(history,
								`{"type":"message","role":"user","content":"inspect the view"}`,
								`{"type":"function_call","call_id":"call_shot","name":"screen","arguments":"{}"}`)
						}
					}
					if step == 1 {
						history = append(history, imageItem)
					} else if scenario == "tool" {
						history[2] = imageItem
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
				require.Equal(t, expectDelta, delta, "step %d, input count %d, bytes %d", step, gjson.GetBytes(received.data, "input.#").Int(), len(received.data))
				if delta {
					require.Equal(t, lastConn, received.conn)
					require.Equal(t, fmt.Sprintf("resp_%02d", step-1), previous)
					require.Equal(t, int64(1), gjson.GetBytes(received.data, "input.#").Int())
					require.Equal(t, fmt.Sprintf("next-%02d", step), gjson.GetBytes(received.data, "input.0.content.0.text").String())
				} else if hasMedia {
					actual := gjson.GetBytes(received.data, imagePath).String()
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

func TestWivreImplicitImagePrefixRecovery(t *testing.T) {
	image := mediaImagePair(t, 112)[0]
	first := fmt.Sprintf(`{"type":"message","role":"user","content":[{"type":"input_image","image_url":%q}]}`, image)
	begin := `{"type":"response.create","model":"synthetic-model","input":[`
	second := []byte(begin + first + "," + mediaAnswer(1) + `,{"type":"message","role":"user","content":"next"}]}`)
	for _, mode := range []string{"miss", "late", "repeat"} {
		t.Run(mode, func(t *testing.T) {
			server, requests := mediaProvider(t, mode)
			client, handlers, project := newResponsesIntegrationFixture(t, server.URL, func(c *ent.ChannelCreate) {
				c.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
				c.SetSettings(&objects.ChannelSettings{
					PreferResponsesWebSocket: true,
					ModelProtocols:           []objects.ModelProtocol{{Model: "synthetic-model", APIFormats: []string{"openai/responses-ws"}}},
				})
			})
			conn := responsesIntegrationDial(t, responsesIntegrationGateway(t, client, handlers, project))
			mediaTurn(t, conn, []byte(begin+first+`]}`), 1)
			initial := <-requests
			require.Greater(t, len(initial.data), 32000)
			if mode == "miss" {
				mediaTurn(t, conn, second, 3)
			} else {
				require.NoError(t, conn.SetReadDeadline(time.Now().Add(10*time.Second)))
				require.NoError(t, conn.WriteMessage(websocket.TextMessage, second))
				for {
					_, event, err := conn.ReadMessage()
					require.NoError(t, err)
					typ := gjson.GetBytes(event, "type").String()
					if typ == "error" || typ == "response.failed" {
						break
					}
					require.Equal(t, "response.created", typ)
				}
			}
			miss := <-requests
			require.Equal(t, initial.conn, miss.conn)
			require.Equal(t, "resp_01", gjson.GetBytes(miss.data, "previous_response_id").String())
			require.Equal(t, int64(1), gjson.GetBytes(miss.data, "input.#").Int())
			if mode != "late" {
				select {
				case full := <-requests:
					require.NotEqual(t, miss.conn, full.conn)
					require.False(t, gjson.GetBytes(full.data, "previous_response_id").Exists())
					require.Equal(t, int64(3), gjson.GetBytes(full.data, "input.#").Int())
					got := gjson.GetBytes(full.data, "input.0.content.0.image_url").String()
					require.Equal(t, sha256.Sum256([]byte(image)), sha256.Sum256([]byte(got)))
				default:
					t.Fatal("explicit prefix miss did not recover the original image")
				}
			}
			require.Empty(t, requests)
			ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
			want := 3
			if mode == "late" {
				want = 2
			}
			require.Eventually(t, func() bool {
				count, err := client.RequestExecution.Query().Count(ctx)
				return err == nil && count == want
			}, 5*time.Second, 20*time.Millisecond)
		})
	}
}
