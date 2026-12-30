// Native Responses media continuation. A full image replay is shortened
// only when the same lane acknowledged the exact previous turn on this
// upstream connection. No uploaded media or output body survives the turn.
package responses

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"hash"
	"maps"
	"strings"
	"sync/atomic"

	"github.com/tinelese/wivre/llm/transformer/shared"
)

// Keep ordinary stateless, text-only, opaque and explicit continuations on
// the native path. Hashing a tiny payload would consume more than it saves.
const minInlineImage = 32 << 10

type nativeImageTurn struct {
	hash      hash.Hash
	count     int
	started   int
	finished  int
	shortened bool
	disabled  atomic.Bool
}

func (t *nativeImageTurn) observe(event string) {
	switch event {
	case "response.output_item.added":
		t.started++
	case "response.output_item.done":
		t.finished++
	case "response.completed":
	default:
		if strings.HasPrefix(event, "response.steer.") || strings.HasPrefix(event, "response.interrupt.") || isTerminalWebSocketEvent(event) {
			t.disabled.Store(true)
		}
	}
}

// A fingerprint is single-use, including on an intervening explicit call,
// a steering handoff or a validation failure. Retain the explicit ID.
func (pc *pooledWebSocketConn) takeNativeImages() (webSocketInput, string) {
	pc.mu.Lock()
	defer pc.mu.Unlock()
	if pc.closed || pc.lastTurn.input.count == 0 || len(pc.lastTurn.output) != 0 {
		return webSocketInput{}, ""
	}
	prior := pc.lastTurn.input
	if pc.budget != nil {
		pc.budget.Replace(pc.retainedBytes, 0)
	}
	pc.lastTurn, pc.retainedBytes = webSocketTurn{}, 0
	return prior, pc.lastResponseID
}

func (l *webSocketLease) prepareNativeImages(ctx context.Context, payload map[string]any, enabled bool) {
	prior, id := l.pooled.takeNativeImages()
	if !enabled || l.stateless || l.generation == 0 {
		return
	}
	lane, attempt := shared.GetResponsesLane(ctx), shared.GetResponsesAttempt(ctx)
	if lane == nil || attempt == nil {
		return
	}
	origin := attempt.Origin()
	if origin.ChannelID == 0 || origin.Model == "" || origin.Format != "openai/responses-ws" || origin.Endpoint == "" {
		return
	}
	for _, field := range []string{"previous_response_id", "conversation", "prompt", "context_management", "steer", "generate"} {
		if _, present := payload[field]; present {
			return
		}
	}
	items, ok := payload["input"].([]any)
	if !ok || !nativeImageHistory(items) {
		return
	}
	options := make(map[string]any, len(payload))
	for key, value := range payload {
		switch key {
		case "input":
		case "client_metadata":
			options[key] = imageHistoryIdentity(value)
		default:
			options[key] = value
		}
	}
	// Encode the complete settings and every item in order. The create
	// decoder uses json.Number, so large integers remain distinguishable.
	t := &nativeImageTurn{hash: sha256.New(), count: len(items)}
	encoder := json.NewEncoder(t.hash)
	if encoder.Encode(options) != nil {
		return
	}
	match := false
	for index, item := range items {
		// The outbound converter marks replayed assistant messages as
		// completed. Match that single protocol default on a private copy.
		if message, ok := item.(map[string]any); ok && message["role"] == "assistant" && message["type"] == "message" && message["status"] == "completed" {
			normalized := maps.Clone(message)
			delete(normalized, "status")
			item = normalized
		}
		if encoder.Encode(item) != nil {
			return
		}
		if index+1 == prior.count {
			match = bytes.Equal(t.hash.Sum(nil), prior.digest[:])
		}
	}
	l.media = t
	if !match || !l.reused || id == "" || len(items) <= prior.count {
		return
	}
	accepted := lane.Record()
	if accepted.ID != id || accepted.Origin.Generation != l.generation ||
		!accepted.Origin.SameEndpoint(origin) || !lane.HasLease(accepted.Origin) {
		return
	}
	for _, raw := range items[prior.count:] {
		item, _ := raw.(map[string]any)
		if item["role"] != "user" && item["type"] != "function_call_output" && item["type"] != "custom_tool_call_output" {
			return
		}
	}
	t.shortened = true
	payload["input"] = items[prior.count:]
	payload["previous_response_id"] = id
}

// Only a per-turn label can vary inside an explicitly identified thread.
// Fingerprint a private copy. The full fresh metadata always goes upstream.
// Changes to the session, thread, window, root, request kind or any unknown
// field retain their original significance.
func imageHistoryIdentity(value any) any {
	meta, ok := value.(map[string]any)
	if !ok {
		return value
	}
	thread, _ := meta["thread_id"].(string)
	if strings.TrimSpace(thread) == "" {
		return value
	}
	outer, hasOuter := meta["turn_id"]
	outerID, _ := outer.(string)
	if hasOuter && strings.TrimSpace(outerID) == "" {
		return value
	}
	copy := maps.Clone(meta)
	delete(copy, "turn_id")
	const field = "x-codex-turn-metadata"
	if nested, present := meta[field]; present {
		raw, _ := nested.(string)
		if raw == "" || len(raw) > 8192 {
			return value
		}
		var fields map[string]json.RawMessage
		var id, turn string
		// Strictly decode the nested JSON. A duplicate or ill-formed
		// field leaves the exact original metadata in the fingerprint.
		if jsonv2.Unmarshal([]byte(raw), &fields) != nil ||
			json.Unmarshal(fields["thread_id"], &id) != nil || id != thread ||
			json.Unmarshal(fields["turn_id"], &turn) != nil || strings.TrimSpace(turn) == "" ||
			(hasOuter && turn != outerID) {
			return value
		}
		delete(fields, "turn_id")
		encoded, err := json.Marshal(fields)
		if err != nil {
			return value
		}
		copy[field] = string(encoded)
	}
	return copy
}

// Only self-contained message and tool parts are stable across turns.
// Reusing a URL or file reference is not proof of identical pixels.
func nativeImageParts(raw any) (image, safe bool) {
	if _, text := raw.(string); text {
		return false, true
	}
	parts, ok := raw.([]any)
	if !ok || len(parts) == 0 {
		return false, false
	}
	for _, part := range parts {
		content, _ := part.(map[string]any)
		if content["file_id"] != nil || content["file_url"] != nil || content["encrypted_content"] != nil {
			return false, false
		}
		switch content["type"] {
		case "input_text", "output_text":
			if _, ok := content["text"].(string); !ok {
				return false, false
			}
		case "input_image":
			url, _ := content["image_url"].(string)
			header, data, ok := strings.Cut(url, ",")
			if !ok || data == "" {
				return false, false
			}
			switch header {
			case "data:image/png;base64", "data:image/webp;base64", "data:image/jpeg;base64", "data:image/gif;base64":
				image = image || len(data) >= minInlineImage
			default:
				return false, false
			}
		default:
			return false, false
		}
	}
	return image, true
}

func nativeImageHistory(items []any) bool {
	found := false
	// A tool result must refer to exactly one earlier call of its own
	// type. Keep completed IDs marked to reject ambiguous replays.
	calls := map[string]string{}
	pending := 0
	for _, raw := range items {
		item, ok := raw.(map[string]any)
		if !ok || item["encrypted_function_args"] != nil || item["file_id"] != nil ||
			(item["status"] != nil && item["status"] != "completed") ||
			(item["type"] != "reasoning" && item["encrypted_content"] != nil) {
			return false
		}
		call, _ := item["call_id"].(string)
		switch item["type"] {
		case "message", nil:
			switch item["role"] {
			case "user", "developer", "system", "assistant":
			default:
				return false
			}
			image, safe := nativeImageParts(item["content"])
			if !safe {
				return false
			}
			found = found || image
		case "function_call", "custom_tool_call":
			if _, duplicate := calls[call]; duplicate || !nativeToolArguments(item) {
				return false
			}
			calls[call] = item["type"].(string) + "_output"
			pending++
		case "function_call_output", "custom_tool_call_output":
			if call == "" || calls[call] != item["type"] {
				return false
			}
			calls[call] = ""
			pending--
			image, safe := nativeImageParts(item["output"])
			if !safe {
				return false
			}
			found = found || image
		case "reasoning":
			if encrypted, _ := item["encrypted_content"].(string); encrypted == "" {
				return false
			}
		default:
			return false
		}
	}
	return found && pending == 0
}

func nativeToolArguments(item map[string]any) bool {
	field := "arguments"
	if item["type"] == "custom_tool_call" {
		field = "input"
	}
	call, _ := item["call_id"].(string)
	name, _ := item["name"].(string)
	_, ok := item[field].(string)
	return ok && call != "" && name != "" && item["encrypted_function_args"] == nil
}

// Only a complete, self-contained terminal output may extend the prefix.
// The pooled turn stores a 32-byte digest, never the encoder or event.
func (l *webSocketLease) rememberNativeImages(id string, raw []byte) {
	t := l.media
	turn := webSocketTurn{}
	if !t.disabled.Load() && len(raw) <= 128<<10 {
		turn.input = t.complete(id, raw)
	}
	l.pooled.rememberTurn(turn, id, sha256.Size)
}

func (t *nativeImageTurn) complete(id string, raw []byte) webSocketInput {
	var event struct {
		Type     string `json:"type"`
		Response struct {
			ID         string           `json:"id"`
			Status     string           `json:"status"`
			Error      any              `json:"error"`
			Incomplete any              `json:"incomplete_details"`
			Output     []map[string]any `json:"output"`
		} `json:"response"`
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if decoder.Decode(&event) != nil || event.Type != "response.completed" {
		return webSocketInput{}
	}
	body := event.Response
	if body.ID != id || body.Status != "completed" || body.Error != nil || body.Incomplete != nil || len(body.Output) == 0 ||
		(t.started != 0 && t.started != len(body.Output)) || (t.finished != 0 && t.finished != len(body.Output)) {
		return webSocketInput{}
	}
	encoder := json.NewEncoder(t.hash)
	for _, item := range body.Output {
		switch item["type"] {
		case "message":
			parts, _ := item["content"].([]any)
			if item["role"] != "assistant" || len(parts) == 0 {
				return webSocketInput{}
			}
			// Wivre converts assistant content to a new message. The
			// provider's ephemeral output ID is absent on that wire item.
			// An explicitly supplied different ID still fails the hash.
			delete(item, "id")
			for _, part := range parts {
				text, _ := part.(map[string]any)
				for _, field := range []string{"annotations", "logprobs"} {
					if list, ok := text[field].([]any); ok && len(list) == 0 {
						delete(text, field)
					}
				}
				value, _ := text["text"].(string)
				if text["type"] != "output_text" || value == "" {
					return webSocketInput{}
				}
			}
		case "reasoning":
			if encrypted, _ := item["encrypted_content"].(string); encrypted == "" {
				return webSocketInput{}
			}
		case "function_call", "custom_tool_call":
			if !nativeToolArguments(item) {
				return webSocketInput{}
			}
			// The outbound converter preserves call_id, name, namespace
			// and arguments, and omits the transient output item ID.
			delete(item, "id")
		default:
			return webSocketInput{}
		}
		if status, exists := item["status"]; exists {
			if status != "completed" {
				return webSocketInput{}
			}
			// The inbound Responses adapter strips completed item status.
			delete(item, "status")
		}
		if encoder.Encode(item) != nil {
			return webSocketInput{}
		}
	}
	result := webSocketInput{count: t.count + len(body.Output)}
	t.hash.Sum(result.digest[:0])
	return result
}
