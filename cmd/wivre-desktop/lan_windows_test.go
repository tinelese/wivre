package main

import (
	"slices"
	"testing"
)

func TestFirewallScope(t *testing.T) {
	exe := `C:\Program Files\Wivre\Wivre.exe`
	add := firewallArguments(exe, true, 18090)
	for _, expected := range []string{"profile=private", "remoteip=LocalSubnet", "dir=in", "protocol=TCP", "localport=18090", "program=" + exe} {
		if !slices.Contains(add, expected) {
			t.Fatalf("missing %s", expected)
		}
	}
	remove := firewallArguments(exe, false, 18090)
	if remove[4] != add[4] || !slices.Contains(remove, "program="+exe) || !slices.Contains(remove, "delete") {
		t.Fatal(remove)
	}
}
