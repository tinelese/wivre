// This one-time upgrade is reached only after the Wivre profile check.
// New storage and all live readers use Wivre v2 exclusively. Each committed
// page is self-identifying, so an interrupted upgrade can be restarted.
package biz

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	entsql "entgo.io/ent/dialect/sql"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/objects"
)

// The Beta 23 wire format pairs _<namespace>_payload with a value in
// that same namespace. This reader only runs for a confirmed Wivre profile.
// Never infer a descriptor from version or data fields alone.
func beta23Descriptor(value []byte) string {
	if !bytes.Contains(value, []byte(`_payload"`)) {
		return ""
	}
	var kind string
	root := gjson.ParseBytes(value)
	if !root.IsObject() || root.Get("version").Int() != 1 {
		return ""
	}
	root.ForEach(func(k, v gjson.Result) bool {
		name, ok := strings.CutSuffix(k.String(), "_payload")
		if !ok || !strings.HasPrefix(name, "_") || len(name) <= 1 || v.Type != gjson.String {
			return true
		}
		suffix, ok := strings.CutPrefix(v.String(), name[1:]+".")
		if ok && (suffix == "payload" || suffix == "request_body_ref") {
			kind = suffix
			return false
		}
		return true
	})
	return kind
}

// convertBeta23Value converts only descriptors made by Wivre Beta23. Return a
// nil value to leave ordinary JSON, external references and new frames alone.
func convertBeta23Value(value []byte, chunked bool) (objects.JSONRawMessage, error) {
	if chunked {
		var old struct {
			Version int    `json:"version"`
			Size    int    `json:"size"`
			Chunks  int    `json:"chunks"`
			SHA256  string `json:"sha256"`
		}
		if err := json.Unmarshal(value, &old); err != nil {
			return nil, fmt.Errorf("read Wivre history descriptor: %w", err)
		}
		if old.Version == 0 && gjson.GetBytes(value, "v").Int() == 2 {
			return nil, nil
		}
		if old.Version != 1 || old.Size < requestBodyChunkThreshold || old.Chunks <= 0 || !isSHA256Hex(old.SHA256) {
			return nil, errors.New("invalid Wivre Beta23 history descriptor")
		}
		return json.Marshal(requestBodyManifest{Version: 2, Size: old.Size, Chunks: old.Chunks, SHA256: old.SHA256})
	}
	switch beta23Descriptor(value) {
	case "payload":
		var record databasePayloadEnvelope
		if err := json.Unmarshal(value, &record); err != nil || record.Version != 1 {
			return nil, errors.New("invalid Wivre Beta23 inline record")
		}
		record.Marker, record.Version = databasePayloadCodecMarker, databasePayloadCodecVersion
		current, err := json.Marshal(record)
		if err != nil {
			return nil, err
		}
		if _, err := DecodeStoredPayload(current); err != nil {
			return nil, fmt.Errorf("verify Wivre Beta23 payload: %w", err)
		}
		return current, nil
	case "request_body_ref":
		var record databaseRequestBodyReferenceEnvelope
		if err := json.Unmarshal(value, &record); err != nil || record.Version != 1 ||
			record.RequestID < 1 || !isSHA256Hex(record.SHA256) || record.RawBytes < 0 {
			return nil, errors.New("invalid Wivre Beta23 execution reference")
		}
		record.Marker, record.Version = databaseRequestBodyReferenceMarker, databaseRequestBodyReferenceVersion
		return json.Marshal(record)
	}
	return nil, nil
}

// UpgradeBeta23Storage reuses verified binary request blocks. It only rewrites
// the small descriptor and previously encoded replies. It never fetches
// external objects or changes historical times, owner IDs or metering rows.
func UpgradeBeta23Storage(ctx context.Context, db *ent.Client) error {
	service := &AbstractService{db: db}
	for _, execution := range []bool{false, true} {
		after := 0
		for {
			before := after
			err := service.RunInTransaction(ctx, func(txctx context.Context) error {
				client := ent.FromContext(txctx)
				if execution {
					rows, err := client.RequestExecution.Query().Where(requestexecution.IDGT(after)).
						Select(requestexecution.FieldID, requestexecution.FieldUpdatedAt, requestexecution.FieldRequestBodyChunked,
							requestexecution.FieldRequestBody, requestexecution.FieldResponseBody).
						Order(ent.Asc(requestexecution.FieldID)).Limit(16).All(txctx)
					if err != nil {
						return fmt.Errorf("read Wivre execution page: %w", err)
					}
					for _, row := range rows {
						upd := client.RequestExecution.Update().Where(requestexecution.IDEQ(row.ID)).
							SetUpdatedAt(row.UpdatedAt)
						if err := upgradeBeta23Row(txctx, upd, row.RequestBody, row.ResponseBody, row.RequestBodyChunked); err != nil {
							return fmt.Errorf("upgrade Wivre execution %d: %w", row.ID, err)
						}
						after = row.ID
					}
					return nil
				}
				rows, err := client.Request.Query().Where(request.IDGT(after)).
					Select(request.FieldID, request.FieldUpdatedAt, request.FieldRequestBodyChunked,
						request.FieldRequestBody, request.FieldResponseBody).
					Order(ent.Asc(request.FieldID)).Limit(16).All(txctx)
				if err != nil {
					return fmt.Errorf("read Wivre request page: %w", err)
				}
				for _, row := range rows {
					upd := client.Request.Update().Where(request.IDEQ(row.ID)).SetUpdatedAt(row.UpdatedAt)
					if err := upgradeBeta23Row(txctx, upd, row.RequestBody, row.ResponseBody, row.RequestBodyChunked); err != nil {
						return fmt.Errorf("upgrade Wivre request %d: %w", row.ID, err)
					}
					after = row.ID
				}
				return nil
			})
			if err != nil {
				return err
			}
			if after == before {
				break
			}
		}
	}
	return nil
}

type beta23Writer[T any] interface {
	responseWriter[T]
	Modify(...func(*entsql.UpdateBuilder)) T
	Exec(context.Context) error
}

func upgradeBeta23Row[T beta23Writer[T]](ctx context.Context, update T, body, response []byte, chunked bool) error {
	manifest, err := convertBeta23Value(body, chunked)
	if err != nil {
		return err
	}
	converted, err := convertBeta23Value(response, false)
	if err != nil {
		return err
	}
	// An offline Wivre copy may have already packed the JSON field before
	// Ent added private binary columns to the upgraded profile.
	if converted == nil && isCompressedStoredPayload(response) {
		converted = response
	}
	if manifest == nil && converted == nil {
		return nil
	}
	if manifest != nil {
		update.Modify(func(u *entsql.UpdateBuilder) {
			// Both immutable request_body columns have this same storage key.
			u.Set(request.FieldRequestBody, string(manifest))
		})
	}
	if converted != nil {
		raw, err := DecodeStoredPayload(converted)
		if err != nil {
			return err
		}
		update.SetResponseBody(objects.JSONRawMessage(bodyMarker)).
			SetResponseFrame(encodeFrame(responseFrameMagic, raw, true))
	}
	return update.Exec(ctx)
}
