// Compare the same generated PNG and complete client conversation on two
// Wivre revisions. Use a real handler, SQLite, loopback provider and socket.
// Reports contain only counts, timings, digests and synthetic case labels.
package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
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

	entsql "entgo.io/ent/dialect/sql"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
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
	ClientTCP   int64  `json:",omitempty"`
	LogicalSHA  string `json:",omitempty"`
	UpstreamSHA string `json:",omitempty"`
	ReturnedSHA string `json:",omitempty"`
}

type mediaFrame struct {
	conn int32
	data []byte
	wire int64
}

func mediaProvider(t *testing.T, reject string, loopLength ...int) (*httptest.Server, <-chan mediaFrame) {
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
			stale := reject == "after-chain" && number > 12 && gjson.GetBytes(body, "previous_response_id").Exists()
			if stale || (reject != "" && reject != "after-chain" && (number == 2 || reject == "repeat" && number == 3)) {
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
			events := []string{
				fmt.Sprintf(`{"type":"response.created","sequence_number":0,"response":{"id":%q,"object":"response","model":"synthetic-model","status":"in_progress","output":[]}}`, id),
				fmt.Sprintf(`{"type":"response.output_item.added","sequence_number":1,"output_index":0,"item":{"type":"message","id":%q,"status":"in_progress","role":"assistant","content":[]}}`, item),
				fmt.Sprintf(`{"type":"response.output_text.delta","sequence_number":2,"output_index":0,"content_index":0,"item_id":%q,"delta":"ok-%02d"}`, item, number),
				fmt.Sprintf(`{"type":"response.output_item.done","sequence_number":3,"output_index":0,"item":%s}`, output),
			}
			if len(loopLength) != 0 && needsScreenTool(int(number), loopLength[0]) {
				call := mediaToolCall(int(number))
				events = append(events,
					fmt.Sprintf(`{"type":"response.output_item.added","sequence_number":4,"output_index":1,"item":%s}`, call),
					fmt.Sprintf(`{"type":"response.output_item.done","sequence_number":5,"output_index":1,"item":%s}`, call))
				output += "," + call
			}
			events = append(events, fmt.Sprintf(`{"type":"response.completed","sequence_number":%d,"response":{"id":%q,"object":"response","model":"synthetic-model","status":"completed","output":[%s],"usage":{"input_tokens":48,"output_tokens":12,"total_tokens":60}}}`, len(events), id, output))
			for _, event := range events {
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

func needsScreenTool(turn, limit int) bool {
	return turn != limit/3 && turn != 2*limit/3 && turn != limit
}

func mediaToolCall(turn int) string {
	return fmt.Sprintf(`{"type":"function_call","call_id":"call_%d","name":"screen","arguments":"{}"}`, turn)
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

// Count the actual bytes, including handshake headers, masking and control
// frames. No compression, proxies or provider credentials in this fixture.
type mediaSender struct {
	net.Conn
	count *atomic.Int64
}

func (s *mediaSender) Write(p []byte) (int, error) {
	n, err := s.Conn.Write(p)
	s.count.Add(int64(n))
	return n, err
}

func mediaDial(t *testing.T, server *httptest.Server, counter *atomic.Int64) *websocket.Conn {
	t.Helper()
	dialer := websocket.Dialer{NetDialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
		conn, err := (&net.Dialer{}).DialContext(ctx, network, address)
		if err != nil {
			return nil, err
		}
		return &mediaSender{conn, counter}, nil
	}}
	conn, resp, err := dialer.DialContext(t.Context(), "ws"+strings.TrimPrefix(server.URL, "http")+"/v1/responses", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusSwitchingProtocols, resp.StatusCode)
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}

// The hosted Linux job exports CLK_TCK with each paired run. Count process
// user and system time from before the first client frame until the database
// has finished accounting. Exclude the subsequent offline readback.
func mediaCPUTicks(t *testing.T) int64 {
	t.Helper()
	stat, err := os.ReadFile("/proc/self/stat")
	require.NoError(t, err)
	fields := strings.Fields(string(stat[bytes.LastIndexByte(stat, ')')+1:]))
	require.GreaterOrEqual(t, len(fields), 13)
	var user, system int64
	_, err = fmt.Sscan(fields[11], &user)
	require.NoError(t, err)
	_, err = fmt.Sscan(fields[12], &system)
	require.NoError(t, err)
	return user + system
}

func mediaDigest(t *testing.T, body []byte) string {
	t.Helper()
	var value any
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.UseNumber()
	require.NoError(t, decoder.Decode(&value))
	require.ErrorIs(t, decoder.Decode(new(any)), io.EOF)
	ordered, err := json.Marshal(value)
	require.NoError(t, err)
	return fmt.Sprintf("%x", sha256.Sum256(ordered))
}

func mediaTurn(t *testing.T, conn *websocket.Conn, body []byte, index int) (time.Duration, time.Duration, []byte) {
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
			return first, elapsed, event
		case "response.incomplete", "response.failed", "response.cancelled", "error":
			t.Fatalf("unexpected terminal event on media turn %d (%s)", index, gjson.GetBytes(event, "error.code"))
		}
	}
}

// Match first-run setup. Omitting the installation key silently disables
// history archival on both builds and changes the predecessor lookup path.
// This synthetic value is local to the disposable SQLite fixture.
func setupMediaHistory(t *testing.T, client *ent.Client, handlers *OpenAIHandlers) {
	t.Helper()
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	storage := client.DataStorage.Create().SetName("primary").SetDescription("loop").
		SetPrimary(true).SetType("database").SetSettings(&objects.DataStorageSettings{}).SaveX(ctx)
	require.NoError(t, handlers.SystemService.SetDefaultDataStorageID(ctx, storage.ID))
	require.NoError(t, handlers.SystemService.SetSecretKey(ctx, "wivre-history-replay-fixture"))
}

func mediaHistoryInventory(t *testing.T, db *sql.DB) map[string]int64 {
	t.Helper()
	rows, err := db.Query(`SELECT substr(key, instr(key, ':')+1), length(value)
		FROM systems WHERE key GLOB 'conversation_history_v1:*'`)
	require.NoError(t, err)
	defer rows.Close()
	counts := make(map[string]int64)
	for rows.Next() {
		var name string
		var size int64
		require.NoError(t, rows.Scan(&name, &size))
		parts := strings.Split(name, ":")
		require.Len(t, parts, 4)
		counts[parts[2]]++
		counts["encodedBytes"] += size
		counts[parts[2]+"Bytes"] += size
	}
	require.NoError(t, rows.Err())
	return counts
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
			setupMediaHistory(t, client, handlers)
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
			} else if scenario == "disabled" {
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
				first, total, _ := mediaTurn(t, conn, body, step)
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
			archive := mediaHistoryInventory(t, client.Driver().(*entsql.Driver).DB())
			require.Equal(t, int64(turns), archive["response"], "%s history inventory: %v", scenario, archive)
			require.Equal(t, int64(turns), archive["wire"], "%s wire inventory: %v", scenario, archive)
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

// Three user messages, 409 tool results, and three inline PNGs across
// 412 sequential requests. The user-visible answer and every new tool
// result are checked on both builds. This is a synthetic, local workload.
func TestWivreMediaLoop(t *testing.T) {
	report := os.Getenv("WIVRE_LOOP_REPORT")
	baseline := report != "" && os.Getenv("WIVRE_REPLAY_BASELINE") == "beta25"
	size, rounds := 112, 9
	if report != "" {
		size, rounds = 384, 412
	}
	// Test a second scale without changing the normal, shorter matched run.
	// Each capture is ~8.12 MB of Base64. Tool output also grows as a real
	// coding loop runs. Generate the same deterministic bytes in both builds.
	volume := os.Getenv("WIVRE_LOOP_SCALE")
	if volume != "" {
		require.NotEmpty(t, report)
		switch volume {
		case "screen":
			size = 1424
		case "probe":
			size, rounds = 1424, 9
		default:
			t.Fatalf("unknown scale %q", volume)
		}
	}
	images := mediaImagePair(t, size)
	server, requests := mediaProvider(t, "", rounds)
	client, handlers, project := newResponsesIntegrationFixture(t, server.URL, func(c *ent.ChannelCreate) {
		c.SetType(channel.TypeCodex)
		c.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
		c.SetSettings(&objects.ChannelSettings{
			PreferResponsesWebSocket: true,
			ModelProtocols:           []objects.ModelProtocol{{Model: "synthetic-model", APIFormats: []string{"openai/responses-ws"}}},
		})
	})
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	setupMediaHistory(t, client, handlers)
	gateway := responsesIntegrationGateway(t, client, handlers, project)
	clientMode := os.Getenv("WIVRE_LOOP_CLIENT")
	var conn *websocket.Conn
	var clientBytes atomic.Int64
	if clientMode != "" {
		require.NotEmpty(t, volume)
		require.Contains(t, []string{"complete", "continued"}, clientMode)
		require.False(t, baseline)
	}
	if volume != "" {
		conn = mediaDial(t, gateway, &clientBytes)
	} else {
		conn = responsesIntegrationDial(t, gateway)
	}
	db := client.Driver().(*entsql.Driver).DB()
	startBytes := mediaLoopPages(t, db)
	var samples []mediaSample
	var history []string
	var socket int32
	users, screenshots := 0, 0
	var imageBytes, totalImageBytes int64
	toolData := rand.New(rand.NewSource(26002))
	intent := sha256.New()
	var lastID string
	var cpuTicks int64
	if volume != "" {
		cpuTicks = mediaCPUTicks(t)
	}
	for step := 1; step <= rounds; step++ {
		previousItems := len(history)
		if step > 1 {
			history = append(history, mediaAnswer(step-1))
		}
		next := fmt.Sprintf("next-%03d", step)
		tool := step > 1 && needsScreenTool(step-1, rounds)
		capture := step == 2 || step == rounds/3+2 || step == 2*rounds/3+2
		var image string
		if tool {
			if volume != "" {
				var raw [1365]byte
				_, err := toolData.Read(raw[:])
				require.NoError(t, err)
				next += " " + base64.RawURLEncoding.EncodeToString(raw[:])
			}
			result := fmt.Sprintf("%q", next)
			if capture {
				image = images[screenshots%len(images)]
				imageBytes += int64(len(image))
				result = fmt.Sprintf(`[{"type":"input_text","text":%q},{"type":"input_image","detail":"auto","image_url":%q}]`, next, image)
				screenshots++
			}
			history = append(history, mediaToolCall(step-1),
				fmt.Sprintf(`{"type":"function_call_output","call_id":"call_%d","output":%s}`, step-1, result))
		} else {
			users++
			history = append(history, fmt.Sprintf(`{"type":"message","role":"user","content":[{"type":"input_text","text":%q}]}`, next))
		}
		// Both paths send two complete inputs before the first eligible
		// optimization. The upstream must see exactly the same 410 deltas.
		input, previousField := history, ""
		if clientMode == "continued" && step > 2 {
			input = history[len(history)-1:]
			previousField = fmt.Sprintf(`"previous_response_id":%q,`, lastID)
			if capture {
				totalImageBytes += int64(len(image))
			}
		} else {
			totalImageBytes += imageBytes
		}
		if clientMode != "" {
			for _, item := range history[previousItems:] {
				_, _ = io.WriteString(intent, item)
				_, _ = io.WriteString(intent, "\n")
			}
		}
		turn := fmt.Sprintf("turn-%d", step)
		meta := fmt.Sprintf(`{"session_id":"demo","thread_id":"demo-thread","window_id":"demo-thread:0","turn_id":%q,"request_kind":"turn"}`, turn)
		body := []byte(fmt.Sprintf(`{"type":"response.create","model":"synthetic-model",%s"client_metadata":{"session_id":"demo","thread_id":"demo-thread","turn_id":%q,"x-codex-turn-metadata":%q},"tools":[{"type":"function","name":"screen","parameters":{"type":"object","properties":{}}}],"input":[%s]}`,
			previousField, turn, meta, strings.Join(input, ",")))
		var before, after runtime.MemStats
		if report != "" {
			runtime.ReadMemStats(&before)
		}
		first, total, event := mediaTurn(t, conn, body, step)
		if report != "" {
			runtime.ReadMemStats(&after)
		}
		got := <-requests
		lastID = gjson.GetBytes(event, "response.id").String()
		if step == 1 {
			socket = got.conn
		}
		previous := gjson.GetBytes(got.data, "previous_response_id").String()
		items := gjson.GetBytes(got.data, "input").Array()
		require.NotEmpty(t, items)
		require.Equal(t, turn, gjson.GetBytes(got.data, "client_metadata.turn_id").String())
		require.Equal(t, meta, gjson.GetBytes(got.data, "client_metadata.x-codex-turn-metadata").String())
		require.Equal(t, !baseline && step > 2, previous != "", "step %d, count %d, socket %d, bytes %d", step, len(items), got.conn, len(got.data))
		if previous != "" {
			require.Equal(t, socket, got.conn)
			require.Equal(t, fmt.Sprintf("resp_%02d", step-1), previous)
			require.Equal(t, 1, len(items))
		} else {
			require.Equal(t, len(history), len(items))
		}
		last := items[len(items)-1]
		switch {
		case !tool:
			require.Equal(t, next, last.Get("content.0.text").String())
		case capture:
			require.Equal(t, next, last.Get("output.0.text").String())
			require.Equal(t, sha256.Sum256([]byte(image)), sha256.Sum256([]byte(last.Get("output.1.image_url").String())))
		default:
			require.Equal(t, next, last.Get("output").String())
		}
		if tool {
			require.Equal(t, fmt.Sprintf("call_%d", step-1), last.Get("call_id").String())
		}
		samples = append(samples, mediaSample{
			Scenario: "loop", Turn: step, InputSHA: fmt.Sprintf("%x", sha256.Sum256(body)), InboundJSON: len(body),
			OutJSON: len(got.data), OutTCP: got.wire, Delta: previous != "", FirstUS: first.Microseconds(),
			CompleteUS: total.Microseconds(), AllocBytes: after.TotalAlloc - before.TotalAlloc,
		})
		sample := &samples[len(samples)-1]
		if volume != "" {
			sample.ClientTCP = clientBytes.Swap(0)
		}
		if clientMode != "" {
			sample.LogicalSHA = fmt.Sprintf("%x", intent.Sum(nil))
			// Compare all upstream fields and the complete returned output,
			// including tool IDs, arguments and content outside timed spans.
			sample.UpstreamSHA = mediaDigest(t, got.data)
			sample.ReturnedSHA = mediaDigest(t, []byte(gjson.GetBytes(event, "response.output").Raw))
			if needsScreenTool(step, rounds) {
				require.Equal(t, fmt.Sprintf("call_%d", step), gjson.GetBytes(event, "response.output.1.call_id").String())
				require.Equal(t, "screen", gjson.GetBytes(event, "response.output.1.name").String())
				require.Equal(t, "{}", gjson.GetBytes(event, "response.output.1.arguments").String())
			}
		}
	}
	require.Equal(t, 3, users)
	require.Equal(t, 3, screenshots)
	require.Eventually(t, func() bool {
		count, err := client.RequestExecution.Query().Where(requestexecution.StatusEQ(requestexecution.StatusCompleted)).Count(ctx)
		if err != nil || count != rounds {
			return false
		}
		count, err = client.Request.Query().Where(request.StatusEQ(request.StatusCompleted)).Count(ctx)
		return err == nil && count == rounds
	}, 5*time.Second, 20*time.Millisecond)
	require.Empty(t, requests)

	if volume != "" {
		cpuTicks = mediaCPUTicks(t) - cpuTicks
		require.Positive(t, cpuTicks)
	}
	// Include all tables and indexes. Do not vacuum, force a checkpoint or
	// change the storage policy. Read both persisted owners outside timing.
	archive := mediaHistoryInventory(t, db)
	require.Equal(t, int64(rounds), archive["response"], "loop history inventory: %v", archive)
	require.Equal(t, int64(rounds), archive["wire"], "loop wire inventory: %v", archive)
	endBytes := mediaLoopPages(t, db)
	// Capture high-water RSS before any offline readback or copying. This
	// is the entire test process including the client and loopback server.
	var peakKiB int64
	if status, err := os.ReadFile("/proc/self/status"); err == nil {
		for _, line := range strings.Split(string(status), "\n") {
			if strings.HasPrefix(line, "VmHWM:") {
				_, err := fmt.Sscanf(line, "VmHWM: %d kB", &peakKiB)
				require.NoError(t, err)
				break
			}
		}
	}
	service := handlers.ResponseCompletionHandlers.ChatCompletionOrchestrator.RequestService
	parents := client.Request.Query().Order(ent.Asc(request.FieldID)).IDsX(ctx)
	children := client.RequestExecution.Query().Order(ent.Asc(requestexecution.FieldID)).IDsX(ctx)
	require.Len(t, parents, rounds)
	require.Len(t, children, rounds)
	var inputBytes, executionBytes int64
	times := make([]int64, 0, rounds)
	for index, id := range parents {
		start := time.Now()
		in, err := service.LoadRequestBody(ctx, client.Request.GetX(ctx, id))
		require.NoError(t, err)
		child := client.RequestExecution.GetX(ctx, children[index])
		require.Equal(t, id, child.RequestID)
		out, err := service.LoadRequestExecutionRequestBody(ctx, child)
		times = append(times, time.Since(start).Microseconds())
		require.NoError(t, err)
		if samples[index].InputSHA != fmt.Sprintf("%x", sha256.Sum256(in)) {
			var shape map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(in, &shape))
			t.Fatalf("stored input at %d has %d bytes (client %d), type=%v stream=%v metadata=%v tools=%v items=%d fields=%d next=%v",
				index+1, len(in), samples[index].InboundJSON, shape["type"] != nil, shape["stream"] != nil,
				shape["client_metadata"] != nil, shape["tools"] != nil, len(gjson.GetBytes(in, "input").Array()), len(shape),
				bytes.Contains(in, []byte(fmt.Sprintf("next-%03d", index+1))))
		}
		require.True(t, bytes.Contains(out, []byte(fmt.Sprintf("next-%03d", index+1))), "missing stored execution at %d", index+1)
		inputBytes += int64(len(in))
		executionBytes += int64(len(out))
	}
	if report != "" {
		if dest := os.Getenv("WIVRE_RESTORE_DB"); dest != "" {
			// The compact copy is only for the read-only process. Page
			// statistics above are always from the untouched live database.
			_, err := db.ExecContext(ctx, "VACUUM INTO ?", dest)
			require.NoError(t, err)
		}
		stats := map[string]any{
			"peakRSSKiB": peakKiB, "imageBytes": totalImageBytes, "scale": volume,
			"history": archive, "pagesBeforeBytes": startBytes, "pagesAfterBytes": endBytes, "growthBytes": endBytes - startBytes,
			"verifiedInputBytes": inputBytes, "executionBytes": executionBytes, "pairs": rounds, "readUS": times,
			"blocks": client.RequestBodyChunk.Query().CountX(ctx), "references": client.RequestBodyChunkRef.Query().CountX(ctx),
		}
		if volume != "" {
			stats["cpuTicks"] = cpuTicks
		}
		if tableBytes := mediaLoopTables(db); len(tableBytes) != 0 {
			stats["tables"] = tableBytes
		}
		storage, err := json.MarshalIndent(stats, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(strings.TrimSuffix(report, ".json")+"-db.json", storage, 0o600))
		encoded, err := json.MarshalIndent(samples, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(report, encoded, 0o600))
	}
}

func mediaLoopPages(t *testing.T, db *sql.DB) int64 {
	t.Helper()
	var pages, size int64
	require.NoError(t, db.QueryRow("PRAGMA page_count").Scan(&pages))
	require.NoError(t, db.QueryRow("PRAGMA page_size").Scan(&size))
	return pages * size
}

// dbstat is optional in SQLite builds. Only disclose schema names and
// aggregate page sizes, including each table's own indexes.
func mediaLoopTables(db *sql.DB) map[string]int64 {
	rows, err := db.Query(`SELECT m.tbl_name, sum(s.pgsize) FROM dbstat s
		JOIN sqlite_master m ON m.name=s.name GROUP BY m.tbl_name HAVING sum(s.pgsize) >= 65536`)
	if err != nil {
		return nil
	}
	defer rows.Close()
	result := make(map[string]int64)
	for rows.Next() {
		var key string
		var size int64
		if rows.Scan(&key, &size) != nil {
			return nil
		}
		result[key] = size
	}
	if rows.Err() != nil {
		return nil
	}
	return result
}
