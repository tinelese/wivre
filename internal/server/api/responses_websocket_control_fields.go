package api

import (
	"encoding/json"
	"strings"

	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/llm/httpclient"
)

type responsesRoutingFields struct {
	event     string
	stream    string
	hasStream bool
}

func validateResponsesWebSocketControlFields(message []byte) *httpclient.Error {
	_, err := inspectResponsesWebSocketControls(message)
	return err
}

// Validate before map decoding or lane routing: JSON maps discard duplicate keys,
// while struct decoding also accepts case variants. Control fields must have one
// unambiguous meaning. Nested input/tool payloads remain opaque to this check.
func inspectResponsesWebSocketControls(message []byte) (responsesRoutingFields, *httpclient.Error) {
	var fields responsesRoutingFields
	if !json.Valid(message) {
		return fields, invalidResponsesWebSocketRequest("invalid Responses WebSocket event JSON payload", "")
	}
	payload := gjson.ParseBytes(message)
	if !payload.IsObject() {
		return fields, invalidResponsesWebSocketRequest("expected a Responses WebSocket event object", "")
	}
	seen := make(map[string]bool)
	var validationErr *httpclient.Error
	payload.ForEach(func(key, value gjson.Result) bool {
		name := key.String()
		canonical := strings.ToLower(name)
		switch canonical {
		case "type", "stream_id", "response_id", "mode", "input", "previous_response_id":
			if name != canonical || seen[canonical] {
				validationErr = invalidResponsesWebSocketRequest("control fields must use canonical lowercase names and must not be repeated", canonical)
				return false
			}
			seen[canonical] = true
			// Retain only two bounded strings, never the backing frame in
			// the stream map. Non-string controls must fail validation.
			switch canonical {
			case "type":
				if value.Type == gjson.String && len(value.Str) <= 32 {
					fields.event = strings.Clone(value.Str)
				}
			case "stream_id":
				fields.hasStream = true
				if value.Type == gjson.String && len(value.Str) <= 256 {
					fields.stream = strings.Clone(value.Str)
				}
			}
		}
		return true
	})
	return fields, validationErr
}
