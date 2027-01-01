// Command wivre-plugin prepares immutable plugin packages and signed static catalogs.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/pkg/xfile"
	"github.com/tinelese/wivre/internal/server/plugin"
	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

const help = `wivre-plugin keygen NEW-KEY-DIRECTORY
wivre-plugin init DIRECTORY PLUGIN-ID
wivre-plugin validate|test DIRECTORY
wivre-plugin dev DIRECTORY
wivre-plugin pack DIRECTORY FILE.wivplug
wivre-plugin pack-legacy DIRECTORY FILE.axplugin
wivre-plugin passgen NEW-PASSPHRASE-FILE
wivre-plugin seal INPUT.wivplug OUTPUT.wivplug PASSPHRASE-FILE
wivre-plugin unseal INPUT.wivplug OUTPUT.wivplug PASSPHRASE-FILE
wivre-plugin verify FILE EXPECTED-SHA256 [PASSPHRASE-FILE]
wivre-plugin publish NEW-DIRECTORY HTTPS-BASE PRIVATE-KEY PACKAGE...

passgen writes a random passphrase to a new owner-only file. Keep it separate
from the package and signing key. A supplied passphrase must be one line of
12–4096 bytes in an owner-only file.
seal and unseal preserve the exact package bytes without running plugin code.
verify checks the SHA-256 of the supplied file before parsing the plugin.
Private packages must be unsealed locally before installation or publication.
publish signs a local catalog. It never uploads files or contacts a registry.`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 || args[0] == "--help" {
		fmt.Println(help)
		return nil
	}
	if len(args) < 2 {
		return errors.New(help)
	}
	switch args[0] {
	case "keygen":
		if len(args) != 2 {
			return errors.New(help)
		}
		public, private, err := ed25519.GenerateKey(nil)
		if err != nil {
			return err
		}
		if err := os.Mkdir(args[1], 0700); err != nil {
			return err
		}
		if err := xfile.WritePrivate(filepath.Join(args[1], "registry.key"), []byte(base64.RawStdEncoding.EncodeToString(private)+"\n")); err != nil {
			return err
		}
		return writeNew(filepath.Join(args[1], "registry.pub"), []byte(base64.RawStdEncoding.EncodeToString(public)+"\n"))
	case "init":
		if len(args) != 3 {
			return errors.New(help)
		}
		b, err := json.MarshalIndent(map[string]any{"schemaVersion": 1, "id": args[2], "name": "My provider", "version": "1.0.0", "axonhubVersion": "^1.0.0", "pluginApiVersion": 1, "providers": []map[string]any{{"id": "default", "protocol": "openai", "name": "My provider", "baseURL": "https://example.invalid/v1", "models": []string{"example-model"}}}}, "", "  ")
		if err != nil {
			return err
		}
		if _, err := plugin.ParseManifest(b, build.Version); err != nil {
			return err
		}
		if err := os.Mkdir(args[1], 0755); err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(args[1], "manifest.json"), append(b, '\n'), 0644)
	case "validate", "test", "pack", "pack-legacy", "dev":
		packing := args[0] == "pack" || args[0] == "pack-legacy"
		if (packing && len(args) != 3) || (!packing && len(args) != 2) {
			return errors.New(help)
		}
		buildPackage := archive
		if args[0] == "pack-legacy" {
			if filepath.Ext(args[2]) != ".axplugin" {
				return errors.New("expected a .axplugin output path")
			}
			buildPackage = archiveLegacy
		} else if packing && filepath.Ext(args[2]) != wivplug.Extension {
			return errors.New("expected a .wivplug output path (use pack-legacy for .axplugin)")
		}
		last := ""
		for {
			data, err := buildPackage(args[1])
			if err == nil {
				var pkg *plugin.Package
				pkg, err = plugin.ParsePackage(data)
				if err == nil && last != pkg.SHA256 {
					if packing {
						if err := writeNew(args[2], data); err != nil {
							return err
						}
					}
					fmt.Println(pkg.Manifest.ID, pkg.Manifest.Version, pkg.SHA256)
					last = pkg.SHA256
				}
			}
			if args[0] != "dev" {
				return err
			}
			if err != nil && last != err.Error() {
				fmt.Fprintln(os.Stderr, err)
				last = err.Error()
			}
			time.Sleep(time.Second)
		}
	case "passgen":
		if len(args) != 2 {
			return errors.New(help)
		}
		return createPassphrase(args[1])
	case "seal", "unseal":
		if len(args) != 4 {
			return errors.New(help)
		}
		return transfer(args[0], args[1], args[2], args[3])
	case "verify":
		if len(args) != 3 && len(args) != 4 {
			return errors.New(help)
		}
		data, err := readPackage(args[1])
		if err != nil {
			return err
		}
		// Verify archive bytes before compiling any declared plugin modules.
		digest := fmt.Sprintf("%x", sha256.Sum256(data))
		if !strings.EqualFold(digest, args[2]) {
			return errors.New("package digest mismatch")
		}
		if len(args) == 4 {
			data, err = withPassphrase(data, args[3], wivplug.Unseal)
			if err != nil {
				return err
			}
			defer clear(data)
		}
		pkg, err := plugin.ParsePackage(data)
		if err != nil {
			return err
		}
		fmt.Println(pkg.Manifest.ID, pkg.Manifest.Version, digest)
		return nil
	case "publish":
		if len(args) < 5 {
			return errors.New(help)
		}
		return publish(args[1], args[2], args[3], args[4:])
	default:
		return errors.New(help)
	}
}

func writeNew(path string, b []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	if _, err = f.Write(b); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}

func readPackage(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, int64(wivplug.MaxSealedBytes)+1))
	if err != nil {
		return nil, err
	}
	if len(data) > wivplug.MaxSealedBytes {
		return nil, errors.New("plugin package exceeds the transfer size limit")
	}
	return data, nil
}

func archive(root string) ([]byte, error) {
	data, _, err := plugin.PackDirectory(root)
	if err != nil {
		return nil, err
	}
	files, err := wivplug.Open(data)
	if err != nil {
		return nil, err
	}
	for _, file := range files {
		for part := range strings.SplitSeq(file.Name, "/") {
			if strings.HasPrefix(part, ".") || part == "node_modules" {
				return nil, fmt.Errorf("hidden resource %s", file.Name)
			}
		}
	}
	return data, nil
}

// archiveLegacy retains the original ZIP layout and ordering for explicit
// compatibility exports and reproducible recovery of signed releases.
func archiveLegacy(root string) ([]byte, error) {
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	count, total := 0, int64(0)
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if path != root && (strings.HasPrefix(d.Name(), ".") || d.Name() == "node_modules") {
				return filepath.SkipDir
			}
			return nil
		}
		name, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		name = filepath.ToSlash(name)
		if !d.Type().IsRegular() {
			return fmt.Errorf("unsupported file %s", name)
		}
		if name != "manifest.json" && name != "plugin.js" && !strings.HasPrefix(name, "ui/") && !(strings.HasPrefix(name, "lib/") && strings.HasSuffix(name, ".js")) {
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			return fmt.Errorf("hidden resource %s", name)
		}
		count++
		info, err := d.Info()
		if err != nil {
			return err
		}
		total += info.Size()
		if info.Size() > plugin.MaxPackageFileBytes || count > plugin.MaxPackageFiles || total > plugin.MaxUncompressedBytes {
			return errors.New("package limit exceeded")
		}
		dst, err := w.Create(name)
		if err != nil {
			return err
		}
		src, err := os.Open(path)
		if err != nil {
			return err
		}
		defer src.Close()
		n, err := io.Copy(dst, io.LimitReader(src, info.Size()+1))
		if err != nil {
			return err
		}
		if n != info.Size() {
			return errors.New("resource changed while packing")
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if err := w.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

type entry struct {
	ID          string              `json:"id"`
	Name        string              `json:"name"`
	Description string              `json:"description"`
	Versions    []map[string]string `json:"versions"`
}

func publish(out, base, keyFile string, paths []string) error {
	u, err := url.Parse(base)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return errors.New("expected HTTPS base URL")
	}
	files := map[string][]byte{}
	items := map[string]*entry{}
	releases := map[[2]string]bool{}
	versions := map[string]*semver.Version{}
	latest := map[string]*semver.Version{}
	var ids []string
	for _, path := range paths {
		data, err := readPackage(path)
		if err != nil {
			return err
		}
		pkg, err := plugin.ParsePackage(data)
		if err != nil {
			return err
		}
		m := pkg.Manifest
		extension := ".axplugin"
		if wivplug.HasMagic(data) {
			extension = wivplug.Extension
		}
		name := m.ID + "-" + m.Version + extension
		if filepath.Base(name) != name || strings.ContainsAny(name, "\\?#") {
			return errors.New("invalid package filename")
		}
		key := [2]string{m.ID, m.Version}
		if _, found := files[name]; found || releases[key] {
			return fmt.Errorf("duplicate release %q", name)
		}
		releases[key] = true
		files[name] = data
		version, err := semver.NewVersion(m.Version)
		if err != nil {
			return fmt.Errorf("invalid release version: %w", err)
		}
		versions[m.Version] = version
		if items[m.ID] == nil {
			items[m.ID] = &entry{ID: m.ID}
			ids = append(ids, m.ID)
		}
		if current := latest[m.ID]; current == nil || version.GreaterThan(current) ||
			(version.Equal(current) && m.Version > current.Original()) {
			latest[m.ID] = version
			items[m.ID].Name = m.Name
			items[m.ID].Description = m.Description
		}
		items[m.ID].Versions = append(items[m.ID].Versions, map[string]string{"version": m.Version, "url": strings.TrimRight(base, "/") + "/" + url.PathEscape(name), "sha256": pkg.SHA256, "axonhubVersion": m.AxonhubVersion})
	}
	sort.Strings(ids)
	var listing []*entry
	for _, id := range ids {
		releases := items[id].Versions
		sort.Slice(releases, func(i, j int) bool {
			a, b := releases[i]["version"], releases[j]["version"]
			if versions[a].Equal(versions[b]) {
				return a < b
			}
			return versions[a].LessThan(versions[b])
		})
		listing = append(listing, items[id])
	}
	now := time.Now().UTC().Truncate(time.Second)
	body, err := json.MarshalIndent(map[string]any{"schemaVersion": 1, "generatedAt": now, "expires": now.AddDate(0, 3, 0), "plugins": listing}, "", "  ")
	if err != nil {
		return err
	}
	if len(body) >= 1<<20 {
		return errors.New("catalog limit exceeded")
	}
	body = append(body, '\n')
	raw, err := xfile.ReadPrivate(keyFile, 256)
	if err != nil {
		return err
	}
	defer clear(raw)
	key, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	defer clear(key)
	if err != nil || len(key) != ed25519.PrivateKeySize {
		return errors.New("invalid Ed25519 signing key")
	}
	private := ed25519.PrivateKey(key)
	pub := private.Public().(ed25519.PublicKey)
	signature := ed25519.Sign(private, body)
	if !ed25519.Verify(pub, body, signature) {
		return errors.New("registry signature self-check failed")
	}
	files["registry.json"] = body
	files["registry.json.sig"] = []byte(base64.RawStdEncoding.EncodeToString(signature) + "\n")
	files["registry.pub"] = []byte(base64.RawStdEncoding.EncodeToString(pub) + "\n")
	if err := os.Mkdir(out, 0755); err != nil {
		return err
	}
	for name, b := range files {
		if err := writeNew(filepath.Join(out, name), b); err != nil {
			return err
		}
	}
	fmt.Println("Prepared", len(items), "plugins in", out)
	return nil
}
