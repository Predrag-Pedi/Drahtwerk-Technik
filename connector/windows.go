//go:build windows

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

const demo = false
const serviceName = "SchaltBaseConnector"
const serviceAccount = `NT SERVICE\` + serviceName
const appName = "SchaltBase Connector"
const productKey = `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\SchaltBaseConnector`
const taskName = "SchaltBase Connector Update"

var home, exe, private, conf, updater, systemDir string

func computer() string         { return hostName() }
func label(path string) string { return path }
func ptr(s string) *uint16     { p, _ := windows.UTF16PtrFromString(s); return p }
func message(s string) {
	windows.MessageBox(0, ptr(s), ptr(appName), windows.MB_OK|windows.MB_ICONERROR)
}
func launch(url string) error {
	return windows.ShellExecute(0, ptr("open"), ptr(url), nil, nil, windows.SW_SHOWNORMAL)
}

func main() {
	programFiles, e := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0)
	if e != nil {
		return
	}
	systemDir, e = windows.GetSystemDirectory()
	if e != nil {
		return
	}
	home = filepath.Join(programFiles, appName)
	exe = filepath.Join(home, "SchaltBase.exe")
	updater = filepath.Join(home, "Update.exe")
	private = filepath.Join(home, "Private")
	conf = filepath.Join(private, "connector.dat")
	cmd := ""
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	if cmd == "--service" {
		svc.Run(serviceName, service{})
		return
	}
	if cmd == "--update" {
		if update() != nil {
			os.Exit(1)
		}
		return
	}
	uninstall := cmd == "--uninstall"
	if !windows.GetCurrentProcessToken().IsElevated() {
		if !uninstall {
			cmd = elevatedDriveHints()
		}
		own, e := os.Executable()
		if e == nil {
			e = windows.ShellExecute(0, ptr("runas"), ptr(own), ptr(cmd), nil, windows.SW_SHOWNORMAL)
		}
		if e != nil {
			message("Für die Einrichtung sind Administratorrechte erforderlich.")
		}
		return
	}
	readDriveHints(cmd)
	handle, e := windows.CreateMutex(nil, true, ptr(`Global\SchaltBaseConnectorSetup`))
	if e != nil {
		message("Das Setup läuft bereits. Bitte das offene Fenster verwenden oder die ältere Einrichtung schliessen und nach spätestens 11 Minuten erneut starten.")
		return
	}
	defer windows.CloseHandle(handle)
	cfg, e := readConfig()
	if e != nil && !os.IsNotExist(e) {
		message("Die geschützte Konfiguration konnte nicht geöffnet werden.")
		return
	}
	if uninstall {
		answer, _ := windows.MessageBox(0, ptr("Connector entfernen? Die Projektdateien bleiben erhalten. Bitte auch die Verbindung im Firmenportal trennen."), ptr(appName), windows.MB_YESNO|windows.MB_DEFBUTTON2)
		const yes = 6
		if answer == yes && cfg != nil {
			if e := removeInstalled(*cfg); e != nil {
				message(e.Error())
			}
		}
		return
	}
	if e = show(cfg, "0"); e != nil {
		message("Bitte das Setup erneut starten. " + e.Error())
	}
}

func fileID(f *os.File, _ os.FileInfo) (string, error) {
	var info windows.ByHandleFileInformation
	if e := windows.GetFileInformationByHandle(windows.Handle(f.Fd()), &info); e != nil {
		return "", e
	}
	if info.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
		info.FileAttributes&windows.FILE_ATTRIBUTE_DIRECTORY == 0 && info.NumberOfLinks != 1 ||
		info.FileIndexHigh == 0 && info.FileIndexLow == 0 {
		return "", errChanged
	}
	return fmt.Sprintf("%d-%d", info.VolumeSerialNumber, uint64(info.FileIndexHigh)<<32|uint64(info.FileIndexLow)), nil
}

// Only the native picker may choose a local filesystem path.
func choose(_ string) (string, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if e := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); e != nil && e != windows.Errno(1) {
		return "", e
	}
	defer windows.CoUninitialize()
	shell := windows.NewLazySystemDLL("shell32.dll")
	var display, path [windows.MAX_PATH]uint16
	bi := struct {
		owner, root     uintptr
		display, title  *uint16
		flags           uint32
		callback, param uintptr
		image           int32
	}{display: &display[0], title: ptr("Leeren SchaltBase-Projektordner auswählen"), flags: 0x51}
	item, _, _ := shell.NewProc("SHBrowseForFolderW").Call(uintptr(unsafe.Pointer(&bi)))
	if item == 0 {
		return "", nil
	}
	defer windows.NewLazySystemDLL("ole32.dll").NewProc("CoTaskMemFree").Call(item)
	ok, _, _ := shell.NewProc("SHGetPathFromIDListW").Call(item, uintptr(unsafe.Pointer(&path[0])))
	if ok == 0 {
		return "", errFolder
	}
	p := filepath.Clean(windows.UTF16ToString(path[:]))
	if len(p) >= 3 && p[1] == ':' && windows.GetDriveType(ptr(p[:3])) != windows.DRIVE_FIXED {
		return networkPath("", "", p, "", driveChoices(), false)
	}
	if strings.HasPrefix(p, `\\`) {
		if _, e := splitShare(p, false); e != nil {
			return "", e
		}
	}
	return p, nil
}

func protect(data []byte, encrypt bool) ([]byte, error) {
	if len(data) == 0 {
		return nil, errors.New("Konfiguration fehlt.")
	}
	in := windows.DataBlob{Size: uint32(len(data)), Data: &data[0]}
	var out windows.DataBlob
	var e error
	if encrypt {
		e = windows.CryptProtectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_LOCAL_MACHINE|windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	} else {
		e = windows.CryptUnprotectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	}
	if e != nil {
		return nil, e
	}
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	defer clear(unsafe.Slice(out.Data, out.Size))
	return append([]byte(nil), unsafe.Slice(out.Data, out.Size)...), nil
}
func readConfig() (*config, error) {
	raw, e := os.ReadFile(conf)
	if e != nil {
		return nil, e
	}
	data, e := protect(raw, false)
	if e != nil {
		return nil, e
	}
	defer clear(data)
	var c config
	if e := json.Unmarshal(data, &c); e != nil {
		return nil, e
	}
	return &c, nil
}
func writeConfig(c config) error {
	data, e := json.Marshal(c)
	if e != nil {
		return e
	}
	defer clear(data)
	ciphertext, e := protect(data, true)
	if e != nil {
		return e
	}
	return atomicConfig(ciphertext)
}
func systemTool(name string, args ...string) error {
	cmd := exec.Command(filepath.Join(systemDir, name+".exe"), args...)
	cmd.SysProcAttr = &windows.SysProcAttr{HideWindow: true}
	return cmd.Run()
}
func copyProgram(from, to string) error {
	f, e := os.Open(from)
	if e != nil {
		return e
	}
	defer f.Close()
	dest, e := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0755)
	if e != nil {
		return e
	}
	_, e = io.Copy(dest, f)
	end := dest.Close()
	if e != nil || end != nil {
		os.Remove(to)
	}
	if e != nil {
		return e
	}
	return end
}
func prepare(c config) (err error) {
	m, e := mgr.Connect()
	if e != nil {
		return e
	}
	defer m.Disconnect()
	own, e := os.Executable()
	if e != nil {
		return e
	}
	if e = os.Mkdir(home, 0755); e != nil {
		return errors.New("Der Installationsordner ist bereits vorhanden oder gesperrt. Bitte die vorhandene Installation prüfen.")
	}
	created, task, registered, access := false, false, false, false
	defer func() {
		if err == nil {
			return
		}
		if task {
			systemTool("schtasks", "/Delete", "/F", "/TN", taskName)
		}
		if registered {
			registry.DeleteKey(registry.LOCAL_MACHINE, productKey)
		}
		if access {
			removeRights(c)
		}
		if created {
			if s, e := m.OpenService(serviceName); e == nil {
				stopService(s)
				s.Delete()
				s.Close()
			}
		}
		cleanFiles()
	}()
	if e = copyProgram(own, exe); e != nil {
		return e
	}
	start := uint32(mgr.StartManual)
	if c.Automatic {
		start = mgr.StartAutomatic
	}
	s, e := m.CreateService(serviceName, exe, mgr.Config{DisplayName: appName, Description: "Verbindet den gewählten Projektordner mit schaltbase.ch.", StartType: start, DelayedAutoStart: c.Automatic, ServiceStartName: serviceAccount, SidType: windows.SERVICE_SID_TYPE_UNRESTRICTED}, "--service")
	if e != nil {
		return e
	}
	defer s.Close()
	created = true
	if sc, e := s.Config(); e != nil || sc.StartType != start || sc.DelayedAutoStart != c.Automatic {
		return errors.New("Windows-Start konnte nicht bestätigt werden.")
	}
	if e = s.SetRecoveryActions([]mgr.RecoveryAction{{Type: mgr.ServiceRestart, Delay: 30 * time.Second}, {Type: mgr.ServiceRestart, Delay: time.Minute}}, 86400); e != nil {
		return e
	}
	if e = os.Mkdir(private, 0700); e != nil {
		return e
	}
	if e = systemTool("icacls", private, "/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F", serviceAccount+":(OI)(CI)RX"); e != nil {
		return errors.New("Zugriffsschutz für die Konfiguration konnte nicht gesetzt werden.")
	}
	if !strings.HasPrefix(c.Path, `\\`) {
		if e = systemTool("icacls", c.Path, "/grant", serviceAccount+":(OI)(CI)M"); e != nil {
			return errFolder
		}
		access = true
	}
	if e = writeConfig(c); e != nil {
		return e
	}
	if e = verifyServiceFolder(s); e != nil {
		return e
	}
	k, exists, e := registry.CreateKey(registry.LOCAL_MACHINE, productKey, registry.SET_VALUE)
	if e != nil {
		return e
	}
	defer k.Close()
	if exists {
		return errors.New("Die App ist bereits registriert.")
	}
	registered = true
	for key, value := range map[string]string{"DisplayName": appName, "Publisher": "SchaltBase", "DisplayVersion": version, "InstallLocation": home, "DisplayIcon": exe, "UninstallString": `"` + exe + `" --uninstall`} {
		if e = k.SetStringValue(key, value); e != nil {
			return e
		}
	}
	if c.Updates {
		if e = copyProgram(own, updater); e != nil {
			return e
		}
		if e = systemTool("schtasks", "/Create", "/TN", taskName, "/SC", "DAILY", "/ST", "03:15", "/RU", "SYSTEM", "/TR", `"`+updater+`" --update`); e != nil {
			return errors.New("Die tägliche Updateprüfung konnte nicht eingerichtet werden.")
		}
		task = true
	}
	return nil
}
func removeRights(c config) {
	if !strings.HasPrefix(c.Path, `\\`) {
		d, e := c.open()
		if e == nil {
			d.Close()
			systemTool("icacls", c.Path, "/remove:g", serviceAccount)
		}
	}
}
func cleanFiles() {
	for _, p := range []string{conf, exe, updater, exe + ".old", exe + ".next", exe + ".previous", exe + ".upgrade", private, home} {
		if e := os.Remove(p); e != nil && !os.IsNotExist(e) {
			windows.MoveFileEx(ptr(p), nil, windows.MOVEFILE_DELAY_UNTIL_REBOOT)
		}
	}
}
func removeInstalled(c config) error {
	m, e := mgr.Connect()
	if e != nil {
		return e
	}
	defer m.Disconnect()
	s, e := m.OpenService(serviceName)
	if e != nil {
		return e
	}
	defer s.Close()
	if e = stopService(s); e != nil {
		return e
	}
	if c.Updates {
		systemTool("schtasks", "/Delete", "/F", "/TN", taskName)
	}
	removeRights(c)
	if e = s.Delete(); e != nil {
		return e
	}
	registry.DeleteKey(registry.LOCAL_MACHINE, productKey)
	cleanFiles()
	return nil
}
func stopService(s *mgr.Service) error {
	status, e := s.Query()
	if e != nil || status.State == svc.Stopped {
		return e
	}
	if _, e = s.Control(svc.Stop); e != nil {
		return e
	}
	return waitState(s, svc.Stopped)
}
func waitState(s *mgr.Service, state svc.State) error {
	for range 80 {
		status, e := s.Query()
		if e != nil {
			return e
		}
		if status.State == state {
			return nil
		}
		time.Sleep(150 * time.Millisecond)
	}
	return errors.New("Windows-Dienst prüfen. Die Zeit für die Rückmeldung ist abgelaufen.")
}
func startInstalled(_ config) error {
	m, e := mgr.Connect()
	if e != nil {
		return e
	}
	defer m.Disconnect()
	s, e := m.OpenService(serviceName)
	if e != nil {
		return e
	}
	defer s.Close()
	status, e := s.Query()
	if e != nil {
		return e
	}
	if status.State == svc.Running {
		return nil
	}
	if e = s.Start(); e != nil {
		return e
	}
	return waitState(s, svc.Running)
}

type service struct{}

func (service) Execute(args []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	c, e := readConfig()
	if e != nil {
		return false, 13
	}
	if len(args) == 2 && args[1] == checkMode {
		status <- svc.Status{State: svc.Running}
		if e = c.probe(); e != nil {
			return true, checkExit(e)
		}
		return false, 0
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan struct{})
	go func() { defer close(done); c.run(ctx) }()
	state := svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	status <- state
	for req := range requests {
		switch req.Cmd {
		case svc.Interrogate:
			status <- state
		case svc.Stop, svc.Shutdown:
			status <- svc.Status{State: svc.StopPending}
			cancel()
			select {
			case <-done:
			case <-time.After(8 * time.Second):
			}
			return false, 0
		}
	}
	return false, 0
}

// A separate, fixed task checks for updates. It never receives paths or command
// lines from the server. Only a package signed by the pinned publisher is installed.
func update() error {
	if updatePublicKey == "" {
		return badUpdate
	}
	k, e := registry.OpenKey(registry.LOCAL_MACHINE, productKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if e != nil {
		return e
	}
	defer k.Close()
	current, _, e := k.GetStringValue("DisplayVersion")
	if e != nil {
		return e
	}
	next, data, e := fetchUpdate(context.Background(), current)
	if e != nil || data == nil {
		return e
	}
	m, e := mgr.Connect()
	if e != nil {
		return e
	}
	defer m.Disconnect()
	s, e := m.OpenService(serviceName)
	if e != nil {
		return e
	}
	defer s.Close()
	st, e := s.Query()
	if e != nil || st.State != svc.Running {
		return e
	}
	tmp, backup := exe+".next", exe+".old"
	if e = os.WriteFile(tmp, data, 0755); e != nil {
		return e
	}
	defer os.Remove(tmp)
	if e = stopService(s); e != nil {
		return e
	}
	if e = os.Rename(exe, backup); e != nil {
		s.Start()
		return e
	}
	if e = os.Rename(tmp, exe); e == nil {
		if e = s.Start(); e == nil {
			e = waitState(s, svc.Running)
		}
	}
	if e != nil {
		stopService(s)
		if re := os.Rename(backup, exe); re != nil {
			return re
		}
		s.Start()
		return e
	}
	os.Remove(backup)
	return k.SetStringValue("DisplayVersion", next)
}
