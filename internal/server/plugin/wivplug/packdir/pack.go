// Package packdir builds Wivre plugin archives without depending on the
// running server. Both packer commands use the same file selection rules.
package packdir

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"

	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/syntax"

	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

const pluginEntry = "plugin.js"

var windowsDrivePattern = regexp.MustCompile(`^[A-Za-z]:`)

// Pack compiles and links static imports without executing JavaScript.
// Its input is a directory. The result contains only regular files.
func Pack(root string) ([]byte, []string, error) {
	dir, err := os.OpenRoot(root)
	if err != nil {
		return nil, nil, err
	}
	defer dir.Close()
	files, err := packImportClosure(dir)
	if err != nil {
		return nil, nil, err
	}
	tree, err := scanPackTree(dir, files)
	if err != nil {
		return nil, nil, err
	}
	for _, name := range tree.irregular {
		if _, imported := files[name]; imported || packedByLayout(name) {
			return nil, nil, fmt.Errorf("file %q %s", name, tree.reasons[name])
		}
	}
	var packed, skipped []string
	for _, name := range tree.files {
		if _, ok := files[name]; ok || packedByLayout(name) {
			packed = append(packed, name)
		} else {
			skipped = append(skipped, name)
		}
	}
	skipped = append(skipped, tree.irregular...)
	skipped = append(skipped, tree.skippedDirs...)
	if len(packed) > wivplug.MaxPackageFiles {
		return nil, nil, fmt.Errorf("plugin package exceeds %d files", wivplug.MaxPackageFiles)
	}
	total := 0
	for _, name := range packed {
		content, imported := files[name]
		if !imported {
			content, err = readPackFile(dir, name)
			if err != nil {
				return nil, nil, err
			}
			files[name] = content
		}
		total += len(content)
		if total > wivplug.MaxUncompressedBytes {
			return nil, nil, errors.New("plugin package uncompressed size exceeds 20 MiB")
		}
	}
	if len(files) != len(packed) {
		return nil, nil, errors.New("plugin files changed while packing")
	}
	if err := checkPackManifest(files); err != nil {
		return nil, nil, err
	}
	data, err := wivplug.Encode(files)
	if err != nil {
		return nil, nil, err
	}
	return data, collapseSkipped(packed, skipped), nil
}

type packTree struct {
	files       []string
	skippedDirs []string
	irregular   []string
	reasons     map[string]string
}

func scanPackTree(dir *os.Root, closure map[string][]byte) (*packTree, error) {
	tree := &packTree{reasons: map[string]string{}}
	// Only descend into layout directories and ancestors of static imports.
	// Unused development trees are reported once without reading their contents.
	importDirs := map[string]struct{}{}
	for name := range closure {
		for parent := path.Dir(name); parent != "."; parent = path.Dir(parent) {
			importDirs[parent] = struct{}{}
		}
	}
	err := fs.WalkDir(dir.FS(), ".", func(name string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		switch {
		case name == ".":
		case entry.Type()&os.ModeSymlink != 0:
			tree.irregular = append(tree.irregular, name)
			tree.reasons[name] = "is a symlink"
		case entry.IsDir():
			if _, needed := importDirs[name]; !needed && !packedByLayout(name) {
				tree.skippedDirs = append(tree.skippedDirs, name+"/")
				return fs.SkipDir
			}
		case name == "ui":
			return errors.New("ui must be a directory")
		case !entry.Type().IsRegular():
			tree.irregular = append(tree.irregular, name)
			tree.reasons[name] = "is not a regular file"
		case entry.Name() == ".DS_Store":
		default:
			tree.files = append(tree.files, name)
		}
		return nil
	})
	return tree, err
}

func packedByLayout(name string) bool {
	return name == "manifest.json" || name == pluginEntry || name == "ui" || strings.HasPrefix(name, "ui/")
}

// packImportClosure follows static imports from plugin.js on disk so that
// unrelated files are never read or packed.
func packImportClosure(dir *os.Root) (map[string][]byte, error) {
	closure := map[string][]byte{}
	modules := map[string]*moejs.Module{}
	total := 0
	if ok, err := regularPackImport(dir, pluginEntry); err != nil {
		return nil, err
	} else if !ok {
		return closure, nil
	}
	var visit func(name string) error
	visit = func(name string) error {
		if len(closure) >= wivplug.MaxPackageFiles {
			return fmt.Errorf("plugin package exceeds %d files", wivplug.MaxPackageFiles)
		}
		source, err := readPackFile(dir, name)
		if err != nil {
			return err
		}
		total += len(source)
		if total > wivplug.MaxUncompressedBytes {
			return errors.New("plugin package uncompressed size exceeds 20 MiB")
		}
		closure[name] = source
		mod, err := moejs.Compile(name, string(source))
		if err != nil {
			return err
		}
		if err := rejectTopLevelAwait(name, string(source)); err != nil {
			return err
		}
		modules[name] = mod
		for _, specifier := range mod.Requests() {
			resolved, err := resolveImport(name, specifier)
			if err != nil {
				return err
			}
			if _, seen := closure[resolved]; seen {
				continue
			}
			if ok, err := regularPackImport(dir, resolved); err != nil {
				return err
			} else if !ok {
				return fmt.Errorf("import %q does not exist in the package", specifier)
			}
			if err := visit(resolved); err != nil {
				return err
			}
		}
		return nil
	}
	if err := visit(pluginEntry); err != nil {
		return nil, err
	}
	_, err := moejs.Link(modules[pluginEntry], func(referrer moejs.Referrer, specifier string) (*moejs.Module, error) {
		from := pluginEntry
		if referrer != nil && referrer.Name() != "" {
			from = referrer.Name()
		}
		name, err := resolveImport(from, specifier)
		if err != nil {
			return nil, err
		}
		if modules[name] == nil {
			return nil, fmt.Errorf("import %q does not exist in the package", specifier)
		}
		return modules[name], nil
	})
	return closure, err
}

// regularPackImport inspects just the imported path, checking each ancestor
// before accessing descendants so symlinks cannot hide inside an unscanned tree.
func regularPackImport(dir *os.Root, name string) (bool, error) {
	parts := strings.Split(name, "/")
	for i := range parts {
		current := strings.Join(parts[:i+1], "/")
		info, err := dir.Lstat(current)
		if errors.Is(err, fs.ErrNotExist) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return false, fmt.Errorf("file %q is a symlink", current)
		}
		if !info.IsDir() && !info.Mode().IsRegular() {
			return false, fmt.Errorf("file %q is not a regular file", current)
		}
		if i == len(parts)-1 {
			return info.Mode().IsRegular() && parts[i] != ".DS_Store", nil
		}
		if !info.IsDir() {
			return false, nil
		}
	}
	return false, nil
}

func readPackFile(dir *os.Root, name string) ([]byte, error) {
	file, err := dir.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	content, err := io.ReadAll(io.LimitReader(file, wivplug.MaxPackageFileBytes+1))
	if err != nil {
		return nil, err
	}
	if len(content) > wivplug.MaxPackageFileBytes {
		return nil, fmt.Errorf("file %q exceeds 5 MiB", name)
	}
	if name == pluginEntry && len(content) > wivplug.PluginJSBytesLimit {
		return nil, errors.New("plugin.js exceeds 1 MiB")
	}
	return content, nil
}

// collapseSkipped reports a skipped path by its highest ancestor directory that
// contains no packed file, so .git or node_modules appear as one line.
func collapseSkipped(packed, skipped []string) []string {
	packedDirs := map[string]struct{}{}
	for _, name := range packed {
		for current := path.Dir(name); current != "."; current = path.Dir(current) {
			packedDirs[current] = struct{}{}
		}
	}
	seen := map[string]struct{}{}
	out := make([]string, 0, len(skipped))
	for _, name := range skipped {
		report := name
		parts := strings.Split(name, "/")
		for i := 1; i < len(parts); i++ {
			ancestor := strings.Join(parts[:i], "/")
			if _, ok := packedDirs[ancestor]; !ok {
				report = ancestor + "/"
				break
			}
		}
		if _, dup := seen[report]; dup {
			continue
		}
		seen[report] = struct{}{}
		out = append(out, report)
	}
	slices.Sort(out)
	return out
}

// Packing checks the manifest shape and UI entries without coupling the archive
// to the packer's runtime version or executing its JavaScript exports.
func checkPackManifest(files map[string][]byte) error {
	raw, ok := files["manifest.json"]
	if !ok {
		return errors.New("manifest.json is required")
	}
	if !strings.HasPrefix(strings.TrimSpace(string(raw)), "{") {
		return errors.New("invalid plugin manifest: manifest.json must be an object")
	}
	var manifest struct {
		UI *struct {
			Pages []struct {
				Entry string `json:"entry"`
			} `json:"pages"`
			Actions []struct {
				Effect struct {
					Entry string `json:"entry"`
				} `json:"effect"`
			} `json:"actions"`
		} `json:"ui"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return fmt.Errorf("invalid plugin manifest: %w", err)
	}
	if manifest.UI != nil {
		for _, action := range manifest.UI.Actions {
			if _, ok := files[action.Effect.Entry]; !ok {
				return fmt.Errorf("ui action entry %q does not exist in the package", action.Effect.Entry)
			}
		}
		for _, page := range manifest.UI.Pages {
			if _, ok := files[page.Entry]; !ok {
				return fmt.Errorf("ui page entry %q does not exist in the package", page.Entry)
			}
		}
	}
	return nil
}

func rejectTopLevelAwait(name, source string) error {
	parsed, err := syntax.ParseModule(name, source, syntax.Options{})
	if err != nil {
		return err
	}
	if !parsed.Async {
		return nil
	}
	return fmt.Errorf("%s: top-level await is not allowed", name)
}

func resolveImport(from, specifier string) (string, error) {
	if specifier == "" || strings.Contains(specifier, "\\") || strings.ContainsRune(specifier, 0) {
		return "", fmt.Errorf("import %q is not a package-relative path", specifier)
	}
	if strings.HasPrefix(specifier, "node:") {
		return "", fmt.Errorf("import %q is not a package-relative path", specifier)
	}
	if strings.HasPrefix(specifier, "/") || path.IsAbs(specifier) || windowsDrivePattern.MatchString(specifier) {
		return "", fmt.Errorf("import %q is absolute", specifier)
	}
	if !strings.HasPrefix(specifier, "./") && !strings.HasPrefix(specifier, "../") {
		return "", fmt.Errorf("import %q is not a package-relative path", specifier)
	}
	resolved := path.Clean(path.Join(path.Dir(from), specifier))
	if resolved == "." || resolved == ".." || strings.HasPrefix(resolved, "../") || strings.HasPrefix(resolved, "/") || windowsDrivePattern.MatchString(resolved) {
		return "", fmt.Errorf("import %q escapes the archive", specifier)
	}
	return resolved, nil
}
