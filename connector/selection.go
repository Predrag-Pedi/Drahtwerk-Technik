package main

import (
	"errors"
	"io"
	"os"
	"sort"
	"strings"
	"time"
)

func localLogin(a action, existing login) (login, error) {
	switch a.Auth {
	case "keep":
		return existing, nil
	case "windows":
		return login{}, nil
	case "nas":
		l := login{strings.TrimSpace(a.User), a.Password}
		if l.User == "" || l.Password == "" {
			return login{}, errors.New("Bitte Benutzername und Passwort für den Server eingeben.")
		}
		return l, validateLogin(l)
	default:
		return login{}, errors.New("Bitte die Anmeldeart wählen.")
	}
}

// Verify native selection or network path before review. Recheck its stable
// identity at installation, including under the service's actual account.
func checkSelection(c config, empty bool) (string, error) {
	var id string
	err := withLogin(c.Path, c.NAS, func() error {
		if e := resolveFolder(c.Path); e != nil {
			return e
		}
		d, e := openFolder(c.Path)
		if e != nil {
			return e
		}
		defer d.Close()
		id, e = d.identify()
		if e != nil {
			return folderError(e, errIdentity)
		}
		if id == "" || c.RootID != "" && c.RootID != id {
			return errIdentity
		}
		if empty {
			return checkTarget(d)
		}
		return d.probe()
	})
	return id, err
}

func listSubfolders(path string, l login) ([]string, error) {
	var names []string
	err := withLogin(path, l, func() error {
		if e := resolveFolder(path); e != nil {
			return e
		}
		// A share root can be listed, but never used as the project directory.
		d, e := os.OpenRoot(path)
		if e != nil {
			return folderError(e, errFolder)
		}
		defer d.Close()
		f, e := d.Open(".")
		if e != nil {
			return folderError(e, errFolder)
		}
		defer f.Close()
		list, e := f.ReadDir(1001)
		if e != nil && e != io.EOF {
			return folderError(e, errFolder)
		}
		if len(list) > 1000 {
			return errors.New("Sehr viele Einträge. Bitte den Unterordner direkt eingeben.")
		}
		for _, entry := range list {
			if entry.IsDir() && entry.Type()&os.ModeSymlink == 0 && valid(entry.Name()) {
				names = append(names, entry.Name())
			}
		}
		sort.Strings(names)
		return nil
	})
	return names, err
}

func (w *wizard) clearSelection() {
	w.path, w.display, w.selectedID = "", "", ""
	w.selectedLogin = login{}
	w.selectedAt = time.Time{}
	w.children = nil
}

func (w *wizard) selectFolder(a action) error {
	w.clearSelection()
	var c config
	var e error
	if a.Action == "browse" {
		c.Path, e = choose(a.Selection)
		if e != nil || c.Path == "" {
			return e
		}
		w.display = label(c.Path)
	} else {
		c.NAS, e = localLogin(a, login{})
		if e != nil {
			return e
		}
		unc, e := networkPath(a.Server, a.Share, a.Subfolder, a.Letter, w.drives, a.Action == "children")
		if e != nil {
			return e
		}
		c.Path, e = nativeNetworkPath(unc)
		if e != nil {
			return e
		}
		if a.Action == "children" {
			w.children, e = listSubfolders(c.Path, c.NAS)
			return e
		}
		w.display = unc
	}
	id, e := checkSelection(c, true)
	if e != nil {
		w.clearSelection()
		return e
	}
	w.path, w.selectedID, w.selectedLogin, w.selectedAt = c.Path, id, c.NAS, time.Now()
	return nil
}

func (w *wizard) changeSettings(a action) error {
	c := *w.current
	network := strings.HasPrefix(label(c.Path), `\\`)
	if network {
		l, e := localLogin(a, c.NAS)
		if e != nil {
			return e
		}
		c.NAS = l
	} else if a.Auth == "nas" {
		return errAddress
	}
	if a.Automatic == nil {
		return errors.New("Bitte Windows-Start auswählen.")
	}
	c.Automatic = *a.Automatic
	// No new path on repair. Never replace a working setup with an invalid
	// password. The service preflight also runs when credentials are unchanged.
	if a.Auth == "nas" {
		if _, e := checkSelection(c, false); e != nil {
			return e
		}
	}
	if e := replaceInstalled(*w.current, c); e != nil {
		return e
	}
	w.current = &c
	return nil
}
