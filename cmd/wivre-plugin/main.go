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

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/server/plugin"
)

const help = `wivre-plugin keygen NEW-KEY-DIRECTORY
wivre-plugin init DIRECTORY PLUGIN-ID
wivre-plugin validate|test DIRECTORY
wivre-plugin dev DIRECTORY
wivre-plugin pack DIRECTORY FILE.axplugin
wivre-plugin verify FILE.axplugin EXPECTED-SHA256
wivre-plugin publish NEW-DIRECTORY HTTPS-BASE PRIVATE-KEY PACKAGE.axplugin...
publish creates a local, signed release candidate. No network or git operations.`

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
		if err := writeMode(filepath.Join(args[1], "registry.key"), []byte(base64.RawStdEncoding.EncodeToString(private)+"\n"), 0600); err != nil {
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
	case "validate", "test", "pack", "dev":
		if (args[0] == "pack" && len(args) != 3) || (args[0] != "pack" && len(args) != 2) {
			return errors.New(help)
		}
		last := ""
		for {
			data, err := archive(args[1])
			if err == nil {
				var pkg *plugin.Package
				pkg, err = plugin.ParsePackage(data)
				if err == nil && last != pkg.SHA256 {
					fmt.Println(pkg.Manifest.ID, pkg.Manifest.Version, pkg.SHA256)
					last = pkg.SHA256
					if args[0] == "pack" {
						return writeNew(args[2], data)
					}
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
	case "verify":
		if len(args) != 3 {
			return errors.New(help)
		}
		data, err := readPackage(args[1])
		if err != nil {
			return err
		}
		// Verify archive bytes before compiling any declared plugin modules.
		if fmt.Sprintf("%x", sha256.Sum256(data)) != args[2] {
			return errors.New("package digest mismatch")
		}
		pkg, err := plugin.ParsePackage(data)
		if err != nil {
			return err
		}
		fmt.Println(pkg.Manifest.ID, pkg.Manifest.Version, pkg.SHA256)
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
	return writeMode(path, b, 0644)
}
func writeMode(path string, b []byte, mode fs.FileMode) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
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
	return io.ReadAll(io.LimitReader(f, plugin.MaxPackageBytes+1))
}
func archive(root string) ([]byte, error) {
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
		name := m.ID + "-" + m.Version + ".axplugin"
		if filepath.Base(name) != name || strings.ContainsAny(name, "\\?#") {
			return errors.New("invalid package filename")
		}
		if _, found := files[name]; found {
			return fmt.Errorf("duplicate release %q", name)
		}
		files[name] = data
		if items[m.ID] == nil {
			items[m.ID] = &entry{ID: m.ID, Name: m.Name, Description: m.Description}
			ids = append(ids, m.ID)
		}
		items[m.ID].Versions = append(items[m.ID].Versions, map[string]string{"version": m.Version, "url": strings.TrimRight(base, "/") + "/" + url.PathEscape(name), "sha256": pkg.SHA256, "axonhubVersion": m.AxonhubVersion})
	}
	sort.Strings(ids)
	var listing []*entry
	for _, id := range ids {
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
	meta, err := os.Lstat(keyFile)
	if err != nil {
		return err
	}
	if meta.Mode().Perm()&0077 != 0 || !meta.Mode().IsRegular() || meta.Size() > 256 {
		return errors.New("use an owner-only signing key file")
	}
	raw, err := os.ReadFile(keyFile)
	if err != nil {
		return err
	}
	key, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(string(raw)))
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
