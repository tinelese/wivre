package xfile

import (
	"testing"

	"golang.org/x/sys/windows"
)

func TestCheckPrivateACL(t *testing.T) {
	sid, err := currentSID()
	if err != nil {
		t.Fatal(err)
	}
	owner := "O:" + sid.String()
	entry := "(A;;FA;;;" + sid.String() + ")"
	for s, accept := range map[string]bool{
		owner + "D:P" + entry:                  true,
		owner + "D:" + entry:                   false,
		owner + "D:P(A;;FA;;;WD)":              false,
		owner + "D:P" + entry + "(A;;FR;;;WD)": false,
		"O:WDD:P" + entry:                      false,
		owner + "D:P":                          false,
	} {
		sd, err := windows.SecurityDescriptorFromString(s)
		if err != nil {
			t.Fatal(err)
		}
		if (checkPrivateACL(sd, sid) == nil) != accept {
			t.Error("incorrect private file ACL decision")
		}
	}
}
