package plugin

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

const (
	// MaxPackageBytes is the maximum size of an installable package.
	MaxPackageBytes      = wivplug.MaxPackageBytes
	MaxUncompressedBytes = wivplug.MaxUncompressedBytes
	MaxPackageFiles      = wivplug.MaxPackageFiles
	MaxPackageFileBytes  = wivplug.MaxPackageFileBytes
	// MaxPluginJSBytes is the maximum size of the root plugin.js entry.
	// Other files, including ui/plugin.js, keep MaxPackageFileBytes.
	MaxPluginJSBytes = wivplug.MaxPluginJSBytes
)

var windowsDrivePattern = regexp.MustCompile(`^[A-Za-z]:`)

// Package is a validated .wivplug archive.
type Package struct {
	Manifest objects.PluginManifest
	SHA256   string
	Files    []string
}

// ParsePackage detects the container by content, validates manifest.json, and
// returns the SHA-256 of the original bytes. If present, the root plugin.js
// module is compiled, linked and run to check its named exports.
func ParsePackage(data []byte) (*Package, error) {
	contents, err := readPackage(data)
	if err != nil {
		return nil, err
	}
	manifestBytes, ok := contents.sources["manifest.json"]
	if !ok {
		return nil, errors.New("manifest.json is required")
	}
	manifest, err := ParseManifest(manifestBytes, build.Version)
	if err != nil {
		return nil, fmt.Errorf("invalid plugin manifest: %w", err)
	}

	var prog *pluginProgram
	if contents.hasPluginJS() {
		prog, err = compilePluginSources(contents)
		if err != nil {
			return nil, err
		}
	}
	if err := rejectDisallowed(contents, prog.closure()); err != nil {
		return nil, err
	}
	fileSet := make(map[string]struct{}, len(contents.files))
	for _, name := range contents.files {
		fileSet[name] = struct{}{}
	}
	if manifest.UI != nil {
		for _, entry := range manifest.UI.Entries() {
			if _, ok := fileSet[entry]; !ok {
				return nil, fmt.Errorf("ui page entry %q does not exist in the package", entry)
			}
		}
	}
	if prog != nil {
		exports, err := prog.namedExports()
		if err != nil {
			return nil, err
		}
		if err := ValidateExports(manifest, exports); err != nil {
			return nil, err
		}
	} else if err := ValidateExports(manifest, nil); err != nil {
		return nil, err
	}

	sum := sha256.Sum256(data)
	names := slices.Clone(contents.files)
	slices.Sort(names)
	return &Package{
		Manifest: *manifest,
		SHA256:   hex.EncodeToString(sum[:]),
		Files:    names,
	}, nil
}

// ExtractPackageUI streams ui/ files from a package into dest.
// Files are expanded individually and closed before opening the next one.
// Root plugin.js is checked as the backend entry and is not written.
// ui/plugin.js is a UI asset and is written. The same path and size checks as ParsePackage apply.
func ExtractPackageUI(data []byte, dest string) ([]string, error) {
	contents, err := readPackage(data)
	if err != nil {
		return nil, err
	}
	if _, err := compileContents(contents); err != nil {
		return nil, err
	}
	return contents.writeUI(dest)
}

// packageContents is one validated container before allow-list and manifest checks.
// sources keeps non-UI file bytes. UI bytes are read only when plugin.js imports them.
type packageContents struct {
	assets  map[string]wivplug.File
	sources map[string][]byte
	files   []string
	uiFiles []string
}

func (c *packageContents) hasPluginJS() bool {
	if c == nil {
		return false
	}
	_, ok := c.sources[pluginEntry]
	return ok
}

// UI files are expanded and cached only if plugin.js imports them.
func (c *packageContents) lookupSource(name string) ([]byte, bool, error) {
	if c == nil {
		return nil, false, nil
	}
	if content, ok := c.sources[name]; ok {
		return content, true, nil
	}
	file, ok := c.assets[name]
	if !ok {
		return nil, false, nil
	}
	content, err := file.Bytes()
	if err != nil {
		return nil, false, err
	}
	c.sources[name] = content
	return content, true, nil
}

func readPackage(data []byte) (*packageContents, error) {
	if len(data) == 0 {
		return nil, errors.New("plugin package is empty")
	}
	files, err := wivplug.Open(data)
	if err != nil {
		return nil, err
	}
	contents := &packageContents{sources: map[string][]byte{}, assets: map[string]wivplug.File{}}
	for _, file := range files {
		contents.files = append(contents.files, file.Name)
		if strings.HasPrefix(file.Name, "ui/") {
			contents.uiFiles = append(contents.uiFiles, file.Name)
			contents.assets[file.Name] = file
			continue
		}
		content, err := file.Bytes()
		if err != nil {
			return nil, err
		}
		contents.sources[file.Name] = content
	}
	return contents, nil
}

// rejectDisallowed allows manifest.json, ui/**, and the static import closure.
func rejectDisallowed(contents *packageContents, closure map[string]struct{}) error {
	if contents == nil {
		return errors.New("plugin package is empty")
	}
	for _, name := range contents.files {
		if name == "manifest.json" || strings.HasPrefix(name, "ui/") {
			continue
		}
		if _, ok := closure[name]; ok {
			continue
		}
		return fmt.Errorf("file %q is not allowed in a plugin package", name)
	}
	return nil
}

func (c *packageContents) writeUI(dest string) ([]string, error) {
	if err := os.MkdirAll(dest, 0o700); err != nil {
		return nil, fmt.Errorf("create plugin directory: %w", err)
	}
	root, err := os.OpenRoot(dest)
	if err != nil {
		return nil, fmt.Errorf("open plugin directory: %w", err)
	}
	defer root.Close()
	if err := root.Chmod(".", 0o700); err != nil {
		return nil, fmt.Errorf("set plugin directory permissions: %w", err)
	}
	written := make([]string, 0, len(c.uiFiles))
	for _, name := range c.uiFiles {
		file, ok := c.assets[name]
		if !ok {
			return nil, fmt.Errorf("file %q is not in the plugin package", name)
		}
		if err := writeUIFile(root, file, name); err != nil {
			return nil, err
		}
		written = append(written, name)
	}
	slices.Sort(written)
	return written, nil
}

func writeUIFile(root *os.Root, file wivplug.File, name string) error {
	parent := path.Dir(name)
	if err := root.MkdirAll(parent, 0o700); err != nil {
		return fmt.Errorf("create directory for %q: %w", name, err)
	}
	if err := root.Chmod(parent, 0o700); err != nil {
		return fmt.Errorf("set directory permissions for %q: %w", name, err)
	}
	reader, err := file.Open()
	if err != nil {
		return fmt.Errorf("read file %q: %w", name, err)
	}
	defer reader.Close()
	out, err := root.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600)
	if err != nil {
		return fmt.Errorf("write file %q: %w", name, err)
	}
	n, err := io.Copy(out, io.LimitReader(reader, MaxPackageFileBytes+1))
	if n > MaxPackageFileBytes {
		err = errors.New("file exceeds 5 MiB")
	}
	if err = errors.Join(err, out.Close()); err != nil {
		_ = root.Remove(name)
		return fmt.Errorf("write file %q: %w", name, err)
	}
	return nil
}

func safeJoin(root, name string) (string, error) {
	if name == "" || strings.Contains(name, "\\") || strings.ContainsRune(name, 0) {
		return "", fmt.Errorf("file path %q is not allowed", name)
	}
	cleaned := path.Clean(name)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") || path.IsAbs(cleaned) {
		return "", fmt.Errorf("file path %q escapes the archive", name)
	}
	target := filepath.Join(root, filepath.FromSlash(cleaned))
	rel, err := filepath.Rel(root, target)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("file path %q escapes the archive", name)
	}
	return target, nil
}
