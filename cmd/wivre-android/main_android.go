//go:build android && cgo

package main

/*
#include <jni.h>
#include <stdlib.h>

static const char* read_string(JNIEnv *env, jstring s) {
    return (*env)->GetStringUTFChars(env, s, NULL);
}
static void release_string(JNIEnv *env, jstring s, const char* raw) {
    (*env)->ReleaseStringUTFChars(env, s, raw);
}
static jstring java_string(JNIEnv *env, const char *text) {
    return (*env)->NewStringUTF(env, text);
}
*/
import "C"

import (
	"errors"
	"net"
	"os"
	"path/filepath"
	"runtime/debug"
	"sync"
	"syscall"
	"unsafe"

	"github.com/tinelese/wivre/internal/mobile"
)

var gate *mobile.Gateway
var lock sync.Mutex

func main() {}

func result(env *C.JNIEnv, value string) C.jstring {
	raw := C.CString(value)
	defer C.free(unsafe.Pointer(raw))
	return C.java_string(env, raw)
}

//export Java_io_github_tinelese_wivre_GatewayService_nativeOpen
func Java_io_github_tinelese_wivre_GatewayService_nativeOpen(env *C.JNIEnv, _ C.jclass, directory C.jstring, port C.jint, locale C.jstring) (out C.jstring) {
	lock.Lock()
	defer lock.Unlock()
	defer func() {
		if recover() != nil {
			out = result(env, "failed")
		}
	}()
	if gate == nil {
		raw := C.read_string(env, directory)
		if raw == nil {
			return result(env, "failed")
		}
		dir := C.GoString(raw)
		C.release_string(env, directory, raw)
		if !filepath.IsAbs(dir) || os.Chdir(dir) != nil || os.Setenv("HOME", dir) != nil || os.Setenv("TMPDIR", dir) != nil {
			return result(env, "storage")
		}
		debug.SetMemoryLimit(240 << 20)
		language := "en"
		if rawLanguage := C.read_string(env, locale); rawLanguage != nil {
			language = C.GoString(rawLanguage)
			C.release_string(env, locale, rawLanguage)
		}
		var err error
		gate, err = mobile.New(dir, int(port), language)
		if errors.Is(err, syscall.EADDRINUSE) {
			return result(env, "busy")
		}
		if err != nil {
			return result(env, "startup")
		}
	}
	path, err := gate.Open()
	if errors.Is(err, net.ErrClosed) {
		return result(env, "listener")
	}
	if err != nil {
		return result(env, "account")
	}
	return result(env, path)
}

//export Java_io_github_tinelese_wivre_GatewayService_nativeStop
func Java_io_github_tinelese_wivre_GatewayService_nativeStop(env *C.JNIEnv, _ C.jclass) {
	lock.Lock()
	defer lock.Unlock()
	defer func() { _ = recover() }()
	if gate != nil {
		_ = gate.Close()
		gate = nil
	}
}

//export Java_io_github_tinelese_wivre_GatewayService_nativeShare
func Java_io_github_tinelese_wivre_GatewayService_nativeShare(env *C.JNIEnv, _ C.jclass, address C.jstring) (out C.jstring) {
	lock.Lock()
	defer lock.Unlock()
	defer func() {
		if recover() != nil {
			out = result(env, "failed")
		}
	}()
	if gate == nil {
		return result(env, "failed")
	}
	raw := C.read_string(env, address)
	if raw == nil {
		return result(env, "failed")
	}
	defer C.release_string(env, address, raw)
	return result(env, gate.SetLAN(C.GoString(raw)))
}
