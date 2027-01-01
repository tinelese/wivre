package main

import "github.com/tinelese/wivre/internal/server/plugin/wivplug/packdir"

// The standalone command performs the same static checks as PackDirectory.
// It does not run plugin.js or depend on the server runtime.
func packDirectory(root string) ([]byte, []string, error) {
	return packdir.Pack(root)
}
