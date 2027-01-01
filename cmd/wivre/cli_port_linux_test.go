package main

import (
	"fmt"
	"io"
	"os"
	"strings"
	"testing"

	"golang.org/x/sys/unix"

	"github.com/tinelese/wivre/internal/server"
)

func TestServePortPromptRequiresAllTerminalStreams(t *testing.T) {
	t.Setenv("WIVRE_SERVER_PORT", "")
	master, err := os.OpenFile("/dev/ptmx", os.O_RDWR|unix.O_NOCTTY, 0)
	if err != nil {
		t.Skipf("PTY unavailable: %v", err)
	}
	defer master.Close()
	fd := int(master.Fd())
	if err := unix.IoctlSetPointerInt(fd, unix.TIOCSPTLCK, 0); err != nil {
		t.Fatal(err)
	}
	n, err := unix.IoctlGetInt(fd, unix.TIOCGPTN)
	if err != nil {
		t.Fatal(err)
	}
	tty, err := os.OpenFile(fmt.Sprintf("/dev/pts/%d", n), os.O_RDWR|unix.O_NOCTTY, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer tty.Close()

	cfg := server.Config{Port: 8090}
	cli := commandLine{stdin: tty, stdout: tty, stderr: tty}
	if cli.serverPortPrompt(cfg, false) == nil {
		t.Fatal("interactive foreground terminal did not allow a prompt")
	}
	for _, c := range []commandLine{
		{stdin: strings.NewReader("9000\n"), stdout: tty, stderr: tty},
		{stdin: tty, stdout: io.Discard, stderr: tty},
		{stdin: tty, stdout: tty, stderr: io.Discard},
		{stdin: tty, stdout: tty, stderr: tty, json: true},
	} {
		if c.serverPortPrompt(cfg, false) != nil {
			t.Fatal("redirected stream or JSON output allowed a prompt")
		}
	}
}
