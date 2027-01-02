package orchestrator

import (
	"bytes"
	"regexp"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
)

// Some relays announce the start of a stream with an artificial assistant
// item containing one space. Its ID is local to that relay. A client can
// include it in a later full transcript, as can a retained socket snapshot.
var relayPreludeID = regexp.MustCompile("^msg_subfirst_[0-9a-f]{32}$")

func relayToolPrelude(item, following gjson.Result) bool {
	if !relayPreludeID.MatchString(item.Get("id").String()) ||
		item.Get("type").String() != "message" || item.Get("role").String() != "assistant" ||
		following.Get("call_id").String() == "" || following.Get("name").String() == "" {
		return false
	}
	switch following.Get("type").String() {
	case "custom_tool_call", "function_call":
	default:
		return false
	}
	// Do not discard a message with any other information, even when its ID
	// looks synthetic. In particular keep phases, citations and refusals.
	fields := item.Map()
	if status, ok := fields["status"]; ok && status.String() == "completed" {
		delete(fields, "status")
	}
	content := item.Get("content")
	if len(fields) != 4 || !content.IsArray() || len(content.Array()) != 1 {
		return false
	}
	part := content.Array()[0]
	if part.Get("type").String() != "output_text" || part.Get("text").String() != " " {
		return false
	}
	for k, v := range part.Map() {
		switch k {
		case "type", "text":
		case "logprobs", "annotations":
			if !v.IsArray() || len(v.Array()) != 0 {
				return false
			}
		default:
			return false
		}
	}
	return true
}

// Change only the final provider copy. Keep the client's raw request and the
// logical snapshot intact. Both first dispatch and the bounded 30000 retry
// must operate on the same input, including after a channel change.
func withoutRelayToolPreludes(r *httpclient.Request) (*httpclient.Request, error) {
	if r == nil || !responses.IsResponsesFormat(llm.APIFormat(r.APIFormat)) ||
		!bytes.Contains(r.Body, []byte("msg_subfirst_")) ||
		!gjson.ValidBytes(r.Body) ||
		gjson.GetBytes(r.Body, "previous_response_id").String() != "" ||
		gjson.GetBytes(r.Body, "conversation").String() != "" {
		return r, nil
	}
	input := gjson.GetBytes(r.Body, "input")
	if !input.IsArray() {
		return r, nil
	}
	items := input.Array()
	var ids map[string]bool
	for i, item := range items {
		if i+1 < len(items) && relayToolPrelude(item, items[i+1]) {
			if ids == nil {
				ids = make(map[string]bool)
			}
			ids[item.Get("id").String()] = true
		}
	}
	if len(ids) == 0 {
		return r, nil
	}
	// An explicit reference to the item makes even a blank message meaningful.
	for _, item := range items {
		if item.Get("type").String() == "item_reference" {
			delete(ids, item.Get("id").String())
		}
	}
	if len(ids) == 0 {
		return r, nil
	}
	var kept bytes.Buffer
	kept.Grow(len(input.Raw))
	kept.WriteByte('[')
	for i, item := range items {
		if ids[item.Get("id").String()] && i+1 < len(items) && relayToolPrelude(item, items[i+1]) {
			continue
		}
		if kept.Len() > 1 {
			kept.WriteByte(',')
		}
		kept.WriteString(item.Raw)
	}
	kept.WriteByte(']')
	body, err := sjson.SetRawBytes(r.Body, "input", kept.Bytes())
	if err != nil {
		return nil, err
	}
	next := *r
	next.Body = body
	if len(r.JSONBody) > 0 {
		next.JSONBody = body
	}
	next.Headers = r.Headers.Clone()
	next.Headers.Del("Content-Length")
	return &next, nil
}
