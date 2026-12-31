package xfile

import (
	"os"
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"
)

func currentSID() (*windows.SID, error) {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return nil, err
	}
	return user.User.Sid, nil
}

// Install a protected ACL before file creation. Windows FileMode only reports
// the read-only attribute and cannot establish owner-only access.
func newPrivate(path string) (*os.File, error) {
	user, err := currentSID()
	if err != nil {
		return nil, err
	}
	sid := user.String()
	sd, err := windows.SecurityDescriptorFromString("O:" + sid + "D:P(A;;FA;;;" + sid + ")")
	if err != nil {
		return nil, err
	}
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	attrs := windows.SecurityAttributes{SecurityDescriptor: sd}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	h, err := windows.CreateFile(name, windows.GENERIC_WRITE|windows.READ_CONTROL, 0, &attrs, windows.CREATE_NEW, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, &os.PathError{Op: "create private file", Path: path, Err: err}
	}
	return os.NewFile(uintptr(h), path), nil
}

func checkPrivate(f *os.File) error {
	sid, err := currentSID()
	if err != nil {
		return err
	}
	sd, err := windows.GetSecurityInfo(windows.Handle(f.Fd()), windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	runtime.KeepAlive(f)
	if err != nil {
		return err
	}
	return checkPrivateACL(sd, sid)
}

func checkPrivateACL(sd *windows.SECURITY_DESCRIPTOR, sid *windows.SID) error {
	flags, _, err := sd.Control()
	if err != nil || flags&windows.SE_DACL_PROTECTED == 0 {
		return errNotPrivate
	}
	owner, _, err := sd.Owner()
	if err != nil || owner == nil || !sid.Equals(owner) {
		return errNotPrivate
	}
	acl, _, err := sd.DACL()
	if err != nil || acl == nil || acl.AceCount != 1 {
		return errNotPrivate
	}
	var ace *windows.ACCESS_ALLOWED_ACE
	if err := windows.GetAce(acl, 0, &ace); err != nil {
		return err
	}
	if ace.Header.AceType != windows.ACCESS_ALLOWED_ACE_TYPE || ace.Header.AceFlags != 0 ||
		!sid.Equals((*windows.SID)(unsafe.Pointer(&ace.SidStart))) {
		return errNotPrivate
	}
	return nil
}
