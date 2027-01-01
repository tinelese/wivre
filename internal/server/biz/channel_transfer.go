package biz

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/samber/lo"
	"golang.org/x/text/unicode/norm"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
)

var (
	ErrTransferForbidden = errors.New("only a signed-in owner can restore a sealed channel file")
	ErrTransferInvalid   = errors.New("invalid channel transfer")
	ErrTransferConflict  = errors.New("channel names already exist")
)

// A transfer is independent of full-instance backups. It cannot carry a
// database ID, project key, proxy, routing override, session or system setting.
type ChannelEnvelope struct {
	Format  string `json:"format"`
	Version int    `json:"version"`
	Nonce   string `json:"nonce"`
	Sealed  string `json:"sealed"`
}

type ChannelTransferRequest struct {
	Document ChannelEnvelope `json:"document"`
	Code     string          `json:"code"`
	// A commit explicitly names the envelope returned by the preview.
	Confirm string `json:"confirm,omitempty"`
}

type transferMetadata struct {
	Name             string         `json:"name"`
	Type             channel.Type   `json:"type"`
	BaseURL          string         `json:"baseURL"`
	Status           channel.Status `json:"status"`
	SupportedModels  []string       `json:"supportedModels"`
	DefaultTestModel string         `json:"defaultTestModel"`
	Tags             []string       `json:"tags"`
	OrderingWeight   int            `json:"orderingWeight"`
}

// TransferPreviewRow carries only metadata and server-derived counts.
// These fields are never accepted from the input file.
type TransferPreviewRow struct {
	transferMetadata
	KeyCount          int  `json:"keyCount"`
	HasOAuth          bool `json:"hasOAuth"`
	HasServiceAccount bool `json:"hasServiceAccount"`
}

type transferChannel struct {
	transferMetadata
	Credentials objects.ChannelCredentials `json:"credentials"`
}

type ChannelTransferResult struct {
	Rows     []TransferPreviewRow `json:"rows"`
	Revision string               `json:"revision"`
	Created  int                  `json:"created"`
}

func (req ChannelTransferRequest) open() ([]transferChannel, string, error) {
	doc := req.Document
	if doc.Format != "wivre.channels" || doc.Version != 2 || len(req.Code) != 43 ||
		len(doc.Nonce) != 16 || len(doc.Sealed) == 0 || len(doc.Sealed) > 5<<20 {
		return nil, "", ErrTransferInvalid
	}
	decode := base64.RawURLEncoding.Strict().DecodeString
	key, err := decode(req.Code)
	if err != nil || len(key) != 32 {
		return nil, "", ErrTransferInvalid
	}
	defer clear(key)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, "", ErrTransferInvalid
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, "", ErrTransferInvalid
	}
	nonce, err := decode(doc.Nonce)
	if err != nil || len(nonce) != gcm.NonceSize() {
		return nil, "", ErrTransferInvalid
	}
	sealed, err := decode(doc.Sealed)
	if err != nil {
		return nil, "", ErrTransferInvalid
	}
	plain, err := gcm.Open(nil, nonce, sealed, []byte("wivre.channels:2"))
	if err != nil {
		return nil, "", ErrTransferInvalid
	}
	defer clear(plain)

	var data struct {
		Channels []transferChannel `json:"channels"`
	}
	dec := json.NewDecoder(bytes.NewReader(plain))
	dec.DisallowUnknownFields()
	if dec.Decode(&data) != nil || dec.Decode(new(any)) != io.EOF || len(data.Channels) == 0 || len(data.Channels) > 1000 {
		return nil, "", ErrTransferInvalid
	}
	sum := sha256.Sum256(sealed)
	revision := hex.EncodeToString(sum[:])
	if req.Confirm != "" && req.Confirm != revision {
		return nil, "", ErrTransferInvalid
	}
	return data.Channels, revision, nil
}

func transferName(name string) string {
	return strings.ToLower(norm.NFKC.String(strings.TrimSpace(name)))
}

func validTransferText(value string) bool {
	return value != "" && strings.TrimSpace(value) == value && utf8.RuneCountInString(value) <= 255 &&
		strings.IndexFunc(value, unicode.IsControl) < 0 && !strings.ContainsAny(value, "<>\u202e\u202d")
}

func (r transferChannel) validate() error {
	if !validTransferText(r.Name) || channel.TypeValidator(r.Type) != nil || channel.StatusValidator(r.Status) != nil ||
		!validTransferText(r.BaseURL) || !slices.Contains(r.SupportedModels, r.DefaultTestModel) ||
		r.OrderingWeight < 0 || r.OrderingWeight > 100 {
		return ErrTransferInvalid
	}
	for _, values := range [][]string{r.SupportedModels, r.Tags} {
		for _, value := range values {
			if !validTransferText(value) {
				return ErrTransferInvalid
			}
		}
	}
	addr, err := url.Parse(r.BaseURL)
	if err != nil || addr.Hostname() == "" || (addr.Scheme != "https" && addr.Scheme != "http") ||
		addr.User != nil || strings.ContainsAny(r.BaseURL, "?#%@\\") {
		return ErrTransferInvalid
	}
	if r.Type == channel.TypeXaiSubscription && r.BaseURL != "https://cli-chat-proxy.grok.com/v1" {
		return ErrTransferInvalid
	}
	if isCommandCodeChannelType(r.Type) && validateCommandCodeBaseURL(r.BaseURL) != nil {
		return ErrTransferInvalid
	}
	if err := ValidateVertexAPIKeys(r.Type, r.Credentials); err != nil {
		return ErrTransferInvalid
	}
	if r.Credentials.OAuth != nil && strings.TrimSpace(r.Credentials.OAuth.AccessToken) == "" {
		return ErrTransferInvalid
	}
	for _, value := range r.Credentials.GetAllAPIKeys() {
		if strings.TrimSpace(value) == "" || strings.Contains(value, "****") || strings.Contains(value, "••••") {
			return ErrTransferInvalid
		}
	}
	return nil
}

// TransferChannels validates and creates a selection in one transaction. The
// name check includes archived rows and is repeated on commit. Every import
// is create-only and preserves the exact credentials carried in the backup.
func (svc *ChannelService) TransferChannels(ctx context.Context, req ChannelTransferRequest) (ChannelTransferResult, error) {
	user, ok := contexts.GetUser(ctx)
	if !ok || user == nil || !user.IsOwner || authz.RequireDirectUser(ctx) != nil {
		return ChannelTransferResult{}, ErrTransferForbidden
	}
	items, digest, err := req.open()
	if err != nil {
		return ChannelTransferResult{}, err
	}
	result := ChannelTransferResult{Revision: digest, Rows: make([]TransferPreviewRow, 0, len(items))}
	names := make(map[string]struct{}, len(items))
	for i := range items {
		row := &items[i]
		if err := row.validate(); err != nil {
			return ChannelTransferResult{}, err
		}
		name := transferName(row.Name)
		if _, exists := names[name]; exists {
			return ChannelTransferResult{}, ErrTransferConflict
		}
		names[name] = struct{}{}
		// Never activate an incomplete record. A channel with no credential
		// can still be archived, or completed in the editor later.
		if row.Status == channel.StatusEnabled && len(row.Credentials.GetAllCredentialRefs()) == 0 && row.Credentials.GCP == nil {
			row.Status = channel.StatusDisabled
		}
		if row.Tags == nil {
			row.Tags = []string{}
		}
		result.Rows = append(result.Rows, TransferPreviewRow{
			transferMetadata:  row.transferMetadata,
			KeyCount:          len(row.Credentials.GetAllAPIKeys()),
			HasOAuth:          row.Credentials.IsOAuth(),
			HasServiceAccount: row.Credentials.GCP != nil || len(row.Credentials.VertexServiceAccounts) > 0,
		})
	}
	check := func(ctx context.Context) error {
		existing, err := svc.entFromContext(ctx).Channel.Query().Select(channel.FieldName).Strings(ctx)
		if err != nil {
			return ErrTransferInvalid
		}
		for _, current := range existing {
			if _, found := names[transferName(current)]; found {
				return ErrTransferConflict
			}
		}
		return nil
	}
	if req.Confirm == "" {
		if err := check(ctx); err != nil {
			return ChannelTransferResult{}, err
		}
		return result, nil
	}
	err = svc.RunInTransaction(ctx, func(ctx context.Context) error {
		if err := check(ctx); err != nil {
			return err
		}
		for _, row := range items {
			in := ent.CreateChannelInput{
				Type: row.Type, Name: row.Name, BaseURL: lo.ToPtr(row.BaseURL), DefaultTestModel: row.DefaultTestModel,
				SupportedModels: row.SupportedModels, OrderingWeight: lo.ToPtr(row.OrderingWeight),
				Tags: row.Tags, Credentials: row.Credentials,
			}
			created, err := svc.createChannelInState(ctx, in, row.Status)
			if err != nil {
				return ErrTransferInvalid
			}
			if _, err := svc.ensureChannelModelPrices(ctx, created.ID, in.SupportedModels); err != nil {
				return ErrTransferInvalid
			}
		}
		return nil
	})
	if err != nil {
		return ChannelTransferResult{}, err
	}
	svc.reloadChannelsAfterCommit(ctx)
	result.Created = len(items)
	return result, nil
}
