package main

import (
	"slices"
	"testing"
)

func TestFirewallScope(t *testing.T) {
	exe := `C:\Program Files\Wivre\Wivre.exe`
	add := firewallArguments(exe, true, 18090, false)
	for _, expected := range []string{"profile=private", "remoteip=LocalSubnet", "dir=in", "protocol=TCP", "localport=18090", "program=" + exe} {
		if !slices.Contains(add, expected) {
			t.Fatalf("missing %s", expected)
		}
	}
	change := firewallArguments(exe, true, 19090, true)
	for _, expected := range []string{"set", "new", add[4], "profile=private", "remoteip=LocalSubnet", "dir=in", "protocol=TCP", "localport=19090", "program=" + exe} {
		if !slices.Contains(change, expected) {
			t.Fatalf("updating the app rule dropped %s", expected)
		}
	}
	if slices.Contains(change, "add") || slices.Contains(change, "localport=18090") || firewallName(exe) == firewallName(exe+".old") {
		t.Fatal(change)
	}
	remove := firewallArguments(exe, false, 18090, false)
	if remove[4] != add[4] || !slices.Contains(remove, "program="+exe) || !slices.Contains(remove, "delete") {
		t.Fatal(remove)
	}
}
