package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Run the system's firewall client via the native UAC prompt. No shell, pasted
// commands, credentials or network-supplied values are involved.
type shellExecuteInfo struct {
	size, mask                    uint32
	window                        windows.Handle
	verb, file, params, directory *uint16
	show                          int32
	instance                      windows.Handle
	idList, class, classKey       uintptr
	hotKey                        uint32
	icon                          uintptr
	process                       windows.Handle
}

func firewallArguments(program string, enable bool, port int) []string {
	hash := sha256.Sum256([]byte(program))
	name := fmt.Sprintf("name=Wivre.LocalAPI.%x", hash[:8])
	args := []string{"advfirewall", "firewall"}
	if !enable {
		return append(args, "delete", "rule", name, "dir=in", "program="+program)
	}
	return append(args, "add", "rule", name, "dir=in", "action=allow", "protocol=TCP", "localport="+strconv.Itoa(port), "program="+program, "profile=private", "remoteip=LocalSubnet", "enable=yes")
}

func updateFirewall(enable bool, port int) error {
	if port < 1 || port > 65535 {
		return errors.New("invalid port")
	}
	dir, err := windows.GetSystemDirectory()
	if err != nil {
		return err
	}
	program, err := os.Executable()
	if err != nil {
		return err
	}
	cmd := windows.ComposeCommandLine(firewallArguments(program, enable, port))
	params, err := windows.UTF16PtrFromString(cmd)
	if err != nil {
		return err
	}
	file, err := windows.UTF16PtrFromString(filepath.Join(dir, "netsh.exe"))
	if err != nil {
		return err
	}
	cwd, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	verb, _ := windows.UTF16PtrFromString("runas")
	// SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC
	info := shellExecuteInfo{mask: 0x40 | 0x100, verb: verb, file: file, params: params, directory: cwd, show: 1}
	info.size = uint32(unsafe.Sizeof(info))
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	proc := windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")
	ok, _, err := proc.Call(uintptr(unsafe.Pointer(&info)))
	if ok == 0 {
		return err
	}
	if info.process == 0 {
		return errors.New("no firewall process handle")
	}
	defer windows.CloseHandle(info.process)
	status, err := windows.WaitForSingleObject(info.process, 60000)
	if err != nil || status != windows.WAIT_OBJECT_0 {
		return errors.New("firewall update did not finish")
	}
	var code uint32
	if err = windows.GetExitCodeProcess(info.process, &code); err != nil {
		return err
	}
	if code != 0 {
		return errors.New("firewall rejected the rule")
	}
	return nil
}
