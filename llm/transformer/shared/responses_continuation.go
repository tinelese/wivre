package shared

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sync"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

var ErrResponsesContinuationUnavailable = errors.New("Responses continuation unavailable")

func IsResponsesRecoveryError(err error) bool {
	if errors.Is(err, ErrResponsesContinuationUnavailable) {
		return true
	}
	if response, ok := errors.AsType[*llm.ResponseError](err); ok {
		return response.Detail.Code == "previous_response_not_found"
	}
	if wire, ok := errors.AsType[*httpclient.Error](err); ok {
		var body struct {
			Error struct {
				Code string `json:"code"`
			} `json:"error"`
		}
		return json.Unmarshal(wire.Body, &body) == nil && body.Error.Code == "previous_response_not_found"
	}
	return false
}

func ResponsesRecoveryError() error {
	return errors.Join(ErrResponsesContinuationUnavailable, &httpclient.Error{
		StatusCode: http.StatusBadRequest,
		Status:     http.StatusText(http.StatusBadRequest),
		Body:       []byte(`{"error":{"type":"invalid_request_error","code":"previous_response_not_found","message":"Continuation context is unavailable. If it fits the request size limit, resend the full input without previous_response_id. Otherwise start a new conversation with a shorter context."}}`),
	})
}

type ResponsesOrigin struct {
	ChannelID  int
	Endpoint   string
	Format     string
	Model      string
	Auth       string
	Generation uint64
}

func (o ResponsesOrigin) SameEndpoint(other ResponsesOrigin) bool {
	o.Generation, other.Generation = 0, 0
	return o == other
}

type ResponsesAttempt struct {
	mu                 sync.Mutex
	origin             ResponsesOrigin
	imagePrefixMissing bool
}

func (a *ResponsesAttempt) Origin() ResponsesOrigin {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.origin
}

func (a *ResponsesAttempt) SetOrigin(origin ResponsesOrigin) {
	a.mu.Lock()
	a.origin = origin
	a.imagePrefixMissing = false
	a.mu.Unlock()
}

// RejectImagePrefix marks only a first-frame cache miss for a previous
// response ID added by Wivre. Explicit client continuations stay separate.
func (a *ResponsesAttempt) RejectImagePrefix() {
	a.mu.Lock()
	a.imagePrefixMissing = true
	a.mu.Unlock()
}

func (a *ResponsesAttempt) TakeImagePrefixMiss() (ResponsesOrigin, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	missing := a.imagePrefixMissing
	a.imagePrefixMissing = false
	return a.origin, missing
}

type (
	responsesAttemptKey struct{}
	responsesLaneKey    struct{}
)

func WithResponsesAttempt(ctx context.Context, attempt *ResponsesAttempt) context.Context {
	return context.WithValue(ctx, responsesAttemptKey{}, attempt)
}

func GetResponsesAttempt(ctx context.Context) *ResponsesAttempt {
	attempt, _ := ctx.Value(responsesAttemptKey{}).(*ResponsesAttempt)
	return attempt
}

func WithResponsesLane(ctx context.Context, lane *ResponsesLane) context.Context {
	return WithSessionID(context.WithValue(ctx, responsesLaneKey{}, lane), lane.ID())
}

func GetResponsesLane(ctx context.Context) *ResponsesLane {
	lane, _ := ctx.Value(responsesLaneKey{}).(*ResponsesLane)
	return lane
}
