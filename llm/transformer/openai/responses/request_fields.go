package responses

import (
	"bytes"
	"encoding/json"
	"encoding/json/jsontext"
	"io"
)

// ReadRequestFields returns a private map with read-only views into body.
// Callers may replace or delete entries. Clone individual values before
// retaining them outside this request. Large inline screenshots should not
// be copied simply to read the model or a small provider-specific field.
func ReadRequestFields(body []byte) (map[string]json.RawMessage, error) {
	if len(body) >= minInlineImage {
		if fields, ok := requestFieldViews(body); ok {
			return fields, nil
		}
	}

	// Preserve encoding/json behavior for null, duplicate names, invalid
	// UTF-8 and malformed envelopes (including its original error).
	var fields map[string]json.RawMessage
	err := json.Unmarshal(body, &fields)
	return fields, err
}

func requestFieldViews(body []byte) (map[string]json.RawMessage, bool) {
	d := jsontext.NewDecoder(bytes.NewBuffer(body))
	if token, err := d.ReadToken(); err != nil || token.Kind() != '{' {
		return nil, false
	}
	fields := make(map[string]json.RawMessage)
	for d.PeekKind() != '}' {
		token, err := d.ReadToken()
		if err != nil || token.Kind() != '"' {
			return nil, false
		}
		name := token.String()
		value, err := d.ReadValue()
		if err != nil {
			return nil, false
		}
		// ReadValue is only valid until the next decoder operation. Anchor
		// the slice in the caller's input, bounding capacity at the value.
		end := int(d.InputOffset())
		fields[name] = body[end-len(value) : end : end]
	}
	if _, err := d.ReadToken(); err != nil {
		return nil, false
	}
	_, err := d.ReadToken()
	return fields, err == io.EOF
}
