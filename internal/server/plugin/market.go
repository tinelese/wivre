package plugin

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"
	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/build"
)

const (
	MarketIndexURL          = "https://raw.githubusercontent.com/tinelese/wivre-plugins/main/registry.json"
	marketRegistryPublicKey = "eso5rn4JYggiG7O9cxfJvG/rLU8LIlpOjjMFEq5DaCc"
	marketIndexMaxBytes     = 1 << 20
	marketIndexTTL          = 5 * time.Minute
	marketFetchTimeout      = 15 * time.Second
)

//go:embed catalog/*
var bundledCatalog embed.FS

// MarketEntry is one compatible plugin from a signed index.
// Only the highest compatible version is offered. UpdateFrom is the installed
// version when that version is older than the offer, or when it is not valid
// semver and differs from the offer. Equal versions and newer installs leave
// UpdateFrom empty. InstalledVersion is empty when the plugin is not installed.
type MarketEntry struct {
	RegistryID       string
	RegistryName     string
	Versions         []string
	VersionDigests   []string
	SourceConflict   bool
	SHA256           string
	ID               string
	Name             string
	Description      string
	Version          string
	AxonhubVersion   string
	InstalledVersion *string
	UpdateFrom       *string
}

// marketIndexCache is a successful index response. Failures are not stored.
type marketIndexCache struct {
	fetchedAt time.Time
	body      []byte
}

type marketVersion struct {
	Version        string
	URL            string
	SHA256         string
	AxonhubVersion string
}

type marketOffer struct {
	ID          string
	Name        string
	Description string
	Best        marketVersion
	sem         *semver.Version
}

type marketIndexData struct {
	offers   []*marketOffer
	versions map[string][]marketVersion
}

// SetMarketClient injects the HTTP client used for the index and packages.
// A nil client uses the default transport. Registries are configured by the operator.
func (m *Manager) SetMarketClient(client *http.Client) {
	m.marketMu.Lock()
	defer m.marketMu.Unlock()
	m.marketHTTP = client
}

// SetMarketClock injects the clock used for the index cache. A nil clock uses time.Now.
func (m *Manager) SetMarketClock(now func() time.Time) {
	m.marketMu.Lock()
	defer m.marketMu.Unlock()
	m.marketNow = now
}

// MarketSource binds a registry to a trusted key supplied by the operator.
type MarketSource struct {
	Bundled         bool   `json:"-"`
	ID              string `json:"id"`
	Name            string `json:"name"`
	IndexURL        string `json:"indexURL"`
	VerificationKey string `json:"verificationKey"`
}

func (s MarketSource) identity() string {
	return sha256Hex([]byte(s.ID + "\x00" + s.IndexURL + "\x00" + s.VerificationKey))
}

func marketSources() ([]MarketSource, error) {
	sources := []MarketSource{{Bundled: true, ID: "wivre-community", Name: "Wivre", IndexURL: MarketIndexURL, VerificationKey: marketRegistryPublicKey}}
	if raw := os.Getenv("WIVRE_PLUGIN_MARKETS"); raw != "" {
		sources = nil
		if err := json.Unmarshal([]byte(raw), &sources); err != nil {
			return nil, fmt.Errorf("WIVRE_PLUGIN_MARKETS: %w", err)
		}
	}
	return validateSources(sources)
}

func validateSources(sources []MarketSource) ([]MarketSource, error) {
	if len(sources) > 16 {
		return nil, errors.New("at most 16 registries are supported")
	}
	seen := map[string]bool{}
	for _, src := range sources {
		key, err := base64.RawStdEncoding.DecodeString(src.VerificationKey)
		if err != nil || len(key) != ed25519.PublicKeySize {
			return nil, fmt.Errorf("invalid verification key for registry %q", src.ID)
		}
		u, err := url.Parse(src.IndexURL)
		if err != nil || validateMarketURL(src.IndexURL) != nil || u.RawQuery != "" || u.ForceQuery || u.Path == "" {
			return nil, fmt.Errorf("invalid index URL for registry %q", src.ID)
		}
		if !regexp.MustCompile(`^[a-z][a-z0-9._-]{0,63}$`).MatchString(src.ID) || seen[src.ID] || strings.TrimSpace(src.Name) == "" {
			return nil, fmt.Errorf("invalid or duplicate registry %q", src.ID)
		}
		seen[src.ID] = true
	}
	return sources, nil
}

func (m *Manager) MarketCatalog(ctx context.Context) ([]*MarketEntry, error) {
	installed, err := m.installedMarketVersions(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]*MarketEntry, 0)
	var failures []error
	sources, err := m.activeSources(ctx)
	if err != nil {
		return nil, err
	}
	for _, source := range sources {
		index, err := m.readMarketIndex(ctx, source)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", source.ID, err))
			continue
		}
		for _, offer := range index.offers {
			entry := &MarketEntry{RegistryID: source.ID, RegistryName: source.Name, ID: offer.ID, Name: offer.Name, Description: offer.Description, Version: offer.Best.Version, AxonhubVersion: offer.Best.AxonhubVersion, SHA256: offer.Best.SHA256}
			for _, v := range index.versions[offer.ID] {
				if !slices.Contains(entry.Versions, v.Version) {
					entry.Versions = append(entry.Versions, v.Version)
					entry.VersionDigests = append(entry.VersionDigests, v.SHA256)
				}
			}
			if current, ok := installed[offer.ID]; ok {
				entry.SourceConflict = current.RegistryIdentity != source.identity()
				entry.InstalledVersion = lo.ToPtr(current.Version)
				entry.UpdateFrom = marketUpdateFrom(current.Version, offer.Best.Version)
			}
			out = append(out, entry)
		}
	}
	if len(failures) > 0 && len(out) == 0 {
		return nil, errors.Join(failures...)
	}
	return out, nil
}

func (m *Manager) InstallFromMarket(ctx context.Context, pluginID, version string, submitted, submittedNetwork *[]string) (*InstallResult, []byte, error) {
	return m.InstallFromRegistry(ctx, "", pluginID, version, submitted, submittedNetwork)
}

func (m *Manager) InstallFromRegistry(ctx context.Context, registryID, pluginID, version string, submitted, submittedNetwork *[]string) (*InstallResult, []byte, error) {
	return m.InstallPinned(ctx, registryID, pluginID, version, "", submitted, submittedNetwork)
}

func (m *Manager) InstallPinned(ctx context.Context, registryID, pluginID, version, digest string, submitted, submittedNetwork *[]string) (*InstallResult, []byte, error) {
	sources, err := m.activeSources(ctx)
	if err != nil {
		return nil, nil, err
	}
	if registryID == "" && len(sources) > 1 {
		return nil, nil, errors.New("select a plugin registry")
	}
	source, ok := lo.Find(sources, func(src MarketSource) bool { return registryID == "" || src.ID == registryID })
	if !ok {
		return nil, nil, fmt.Errorf("unknown plugin registry %q", registryID)
	}
	index, err := m.readMarketIndex(ctx, source)
	if err != nil {
		return nil, nil, err
	}
	match, ok := index.find(pluginID, version)
	if !ok {
		return nil, nil, fmt.Errorf("plugin %q version %q is not available in the market index", pluginID, version)
	}
	if digest != "" && match.SHA256 != digest {
		return nil, nil, errors.New("package changed since preview; refresh the market")
	}
	if err := validateMarketPackageURL(match.URL, source.IndexURL); err != nil {
		return nil, nil, fmt.Errorf("market package URL is not allowed: %w", err)
	}
	body, err := source.read(ctx, m, match.URL, MaxPackageBytes)
	if err != nil {
		return nil, nil, err
	}
	sum := sha256.Sum256(body)
	if hex.EncodeToString(sum[:]) != match.SHA256 {
		return nil, nil, fmt.Errorf("market package sha256 does not match the index for plugin %q version %q", pluginID, version)
	}
	pkg, err := ParsePackage(body)
	if err != nil {
		return nil, nil, err
	}
	if pkg.Manifest.ID != pluginID || pkg.Manifest.Version != match.Version {
		return nil, nil, fmt.Errorf("market package manifest does not match plugin %q version %q", pluginID, version)
	}
	result, err := m.installFromSource(ctx, body, submitted, submittedNetwork, source.identity())
	if err != nil {
		return nil, nil, err
	}
	return result, body, nil
}

func (m *Manager) readMarketIndex(ctx context.Context, source MarketSource) (*marketIndexData, error) {
	now := m.marketTime()
	m.marketMu.Lock()
	cached := m.marketCache[source]
	m.marketMu.Unlock()
	if cached != nil && !now.Before(cached.fetchedAt) && now.Sub(cached.fetchedAt) < marketIndexTTL {
		return parseFreshIndex(cached.body, source.IndexURL, now)
	}
	body, err := source.read(ctx, m, source.IndexURL, marketIndexMaxBytes)
	if err != nil {
		return nil, err
	}
	signature, err := source.read(ctx, m, source.IndexURL+".sig", 256)
	if err != nil {
		return nil, fmt.Errorf("fetch registry signature: %w", err)
	}
	public, err := base64.RawStdEncoding.DecodeString(source.VerificationKey)
	if err != nil || len(public) != ed25519.PublicKeySize {
		return nil, errors.New("invalid registry verification key")
	}
	sig, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(string(signature)))
	if err != nil || !ed25519.Verify(public, body, sig) {
		return nil, errors.New("registry signature verification failed")
	}
	index, err := parseFreshIndex(body, source.IndexURL, now)
	if err != nil {
		return nil, err
	}
	m.marketMu.Lock()
	if len(m.marketCache) >= 32 {
		clear(m.marketCache)
	}
	m.marketCache[source] = &marketIndexCache{fetchedAt: now, body: body}
	m.marketMu.Unlock()
	return index, nil
}

func (m *Manager) marketTime() time.Time {
	m.marketMu.Lock()
	now := m.marketNow
	m.marketMu.Unlock()
	if now == nil {
		return time.Now()
	}
	return now()
}

func (m *Manager) marketClient() *http.Client {
	m.marketMu.Lock()
	base := m.marketHTTP
	m.marketMu.Unlock()
	transport := http.DefaultTransport
	if base != nil && base.Transport != nil {
		transport = base.Transport
	}
	return &http.Client{
		Timeout:       marketFetchTimeout,
		Transport:     transport,
		CheckRedirect: allowGitHubMarketRedirect,
	}
}

// allowGitHubMarketRedirect follows the Release asset hop from github.com to
// release-assets.githubusercontent.com. Every other target is refused so a
// registry URL cannot send the hub to an arbitrary host.
func allowGitHubMarketRedirect(req *http.Request, via []*http.Request) error {
	if len(via) == 0 || len(via) >= 10 {
		return errors.New("market fetch stopped after 10 redirects")
	}
	if !githubMarketURL(via[len(via)-1].URL) || !githubMarketURL(req.URL) {
		return errors.New("market fetch does not follow redirects")
	}
	return nil
}

func githubMarketURL(raw *url.URL) bool {
	if raw == nil || raw.Scheme != "https" {
		return false
	}
	return githubMarketHost(raw.Hostname())
}

func githubMarketHost(host string) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	if host == "github.com" || host == "githubusercontent.com" {
		return true
	}
	return strings.HasSuffix(host, ".github.com") || strings.HasSuffix(host, ".githubusercontent.com")
}

func (s MarketSource) read(ctx context.Context, m *Manager, rawURL string, limit int) ([]byte, error) {
	if !s.Bundled {
		return m.fetchMarket(ctx, rawURL, limit)
	}
	prefix := strings.TrimSuffix(MarketIndexURL, "registry.json")
	// Preserve the original source identity across the move to packages/.
	// Only the embedded snapshot may resolve the two fixed package folders.
	name, ok := strings.CutPrefix(rawURL, prefix)
	if !ok {
		return nil, errors.New("invalid bundled package location")
	}
	switch {
	case name == "registry.json" || name == "registry.json.sig":
	case strings.HasPrefix(name, "packages/") && strings.HasSuffix(name, ".wivplug") && strings.Count(name, "/") == 1:
		name = strings.TrimPrefix(name, "packages/")
	case strings.HasPrefix(name, "legacy/") && strings.HasSuffix(name, ".axplugin") && strings.Count(name, "/") == 1:
	default:
		return nil, errors.New("invalid bundled package location")
	}
	if strings.ContainsAny(name, "\\?#%") {
		return nil, errors.New("invalid bundled package location")
	}
	b, err := bundledCatalog.ReadFile("catalog/" + name)
	if err != nil {
		return nil, err
	}
	if len(b) > limit {
		return nil, errors.New("bundled file exceeds size limit")
	}
	return b, nil
}

func (m *Manager) fetchMarket(ctx context.Context, rawURL string, limit int) ([]byte, error) {
	if err := validateMarketURL(rawURL); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fmt.Errorf("market request: %w", err)
	}
	resp, err := m.marketClient().Do(req)
	if err != nil {
		if resp != nil && resp.Body != nil {
			_ = resp.Body.Close()
		}
		return nil, fmt.Errorf("fetch market url: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("market fetch returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, int64(limit)+1))
	if err != nil {
		return nil, fmt.Errorf("read market response: %w", err)
	}
	if len(body) > limit {
		return nil, fmt.Errorf("market response exceeds %d bytes", limit)
	}
	return body, nil
}

func validateMarketURL(raw string) error {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil || parsed.Fragment != "" {
		return errors.New("market url must use https")
	}
	return nil
}

func (m *Manager) installedMarketVersions(ctx context.Context) (map[string]pluginRecord, error) {
	rows, err := m.queryRecords(ctx)
	if err != nil {
		return nil, err
	}
	installed := make(map[string]pluginRecord, len(rows))
	for _, row := range rows {
		if _, exists := installed[row.PluginID]; exists {
			continue
		}
		installed[row.PluginID] = row
	}
	return installed, nil
}

func marketUpdateFrom(installed, offered string) *string {
	installedVer, installedErr := semver.NewVersion(installed)
	offeredVer, offeredErr := semver.NewVersion(offered)
	if installedErr != nil || offeredErr != nil {
		if installed != offered {
			return lo.ToPtr(installed)
		}
		return nil
	}
	if installedVer.LessThan(offeredVer) {
		return lo.ToPtr(installed)
	}
	return nil
}

func parseFreshIndex(body []byte, indexURL string, now time.Time) (*marketIndexData, error) {
	index, err := parseMarketIndex(body, build.Version, indexURL)
	if err != nil {
		return nil, err
	}
	var envelope struct{ Expires time.Time }
	if err := json.Unmarshal(body, &envelope); err != nil || !now.Before(envelope.Expires) {
		return nil, errors.New("registry expiration missing, invalid or expired")
	}
	return index, nil
}

func parseMarketIndex(body []byte, runtime, indexURL string) (*marketIndexData, error) {
	var envelope struct {
		SchemaVersion json.RawMessage `json:"schemaVersion"`
		Plugins       json.RawMessage `json:"plugins"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		return nil, fmt.Errorf("market index is not valid JSON: %w", err)
	}
	if err := requireMarketSchemaVersion(envelope.SchemaVersion); err != nil {
		return nil, err
	}
	plugins, ok := decodeJSONArray(envelope.Plugins)
	if !ok {
		return nil, errors.New("market index plugins must be an array")
	}
	data := &marketIndexData{
		versions: map[string][]marketVersion{},
	}
	for _, rawPlugin := range plugins {
		id, name, description, versions, keep := decodeMarketPlugin(rawPlugin)
		if !keep {
			continue
		}
		for _, rawVersion := range versions {
			parsed, sem, accept := acceptMarketVersion(rawVersion, runtime, indexURL)
			if !accept {
				continue
			}
			if prev, exists := data.find(id, parsed.Version); exists {
				if prev != parsed {
					return nil, fmt.Errorf("ambiguous package for %s %s", id, parsed.Version)
				}
				continue
			}
			offer := data.offerFor(id, name, description)
			data.versions[id] = append(data.versions[id], parsed)
			if offer.sem == nil || sem.GreaterThan(offer.sem) {
				offer.Name = name
				offer.Description = description
				offer.Best = parsed
				offer.sem = sem
			}
		}
	}
	return data, nil
}

func (data *marketIndexData) offerFor(id, name, description string) *marketOffer {
	for _, offer := range data.offers {
		if offer.ID == id {
			return offer
		}
	}
	offer := &marketOffer{ID: id, Name: name, Description: description}
	data.offers = append(data.offers, offer)
	return offer
}

func (data *marketIndexData) find(pluginID, version string) (marketVersion, bool) {
	for _, item := range data.versions[pluginID] {
		if item.Version == version {
			return item, true
		}
	}
	return marketVersion{}, false
}

func requireMarketSchemaVersion(raw json.RawMessage) error {
	if len(bytes.TrimSpace(raw)) == 0 {
		return errors.New("market index schemaVersion must be 1")
	}
	var version int
	if err := json.Unmarshal(raw, &version); err != nil || version != 1 {
		return errors.New("market index schemaVersion must be 1")
	}
	return nil
}

func decodeJSONArray(raw json.RawMessage) ([]json.RawMessage, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '[' {
		return nil, false
	}
	var items []json.RawMessage
	if err := json.Unmarshal(trimmed, &items); err != nil {
		return nil, false
	}
	return items, true
}

func decodeMarketPlugin(raw json.RawMessage) (string, string, string, []json.RawMessage, bool) {
	var plugin struct {
		ID          string          `json:"id"`
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Versions    json.RawMessage `json:"versions"`
	}
	if err := json.Unmarshal(raw, &plugin); err != nil {
		return "", "", "", nil, false
	}
	id := strings.TrimSpace(plugin.ID)
	name := strings.TrimSpace(plugin.Name)
	if id == "" || name == "" {
		return "", "", "", nil, false
	}
	versions, ok := decodeJSONArray(plugin.Versions)
	if !ok {
		return "", "", "", nil, false
	}
	return id, name, plugin.Description, versions, true
}

func acceptMarketVersion(raw json.RawMessage, runtime, indexURL string) (marketVersion, *semver.Version, bool) {
	var item struct {
		Version        string `json:"version"`
		URL            string `json:"url"`
		SHA256         string `json:"sha256"`
		AxonhubVersion string `json:"axonhubVersion"`
	}
	if err := json.Unmarshal(raw, &item); err != nil {
		return marketVersion{}, nil, false
	}
	item.Version = strings.TrimSpace(item.Version)
	item.URL = strings.TrimSpace(item.URL)
	item.SHA256 = strings.TrimSpace(item.SHA256)
	item.AxonhubVersion = strings.TrimSpace(item.AxonhubVersion)
	if item.Version == "" || item.URL == "" || item.SHA256 == "" || item.AxonhubVersion == "" {
		return marketVersion{}, nil, false
	}
	if !validSHA(item.SHA256) || validateMarketPackageURL(item.URL, indexURL) != nil {
		return marketVersion{}, nil, false
	}
	parsed, err := semver.NewVersion(item.Version)
	if err != nil {
		return marketVersion{}, nil, false
	}
	if err := checkAxonhubVersion(item.AxonhubVersion, runtime); err != nil {
		return marketVersion{}, nil, false
	}
	return marketVersion{
		Version:        item.Version,
		URL:            item.URL,
		SHA256:         item.SHA256,
		AxonhubVersion: item.AxonhubVersion,
	}, parsed, true
}

// validateMarketPackageURL limits package downloads to GitHub's HTTPS
// namespace or the same host that served the signed registry. A signed index
// may point to a release asset on GitHub or to an operator-controlled mirror,
// while arbitrary cross-host downloads are rejected to keep the marketplace
// from becoming an SSRF primitive.
func validateMarketPackageURL(raw, indexURL string) error {
	if err := validateMarketURL(raw); err != nil {
		return err
	}
	pkg, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || pkg.Path == "" || pkg.RawQuery != "" || pkg.ForceQuery {
		return errors.New("market package URL must not contain a query or empty path")
	}
	registry, err := url.Parse(strings.TrimSpace(indexURL))
	if err != nil || registry.Hostname() == "" {
		return errors.New("market registry URL is invalid")
	}
	host := strings.ToLower(strings.TrimSuffix(pkg.Hostname(), "."))
	registryHost := strings.ToLower(strings.TrimSuffix(registry.Hostname(), "."))
	if host != registryHost && !githubMarketHost(host) {
		return errors.New("market package host is not trusted")
	}
	return nil
}
