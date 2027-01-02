package biz

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"sync"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/system"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
)

const transferFormat = "wivre.channels"

var transferEncoding = base64.RawURLEncoding.Strict()
var createRecipientMu sync.Mutex

func decodeTransferValue(s string) ([]byte, error) {
	b, err := transferEncoding.DecodeString(s)
	if err != nil || transferEncoding.EncodeToString(b) != s {
		return nil, ErrTransferInvalid
	}
	return b, nil
}

func directTransferOwner(ctx context.Context) bool {
	user, ok := contexts.GetUser(ctx)
	return ok && user != nil && user.IsOwner && authz.RequireDirectUser(ctx) == nil
}

// The gateway keeps a dedicated receiver identity, independent of login
// credentials. First use is an explicit owner action. Opening a link can
// only use the existing key and cannot rotate or provision a new one.
func (svc *ChannelService) transferRecipient(ctx context.Context, create bool) (*rsa.PrivateKey, error) {
	if !directTransferOwner(ctx) {
		return nil, ErrTransferForbidden
	}
	if create {
		createRecipientMu.Lock()
		defer createRecipientMu.Unlock()
	}
	return authz.RunAsHost(ctx, svc.entFromContext(ctx), "channel-transfer-recipient", func(host context.Context) (*rsa.PrivateKey, error) {
		db := ent.FromContext(host)
		read := func() (*ent.System, error) {
			return db.System.Query().Where(system.KeyEQ(scopes.SystemTransferRecipientKey)).Only(host)
		}
		row, err := read()
		if create && ent.IsNotFound(err) {
			key, err := rsa.GenerateKey(rand.Reader, 3072)
			if err != nil {
				return nil, ErrTransferInvalid
			}
			der := x509.MarshalPKCS1PrivateKey(key)
			defer clear(der)
			err = db.System.Create().SetKey(scopes.SystemTransferRecipientKey).SetValue(transferEncoding.EncodeToString(der)).
				OnConflictColumns(system.FieldKey).DoNothing().Exec(host)
			if err != nil && !ent.IsConstraintError(err) && !errors.Is(err, sql.ErrNoRows) {
				return nil, ErrTransferInvalid
			}
			// Concurrent first use on another replica may have won.
			row, err = read()
			if err != nil {
				return nil, ErrTransferInvalid
			}
		} else if err != nil {
			return nil, ErrTransferInvalid
		}
		der, err := decodeTransferValue(row.Value)
		if err != nil {
			return nil, ErrTransferInvalid
		}
		defer clear(der)
		key, err := x509.ParsePKCS1PrivateKey(der)
		if err != nil || key.N.BitLen() != 3072 {
			return nil, ErrTransferInvalid
		}
		return key, nil
	})
}

func (svc *ChannelService) ChannelRecipientPublicKey(ctx context.Context) (string, error) {
	key, err := svc.transferRecipient(ctx, true)
	if err != nil {
		return "", err
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return "", ErrTransferInvalid
	}
	return transferEncoding.EncodeToString(der), nil
}

func (svc *ChannelService) unwrapTransferKey(ctx context.Context, wrapped string) ([]byte, error) {
	if len(wrapped) != 512 {
		return nil, ErrTransferInvalid
	}
	data, err := decodeTransferValue(wrapped)
	if err != nil {
		return nil, ErrTransferInvalid
	}
	key, err := svc.transferRecipient(ctx, false)
	if err != nil {
		return nil, ErrTransferInvalid
	}
	return rsa.DecryptOAEP(sha256.New(), rand.Reader, key, data, []byte(transferFormat))
}

type TransferExportRequest struct {
	IDs []string `json:"ids"`
	All bool     `json:"all"`
}

type TransferExportResult struct {
	Document ChannelEnvelope `json:"document"`
	Code     string          `json:"code"`
	Count    int             `json:"count"`
}

// Export only an explicit selection or an explicit all-channels operation.
// No empty-selection fallback and no credentials in the preview or manifest.
func (svc *ChannelService) ExportChannelTransfer(ctx context.Context, input TransferExportRequest) (*TransferExportResult, error) {
	if !directTransferOwner(ctx) {
		return nil, ErrTransferForbidden
	}
	if input.All != (len(input.IDs) == 0) || len(input.IDs) > 1000 {
		return nil, ErrTransferInvalid
	}
	q := svc.entFromContext(ctx).Channel.Query()
	if !input.All {
		ids := make([]int, 0, len(input.IDs))
		for _, raw := range input.IDs {
			id, err := objects.ParseGUID(raw)
			if err != nil || id.Type != ent.TypeChannel || id.ID < 1 {
				return nil, ErrTransferInvalid
			}
			ids = append(ids, id.ID)
		}
		q.Where(channel.IDIn(ids...))
	}
	rows, err := q.Order(ent.Asc(channel.FieldID)).Limit(1001).All(ctx)
	if err != nil || len(rows) == 0 || len(rows) > 1000 || (!input.All && len(rows) != len(input.IDs)) {
		return nil, ErrTransferInvalid
	}
	items := make([]transferChannel, 0, len(rows))
	for _, c := range rows {
		row := transferChannel{transferMetadata: transferMetadata{
			Name: c.Name, Type: c.Type, BaseURL: c.BaseURL, Status: c.Status, SupportedModels: c.SupportedModels,
			DefaultTestModel: c.DefaultTestModel, Tags: c.Tags, OrderingWeight: c.OrderingWeight,
		}, Credentials: c.Credentials, DisabledAPIKeys: c.DisabledAPIKeys, Endpoints: c.Endpoints, ManualModels: c.ManualModels, Remark: c.Remark, Policies: &c.Policies}
		if err := row.validate(); err != nil {
			return nil, err
		}
		items = append(items, row)
	}
	data, err := json.Marshal(map[string][]transferChannel{"channels": items})
	if err != nil || len(data) > 4<<20 {
		return nil, ErrTransferInvalid
	}
	defer clear(data)
	key := make([]byte, 32)
	defer clear(key)
	if _, err := rand.Read(key); err != nil {
		return nil, ErrTransferInvalid
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, ErrTransferInvalid
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, ErrTransferInvalid
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, ErrTransferInvalid
	}
	sealed := gcm.Seal(nil, nonce, data, []byte(transferFormat))
	doc := ChannelEnvelope{Format: transferFormat, Nonce: transferEncoding.EncodeToString(nonce), Sealed: transferEncoding.EncodeToString(sealed)}
	encoded, err := json.Marshal(doc)
	if err != nil || len(encoded) > 5<<20 {
		return nil, ErrTransferInvalid
	}
	return &TransferExportResult{Document: doc, Code: transferEncoding.EncodeToString(key), Count: len(items)}, nil
}
