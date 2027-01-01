package main

import (
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

var errProfileConfig = errors.New("Check config.yml before moving this workspace. Use an absolute SQLite path or an explicit server database.")

// Read only existing nodes. A migration must not invent missing keys, change
// server settings, or edit an alias shared with a different section.
func configValue(node *yaml.Node, keys ...string) *yaml.Node {
	for _, key := range keys {
		if node == nil || node.Kind != yaml.MappingNode {
			return nil
		}
		var next *yaml.Node
		for i := 0; i+1 < len(node.Content); i += 2 {
			if strings.EqualFold(node.Content[i].Value, key) {
				next = node.Content[i+1]
				break
			}
		}
		node = next
	}
	return node
}

func relativeProfilePath(base, path string) (string, bool) {
	if base == "" || !filepath.IsAbs(path) {
		return "", false
	}
	rel, err := filepath.Rel(base, path)
	return rel, err == nil && filepath.IsLocal(rel)
}

func sqliteFilePath(dsn string) (path, options string, err error) {
	raw, _, _ := strings.Cut(dsn, "?")
	options = dsn[len(raw):]
	path, uri := strings.CutPrefix(raw, "file:")
	if uri {
		path, err = url.PathUnescape(path)
		if err != nil {
			return "", "", errProfileConfig
		}
		// SQLite accepts file:///C:/... as well as file:C:/... on Windows.
		if filepath.Separator == '\\' && strings.HasPrefix(path, "///") {
			path = path[3:]
		}
	}
	path = filepath.FromSlash(path)
	if !filepath.IsAbs(path) {
		return "", "", errProfileConfig
	}
	return filepath.Clean(path), options, nil
}

// On Windows '?' is not a legal filename character. Escape the characters
// SQLite treats specially inside the URI path, leaving spaces and UTF-8 intact.
func sqliteFileURI(path string) string {
	path = strings.ReplaceAll(filepath.ToSlash(path), "%", "%25")
	return "file:" + strings.ReplaceAll(path, "#", "%23")
}

// Hold a custom in-profile SQLite database throughout the snapshot too.
// External databases are not copied. They are checked before publication.
func (fs profileFiles) openLegacyDatabase(dir string) (*os.File, error) {
	path := filepath.Join(dir, "wivre.db")
	config := filepath.Join(dir, "config.yml")
	if err := fs.checkPath(config); err != nil {
		return nil, err
	}
	cfg, err := readDBConfig(config)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, errProfileConfig
	}
	if err == nil && dbKindIndex(cfg.Dialect) == 0 {
		db, _, err := sqliteFilePath(cfg.DSN)
		if err != nil {
			return nil, err
		}
		if _, ok := relativeProfilePath(dir, db); ok {
			path = db
		}
	}
	if err := fs.checkPath(path); err != nil {
		return nil, err
	}
	return fs.openStopped(path)
}

// A moved workspace keeps custom connection strings and log destinations.
// Rewrite only paths rooted inside the previous profile. While migrating,
// work is a private staging directory and dest is its eventual location.
func (fs profileFiles) prepareConfig(work, previous, dest string, importing bool) error {
	path := filepath.Join(work, "config.yml")
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return fs.checkDatabase(work, "wivre.db", false)
	}
	if err != nil {
		return err
	}

	var doc yaml.Node
	var settings struct {
		DB dbConfig `yaml:"db"`
	}
	// YAML errors can contain arbitrary values, including credentials.
	if yaml.Unmarshal(data, &doc) != nil || len(doc.Content) != 1 || doc.Decode(&settings) != nil {
		return errProfileConfig
	}
	root := doc.Content[0]
	dsn := configValue(root, "db", "dsn")
	if dsn == nil || dsn.Kind != yaml.ScalarNode || dsn.Value == "" || dsn.Value != settings.DB.DSN {
		return errProfileConfig
	}
	changed := false
	update := func(node *yaml.Node, value string) {
		node.SetString(value)
		node.Style = yaml.DoubleQuotedStyle
		changed = true
	}
	if dbKindIndex(settings.DB.Dialect) == 0 {
		db, options, err := sqliteFilePath(dsn.Value)
		if err != nil {
			return err
		}
		if rel, ok := relativeProfilePath(previous, db); ok && !strings.EqualFold(previous, dest) {
			if dsn.Anchor != "" {
				return errProfileConfig
			}
			db = filepath.Join(dest, rel)
			update(dsn, sqliteFileURI(db)+options)
		}
		if rel, ok := relativeProfilePath(dest, db); ok {
			if err := fs.checkDatabase(work, rel, importing || changed); err != nil {
				return err
			}
		} else if err := fs.checkDatabase(filepath.Dir(db), filepath.Base(db), importing); err != nil {
			return err
		}
	}
	if log := configValue(root, "log", "file", "path"); log != nil {
		if log.Kind != yaml.ScalarNode || log.Anchor != "" {
			return errProfileConfig
		}
		if rel, ok := relativeProfilePath(previous, log.Value); ok && !strings.EqualFold(previous, dest) {
			update(log, filepath.Join(dest, rel))
		}
	}
	if changed {
		return replaceDesktopConfig(path, &doc)
	}
	return nil
}

// Never let a missing main file turn an existing local identity or a
// stranded journal into a fresh gateway. A running SQLite process must
// release its file even when no -wal or -shm happens to be visible.
func (fs profileFiles) checkDatabase(dir, name string, required bool) error {
	path := filepath.Join(dir, name)
	if err := fs.checkPath(path); err != nil {
		return err
	}
	f, err := fs.openStopped(path)
	if errors.Is(err, os.ErrNotExist) && !required {
		for _, file := range []string{ownerSecretPath(dir), path + "-wal", path + "-shm", path + "-journal"} {
			if _, err := os.Lstat(file); !errors.Is(err, os.ErrNotExist) {
				return errMissingDatabase
			}
		}
		return nil
	}
	if errors.Is(err, os.ErrNotExist) {
		return errMissingDatabase
	}
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return errMissingDatabase
	}
	return nil
}

var errMissingDatabase = errors.New("The existing workspace is missing its SQLite database. Restore the database and its matching owner file before starting Wivre.")
