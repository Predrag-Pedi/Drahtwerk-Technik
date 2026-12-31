package main

import (
	"errors"
	"net"
	"os"
	"regexp"
	"strings"
	"time"
)

// Only the local wizard can choose an SMB target. File requests from SchaltBase
// remain relative to the verified directory handle.
type mapping struct {
	Letter string `json:"letter"`
	Remote string `json:"remote"`
}

type login struct{ User, Password string }

var (
	driveLetter  = regexp.MustCompile(`^[A-Z]:$`)
	hostLabel    = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$`)
	errAddress   = errors.New(`Bitte Server und Freigabe prüfen, z. B. \\SRV01\Projekte\SchaltBase.`)
	errSubfolder = errors.New("Bitte einen eigenen Unterordner innerhalb der Freigabe wählen.")
	errLogin     = errors.New("Anmeldung am Server fehlgeschlagen. Benutzername und Passwort prüfen.")
	errDenied    = errors.New("Zugriff verweigert. Das Konto braucht Lese- und Änderungsrechte auf der Freigabe und im Unterordner.")
	errPath      = errors.New("Ordner oder Freigabe nicht gefunden. Servername, Freigabe und vorhandenen Unterordner prüfen.")
	errOffline   = errors.New("Server nicht erreichbar. Netzwerk, Servername und SMB-Freigabe prüfen.")
	errLocked    = errors.New("Serverkonto gesperrt oder abgelaufen. Bitte das Konto auf dem Server prüfen.")
	errIdentity  = errors.New("Der Ordner hat eine andere oder keine stabile Datei-ID. Zum Schutz der Daten wurde der Zugriff gestoppt.")
	errLink      = errors.New("Bitte den Originalordner ohne Verknüpfung oder Umleitung wählen.")
	errWrite     = errors.New("Testdatei konnte nicht angelegt werden. Schreibrechte und freien Speicher prüfen.")
	errMove      = errors.New("Testdatei konnte nicht umbenannt werden. Änderungsrechte prüfen.")
	errDelete    = errors.New("Testdatei konnte nicht entfernt werden. Löschrechte im Unterordner prüfen.")
	errRead      = errors.New("Testdatei konnte nicht gelesen werden. Leserechte prüfen.")
	errNotEmpty  = errors.New("Für die erste Einrichtung bitte einen leeren, eigenen Projektordner wählen.")
	errSession   = errors.New("Windows konnte die separate Serveranmeldung nicht starten. Windows-Dienst und Konto prüfen.")
)

// Only these fixed codes can leave the computer. No OS messages, login names,
// share paths or credentials are sent in a status report.
var issues = []struct {
	code string
	err  error
}{
	{"login", errLogin}, {"denied", errDenied}, {"path", errPath}, {"offline", errOffline},
	{"locked", errLocked}, {"identity", errIdentity}, {"link", errLink}, {"write", errWrite},
	{"rename", errMove}, {"delete", errDelete}, {"read", errRead}, {"notempty", errNotEmpty},
	{"session", errSession}, {"folder", errFolder},
}

func issueCode(err error) string {
	if err == nil {
		return ""
	}
	for _, i := range issues {
		if errors.Is(err, i.err) {
			return i.code
		}
	}
	return "folder"
}
func issueMessage(code string) error {
	for _, i := range issues {
		if i.code == code {
			return i.err
		}
	}
	return errFolder
}
func folderError(err, fallback error) error {
	if err == nil {
		return nil
	}
	if e := systemFolderError(err); e != nil {
		return e
	}
	if errors.Is(err, os.ErrPermission) {
		return errDenied
	}
	if errors.Is(err, os.ErrNotExist) {
		return errPath
	}
	return fallback
}

func validServer(host string) bool {
	if host == "" || len(host) > 253 {
		return false
	}
	if ip := net.ParseIP(host); ip != nil {
		return ip.To4() != nil && !strings.Contains(host, ":") && !ip.IsUnspecified() && !ip.IsMulticast()
	}
	if strings.Trim(host, "0123456789.") == "" {
		return false
	}
	for _, part := range strings.Split(host, ".") {
		if !hostLabel.MatchString(part) || strings.HasSuffix(part, "-") {
			return false
		}
	}
	return true
}

func splitShare(path string, allowRoot bool) ([]string, error) {
	if !strings.HasPrefix(path, `\\`) || len(path) > 960 {
		return nil, errAddress
	}
	p := strings.Split(strings.TrimSuffix(path[2:], `\`), `\`)
	if len(p) < 2 || !validServer(p[0]) || strings.EqualFold(p[1], "IPC$") {
		return nil, errAddress
	}
	for _, s := range p[1:] {
		if !valid(s) {
			return nil, errAddress
		}
	}
	if len(p) == 2 && !allowRoot {
		return nil, errSubfolder
	}
	return p, nil
}

// Accept a typed Z:\folder as well as Z: selected from the local list.
// The browser cannot supply a replacement mapping for a drive letter.
func networkPath(server, share, sub, letter string, drives []mapping, allowRoot bool) (string, error) {
	letter = strings.ToUpper(strings.TrimSpace(letter))
	sub = strings.TrimSpace(sub)
	if len(sub) >= 2 && sub[1] == ':' {
		typed := strings.ToUpper(sub[:2])
		if server != "" || share != "" || !driveLetter.MatchString(typed) || (letter != "" && typed != letter) || len(sub) < 3 || sub[2] != '\\' {
			return "", errAddress
		}
		letter, sub = typed, sub[3:]
	}
	path := `\\` + strings.TrimSpace(server) + `\` + strings.TrimSpace(share)
	if letter != "" {
		if server != "" || share != "" || !driveLetter.MatchString(letter) {
			return "", errAddress
		}
		path = ""
		for _, d := range drives {
			if d.Letter == letter {
				path = d.Remote
				break
			}
		}
		if path == "" {
			return "", errors.New("Netzlaufwerk nicht gefunden. Unter «Netzwerkpfad» den vollständigen Netzwerkpfad eintragen.")
		}
	} else if strings.ContainsAny(server+share, `\/`) {
		return "", errAddress
	}
	if sub != "" {
		path = strings.TrimSuffix(path, `\`) + `\` + sub
	}
	p, e := splitShare(path, allowRoot)
	if e != nil {
		return "", e
	}
	return `\\` + strings.Join(p, `\`), nil
}

func validateLogin(l login) error {
	if l.User == "" && l.Password == "" {
		return nil
	}
	if strings.TrimSpace(l.User) == "" || strings.TrimSpace(l.User) != l.User || len(l.User) > 256 || strings.ContainsAny(l.User, "\x00\r\n/") || strings.Count(l.User, `\`) > 1 || strings.HasPrefix(l.User, `\`) || strings.HasSuffix(l.User, `\`) || l.Password == "" || len(l.Password) > 1024 || strings.ContainsRune(l.Password, 0) {
		return errors.New("Bitte Benutzername und Passwort vollständig eingeben.")
	}
	return nil
}

// All file operations (including opens on reconnect) execute inside this
// boundary. No HTTP call runs under the SMB identity.
func (c config) access(fn func(drive) error) error {
	return withLogin(c.Path, c.NAS, func() error {
		d, e := c.open()
		if e != nil {
			return e
		}
		defer d.Close()
		return fn(d)
	})
}
func (c config) probe() error { return c.access(func(d drive) error { return d.probe() }) }

// The service must not keep trying an obsolete password after a rejected login.
type accessGuard struct {
	last  error
	retry time.Time
}

func (g *accessGuard) check(now time.Time, fn func() error) error {
	if g.last != nil && (g.retry.IsZero() || now.Before(g.retry)) {
		return g.last
	}
	g.last = fn()
	g.retry = time.Time{}
	if g.last != nil && !errors.Is(g.last, errLogin) && !errors.Is(g.last, errLocked) && !errors.Is(g.last, errDenied) {
		g.retry = now.Add(15 * time.Second)
	}
	return g.last
}
