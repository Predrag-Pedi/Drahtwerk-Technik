//go:build windows

package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	advapi    = windows.NewLazySystemDLL("advapi32.dll")
	logon     = advapi.NewProc("LogonUserW")
	useLogin  = advapi.NewProc("ImpersonateLoggedOnUser")
	getRemote = windows.NewLazySystemDLL("mpr.dll").NewProc("WNetGetConnectionW")
)

const drivesArg = "--drives="

var initialDrives []mapping

// Query the interactive user's mappings before UAC. Only drive letters and
// validated SMB paths are forwarded as picker hints, never credentials.
func discoverDrives() []mapping {
	var out []mapping
	for i := 'A'; i <= 'Z'; i++ {
		letter := string(i) + ":"
		var buf [1024]uint16
		size := uint32(len(buf))
		result, _, _ := getRemote.Call(uintptr(unsafe.Pointer(ptr(letter))), uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)))
		remote := ""
		if result == 0 {
			remote = windows.UTF16ToString(buf[:])
		} else {
			// Persistent mappings can be disconnected in the elevated session.
			k, e := registry.OpenKey(registry.CURRENT_USER, `Network\`+string(i), registry.QUERY_VALUE)
			if e != nil {
				continue
			}
			remote, _, _ = k.GetStringValue("RemotePath")
			k.Close()
		}
		if _, e := splitShare(remote, true); e == nil {
			out = append(out, mapping{letter, remote})
		}
	}
	return out
}
func elevatedDriveHints() string {
	b, _ := json.Marshal(discoverDrives())
	if len(b) > 18000 {
		return ""
	}
	return drivesArg + base64.RawURLEncoding.EncodeToString(b)
}
func readDriveHints(arg string) {
	if !strings.HasPrefix(arg, drivesArg) || len(arg) > 25000 {
		return
	}
	b, e := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(arg, drivesArg))
	var items []mapping
	if e != nil || json.Unmarshal(b, &items) != nil || len(items) > 26 {
		return
	}
	for _, v := range items {
		if _, e := splitShare(v.Remote, true); e == nil && driveLetter.MatchString(v.Letter) {
			initialDrives = append(initialDrives, v)
		}
	}
}
func driveChoices() []mapping {
	byLetter := map[string]string{}
	for _, set := range [][]mapping{discoverDrives(), initialDrives} {
		for _, v := range set {
			byLetter[v.Letter] = v.Remote
		}
	}
	var out []mapping
	for k, v := range byLetter {
		out = append(out, mapping{k, v})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Letter < out[j].Letter })
	return out
}

func systemFolderError(err error) error {
	var code syscall.Errno
	if !errors.As(err, &code) {
		return nil
	}
	switch code {
	case windows.ERROR_LOGON_FAILURE, windows.ERROR_INVALID_PASSWORD, windows.ERROR_BAD_USERNAME, windows.ERROR_NO_SUCH_USER, windows.ERROR_WRONG_PASSWORD:
		return errLogin
	case windows.ERROR_ACCOUNT_LOCKED_OUT, windows.ERROR_ACCOUNT_DISABLED, windows.ERROR_ACCOUNT_EXPIRED, windows.ERROR_PASSWORD_EXPIRED, windows.ERROR_PASSWORD_MUST_CHANGE, windows.ERROR_ACCOUNT_RESTRICTION:
		return errLocked
	case windows.ERROR_ACCESS_DENIED, windows.ERROR_NETWORK_ACCESS_DENIED:
		return errDenied
	case windows.ERROR_NO_NETWORK, windows.ERROR_NO_LOGON_SERVERS, windows.ERROR_CONNECTION_UNAVAIL, windows.ERROR_NOT_CONNECTED, windows.ERROR_NETWORK_BUSY, windows.ERROR_CONNECTION_ABORTED, windows.ERROR_TIMEOUT, windows.ERROR_NETWORK_UNREACHABLE, windows.ERROR_HOST_UNREACHABLE, windows.ERROR_BAD_NETPATH, windows.ERROR_NETNAME_DELETED, windows.ERROR_SEM_TIMEOUT, windows.ERROR_UNEXP_NET_ERR:
		return errOffline
	case windows.ERROR_PATH_NOT_FOUND, windows.ERROR_FILE_NOT_FOUND, windows.ERROR_BAD_NET_NAME, windows.ERROR_INVALID_NAME:
		return errPath
	case windows.ERROR_SESSION_CREDENTIAL_CONFLICT:
		return errSession
	}
	return nil
}

// LOGON32_LOGON_NEW_CREDENTIALS creates an isolated outbound logon session.
// SMB validates the password on the first real I/O, not at LogonUserW.
// The local identity stays the same, including the service SID. Never
// disconnect Explorer drives or persist credentials in the user's profile.
func withLogin(path string, account login, work func() error) error {
	if account == (login{}) {
		return work()
	}
	parts, e := splitShare(path, true)
	if e != nil {
		return e
	}
	if e = validateLogin(account); e != nil {
		return e
	}
	user, domain := account.User, parts[0]
	if d, u, ok := strings.Cut(user, `\`); ok {
		domain, user = d, u
	} else if strings.Contains(user, "@") {
		domain = ""
	}
	var realm *uint16
	if domain != "" {
		realm = ptr(domain)
	}
	pw, e := windows.UTF16FromString(account.Password)
	if e != nil {
		return errLogin
	}
	defer clear(pw)
	var token windows.Token
	const netOnly = 9
	const winNT50 = 3
	ok, _, err := logon.Call(uintptr(unsafe.Pointer(ptr(user))), uintptr(unsafe.Pointer(realm)), uintptr(unsafe.Pointer(&pw[0])), netOnly, winNT50, uintptr(unsafe.Pointer(&token)))
	if ok == 0 {
		return folderError(err, errSession)
	}
	defer token.Close()
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if ok, _, _ := useLogin.Call(uintptr(token)); ok == 0 {
		return errSession
	}
	defer func() {
		// Never let a worker thread return to the Go scheduler under a NAS login.
		if windows.RevertToSelf() != nil {
			os.Exit(1)
		}
	}()
	return work()
}

func resolveFolder(path string) error {
	if strings.HasPrefix(path, `\\`) {
		if _, e := splitShare(path, true); e != nil {
			return e
		}
	} else if !filepath.IsAbs(path) || windows.GetDriveType(ptr(filepath.VolumeName(path)+`\`)) != windows.DRIVE_FIXED {
		return errAddress
	}
	real, e := filepath.EvalSymlinks(path)
	if e != nil {
		return folderError(e, errFolder)
	}
	if !strings.EqualFold(path, real) {
		return errLink
	}
	return nil
}
func nativeNetworkPath(path string) (string, error) {
	if _, e := splitShare(path, true); e != nil {
		return "", e
	}
	return path, nil
}
