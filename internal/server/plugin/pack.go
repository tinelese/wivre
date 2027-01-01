package plugin

import "github.com/tinelese/wivre/internal/server/plugin/wivplug/packdir"

// PackDirectory archives original plugin files after compiling and linking their
// static imports with the same moejs parser used during installation. It does
// not execute plugin code; runtime and manifest compatibility checks happen at
// installation. Only manifest.json, files under ui/, plugin.js, and files that
// plugin.js reaches through static relative imports are packed. Every other
// path is left out and returned in skipped, collapsed to its highest directory
// that holds no packed file. .DS_Store files are left out without being listed.
func PackDirectory(root string) ([]byte, []string, error) {
	return packdir.Pack(root)
}
