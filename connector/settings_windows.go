//go:build windows

package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

// The temporary file is encrypted and inherits the protected directory's ACL.
func atomicConfig(encrypted []byte) error {
	f, e := os.CreateTemp(filepath.Dir(conf), ".cfg-*")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	if _, e = f.Write(encrypted); e == nil {
		e = f.Sync()
	}
	closeErr := f.Close()
	if e != nil {
		return e
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), conf)
}

const checkMode = "check-folder"

func checkExit(e error) uint32 {
	for i, item := range issues {
		if item.code == issueCode(e) {
			return uint32(100 + i)
		}
	}
	return 1
}

// Ask SCM to start the real service with its own identity, in probe-only
// mode. Only a fixed mode name and an error number cross the SCM boundary.
func verifyServiceFolder(s *mgr.Service) error {
	if err := s.Start(checkMode); err != nil {
		return errors.New("Der Windows-Dienst konnte für die Ordnerprüfung nicht gestartet werden.")
	}
	for range 600 {
		time.Sleep(150 * time.Millisecond)
		st, e := s.Query()
		if e != nil {
			return e
		}
		if st.State != svc.Stopped {
			continue
		}
		if st.Win32ExitCode == 0 {
			return nil
		}
		if st.Win32ExitCode == uint32(windows.ERROR_SERVICE_SPECIFIC_ERROR) {
			i := st.ServiceSpecificExitCode
			if i >= 100 && i < 100+uint32(len(issues)) {
				return issues[i-100].err
			}
		}
		return errors.New("Der Windows-Dienst konnte seine Konfiguration nicht prüfen.")
	}
	return errors.New("Zeitüberschreitung beim Ordnerzugriff des Windows-Dienstes.")
}

func installation(c config) (string, bool, error) {
	k, e := registry.OpenKey(registry.LOCAL_MACHINE, productKey, registry.QUERY_VALUE)
	if e != nil {
		return "", c.Automatic, e
	}
	defer k.Close()
	v, _, e := k.GetStringValue("DisplayVersion")
	if e != nil {
		return "", c.Automatic, e
	}
	m, e := mgr.Connect()
	if e != nil {
		return v, c.Automatic, e
	}
	defer m.Disconnect()
	s, e := m.OpenService(serviceName)
	if e != nil {
		return v, c.Automatic, e
	}
	defer s.Close()
	sc, e := s.Config()
	if e != nil {
		return v, c.Automatic, e
	}
	return v, sc.StartType == mgr.StartAutomatic, nil
}

func setStartup(s *mgr.Service, kind uint32, delay bool) error {
	if e := windows.ChangeServiceConfig(s.Handle, windows.SERVICE_NO_CHANGE, kind, windows.SERVICE_NO_CHANGE, nil, nil, nil, nil, nil, nil, nil); e != nil {
		return e
	}
	var info windows.SERVICE_DELAYED_AUTO_START_INFO
	if delay {
		info.IsDelayedAutoStartUp = 1
	}
	if e := windows.ChangeServiceConfig2(s.Handle, windows.SERVICE_CONFIG_DELAYED_AUTO_START_INFO, (*byte)(unsafe.Pointer(&info))); e != nil {
		return e
	}
	sc, e := s.Config()
	if e != nil || sc.StartType != kind || sc.DelayedAutoStart != delay {
		return errors.New("Windows-Start konnte nicht bestätigt werden.")
	}
	return nil
}

func moveProgram(from, to string) error {
	var err error
	// SCM can report Stopped just before Windows releases the image.
	for range 40 {
		if err = os.Rename(from, to); err == nil {
			return nil
		}
		time.Sleep(125 * time.Millisecond)
	}
	return err
}

// Local, explicit repair/upgrade. The program is the running elevated
// installer. No download URL, command or executable path comes from the UI.
func replaceInstalled(old, next config) (err error) {
	if old.RootID != next.RootID || old.Key != next.Key || old.Path != next.Path || old.Company != next.Company || old.Updates != next.Updates {
		return errIdentity
	}
	previous, e := os.ReadFile(conf)
	if e != nil {
		return e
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
	upgrade := newer(version, current)
	if current != version && !upgrade {
		return errors.New("Bitte das neueste Windows-Setup verwenden.")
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
	sc, e := s.Config()
	if e != nil {
		return e
	}
	if !strings.EqualFold(sc.ServiceStartName, serviceAccount) {
		return errors.New("Abweichendes Dienstkonto. Bitte die Windows-Konfiguration prüfen.")
	}
	st, e := s.Query()
	if e != nil {
		return e
	}
	if upgrade && old.Updates && updatePublicKey == "" {
		return errors.New("Für diese Installation bitte das Setup mit aktiviertem Update-Schlüssel verwenden.")
	}
	if st.State != svc.Running && st.State != svc.Stopped {
		return errors.New("Der Dienst wechselt gerade den Zustand. Bitte erneut versuchen.")
	}
	backup, tmp := exe+".previous", exe+".upgrade"
	if upgrade {
		self, e := os.Executable()
		if e != nil {
			return e
		}
		if strings.EqualFold(self, exe) {
			return errors.New("Bitte das heruntergeladene Setup ausserhalb des Installationsordners öffnen.")
		}
		if e = copyProgram(self, tmp); e != nil {
			return e
		}
		defer os.Remove(tmp)
	}
	if e = stopService(s); e != nil {
		return e
	}
	swapped, changed, startChanged, regChanged := false, false, false, false
	defer func() {
		if err == nil {
			return
		}
		rollback := stopService(s)
		if swapped {
			rollback = errors.Join(rollback, moveProgram(backup, exe))
		}
		if changed {
			rollback = errors.Join(rollback, atomicConfig(previous))
		}
		if startChanged {
			rollback = errors.Join(rollback, setStartup(s, sc.StartType, sc.DelayedAutoStart))
		}
		if regChanged {
			rollback = errors.Join(rollback, k.SetStringValue("DisplayVersion", current))
		}
		if rollback == nil && st.State == svc.Running {
			rollback = startInstalled(old)
		}
		if rollback != nil {
			err = errors.New("Dienst konnte nicht vollständig zurückgesetzt werden. Windows-Dienst prüfen und das aktuelle Setup erneut öffnen.")
		}
	}()
	if upgrade {
		if e = moveProgram(exe, backup); e != nil {
			return e
		}
		swapped = true
		if e = moveProgram(tmp, exe); e != nil {
			return e
		}
	}
	if e = writeConfig(next); e != nil {
		return e
	}
	changed = true
	kind := uint32(mgr.StartManual)
	if next.Automatic {
		kind = mgr.StartAutomatic
	}
	startChanged = true
	if e = setStartup(s, kind, next.Automatic); e != nil {
		return e
	}
	if e = verifyServiceFolder(s); e != nil {
		return e
	}
	if upgrade {
		if e = k.SetStringValue("DisplayVersion", version); e != nil {
			return e
		}
		regChanged = true
	}
	if e = startInstalled(next); e != nil {
		return e
	}
	if swapped {
		os.Remove(backup)
	}
	return nil
}
