package biz

import (
	"context"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
)

type measuredReply struct {
	code                  int
	headers               http.Header
	reason                string
	usage                 *llm.Usage
	firstToken, lastToken time.Duration
}

// Timestamp reads, not JSON decoding. Multiple buffered events returned by a
// single read have no measurable interval, even if parsing takes a long time.
type measurementReader struct {
	io.LimitedReader
	start   time.Time
	arrival time.Duration
}

func (r *measurementReader) Read(data []byte) (int, error) {
	n, err := r.LimitedReader.Read(data)
	if n > 0 {
		r.arrival = time.Since(r.start)
	}
	return n, err
}

func measurementText(msg *llm.Message) bool {
	if msg == nil {
		return false
	}
	if strings.TrimSpace(lo.FromPtr(msg.Content.Content)) != "" ||
		strings.TrimSpace(lo.FromPtr(msg.ReasoningContent)) != "" || strings.TrimSpace(lo.FromPtr(msg.Reasoning)) != "" {
		return true
	}
	for _, part := range msg.Content.MultipleContent {
		if strings.TrimSpace(lo.FromPtr(part.Text)) != "" {
			return true
		}
	}
	return false
}

// The gateway's protocol adapter owns response validation and usage
// normalization. A relay may send JSON for a stream request or vice versa.
// Decode that one response, never retry in a different mode.
func executeMeasurement(ctx context.Context, ch *Channel, out transformer.Outbound, raw *httpclient.Request, start time.Time) measuredReply {
	resp, err := openProbe(ctx, ch, raw)
	if err != nil {
		return measuredReply{reason: "network"}
	}
	defer resp.Body.Close()
	result := measuredReply{code: resp.StatusCode, headers: resp.Header}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		result.reason = "rejected"
		return result
	}
	response := &httpclient.Response{Request: raw, StatusCode: resp.StatusCode, Headers: resp.Header, RawResponse: resp}
	const limit = 1 << 20
	if !streamedMeasurement(response) {
		response.Body, err = httpclient.ReadAllLimited(resp.Body, limit)
		if err != nil {
			result.reason = "network"
			return result
		}
		answer, err := out.TransformResponse(ctx, response)
		if err != nil || answer == nil || answer.Error != nil || len(answer.Choices) != 1 {
			result.reason = "unexpected"
			return result
		}
		choice := answer.Choices[0]
		finish := lo.FromPtr(choice.FinishReason)
		if choice.Message == nil || finish != "" && finish != "stop" && finish != "length" ||
			!measurementText(choice.Message) && !(finish == "length" && choice.Message.Role == "assistant") {
			result.reason = "unexpected"
			return result
		}
		result.usage = answer.Usage
		return result
	}

	reader := &measurementReader{LimitedReader: io.LimitedReader{R: resp.Body, N: limit + 1}, start: start}
	decoder := httpclient.NewSSEDecoderWithMaxEventSize(ctx, io.NopCloser(reader), limit)
	defer decoder.Close()
	stream, err := out.TransformStream(ctx, raw, decoder)
	if err != nil || stream == nil {
		result.reason = "unexpected"
		return result
	}
	defer stream.Close()
	terminal, truncated, done := false, false, false
	for stream.Next() {
		chunk := stream.Current()
		if chunk == nil {
			continue
		}
		if chunk == llm.DoneResponse {
			done = true
			continue
		}
		if done || chunk.Error != nil || len(chunk.Choices) > 1 {
			result.reason = "unexpected"
			return result
		}
		if chunk.Usage != nil {
			result.usage = chunk.Usage
		}
		for _, choice := range chunk.Choices {
			if measurementText(choice.Delta) {
				if terminal {
					result.reason = "unexpected"
					return result
				}
				if result.firstToken == 0 {
					result.firstToken = reader.arrival
				}
				result.lastToken = reader.arrival
			}
			switch lo.FromPtr(choice.FinishReason) {
			case "":
			case "stop", "length":
				terminal = true
				truncated = lo.FromPtr(choice.FinishReason) == "length"
			default:
				result.reason = "unexpected"
				return result
			}
		}
	}
	if stream.Err() != nil || decoder.Err() != nil || reader.N <= 0 || !terminal ||
		(result.firstToken == 0 && !(truncated && result.usage != nil && result.usage.CompletionTokens > 0)) {
		result.reason = "unexpected"
	}
	return result
}
