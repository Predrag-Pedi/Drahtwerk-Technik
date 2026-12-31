package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed ui/*
var assets embed.FS
var updatePublicKey string

type wizard struct {
	drives                                        []mapping
	children                                      []string
	selectedID                                    string
	selectedLogin                                 login
	selectedAt                                    time.Time
	mu                                            sync.Mutex
	address, access, code, company, path, display string
	current                                       *config
	last                                          time.Time
}
type action struct {
	Action, Code, Selection                                string
	Automatic                                              *bool
	Updates                                                bool
	Server, Share, Subfolder, Letter, Auth, User, Password string
}
type snapshot struct {
	Drives           []mapping      `json:"drives,omitempty"`
	Children         []string       `json:"children,omitempty"`
	Network          bool           `json:"network"`
	HasLogin         bool           `json:"hasLogin"`
	InstalledVersion string         `json:"installedVersion,omitempty"`
	StatusError      string         `json:"statusError,omitempty"`
	FolderFault      string         `json:"folderFault,omitempty"`
	Demo             bool           `json:"demo"`
	Installed        bool           `json:"installed"`
	CanUpdate        bool           `json:"canUpdate"`
	Version          string         `json:"version"`
	Company          string         `json:"company"`
	Path             string         `json:"path"`
	Host             string         `json:"host"`
	Automatic        bool           `json:"automatic"`
	Updates          bool           `json:"updates"`
	Status           map[string]any `json:"status,omitempty"`
	Error            string         `json:"error,omitempty"`
}

func (w *wizard) state(ctx context.Context) snapshot {
	s := snapshot{Demo: demo, CanUpdate: updatePublicKey != "", Version: version, Host: computer(), Company: w.company, Path: w.display}
	s.Drives = w.drives
	s.Children = w.children
	s.Network = strings.HasPrefix(w.display, `\\`)
	s.HasLogin = w.selectedLogin.User != ""
	if c := w.current; c != nil {
		s.Installed = true
		s.Company = c.Company
		s.InstalledVersion, s.Automatic, _ = installation(*c)
		s.Network = strings.HasPrefix(label(c.Path), `\\`)
		s.HasLogin = c.NAS.User != ""
		s.Drives = nil
		s.Updates = c.Updates
		s.Path = label(c.Path)
		short, cancel := context.WithTimeout(ctx, 7*time.Second)
		defer cancel()
		if e := post(short, "connector/status", c.Key, struct{}{}, &s.Status); e != nil {
			s.StatusError = e.Error()
		} else if device, ok := s.Status["device"].(map[string]any); ok {
			if code, ok := device["fault"].(string); ok && code != "" {
				s.FolderFault = issueMessage(code).Error()
			}
		}
	}
	return s
}

func (w *wizard) perform(ctx context.Context, a action) error {
	if !w.selectedAt.IsZero() && time.Since(w.selectedAt) > 10*time.Minute {
		w.clearSelection()
	}
	if a.Action == "status" {
		return nil
	}
	if c := w.current; c != nil {
		switch a.Action {
		case "settings":
			return w.changeSettings(a)
		case "test":
			if e := startInstalled(*c); e != nil {
				return e
			}
			return post(ctx, "connector/status", c.Key, map[string]string{"action": "probe"}, &map[string]any{})
		case "uninstall":
			if e := removeInstalled(*c); e != nil {
				return e
			}
			w.current = nil
			w.company = ""
			w.display = ""
			w.code = ""
			w.clearSelection()
			return nil
		default:
			return errors.New("Der Connector ist bereits eingerichtet.")
		}
	}
	switch a.Action {
	case "clear":
		w.clearSelection()
		return nil
	case "inspect":
		w.clearSelection()
		w.code = ""
		w.company = ""
		var result struct{ Company string }
		if e := post(ctx, "connector/pair", "", map[string]string{"action": "inspect", "code": a.Code}, &result); e != nil {
			if errors.Is(e, errAuth) {
				return errors.New("Der Code ist ungültig oder abgelaufen. Bitte einen neuen Code im Firmenportal erstellen.")
			}
			return e
		}
		w.code = a.Code
		w.company = result.Company
		return nil
	case "browse", "network", "children":
		if w.code == "" {
			return errors.New("Bitte zuerst die Firma bestätigen.")
		}
		return w.selectFolder(a)
	case "install":
		if w.code == "" || w.path == "" || w.selectedID == "" {
			return errors.New("Bitte den Kopplungscode und die Ordnerauswahl erneut prüfen.")
		}
		c := config{Path: w.path, RootID: w.selectedID, Key: nonce(), Company: w.company, Automatic: a.Automatic == nil || *a.Automatic, Updates: a.Updates && updatePublicKey != "", NAS: w.selectedLogin}
		_, e := checkSelection(c, true)
		if e != nil {
			return e
		}
		if e = prepare(c); e != nil {
			return fmt.Errorf("Installation fehlgeschlagen. %w", e)
		}
		// Save the credential before consuming the code, so a dropped reply is recoverable.
		fields := map[string]string{"action": "connect", "code": w.code, "host": computer(), "folder": filepath.Base(c.Path), "version": version}
		e = post(ctx, "connector/pair", c.Key, fields, &struct{}{})
		if e != nil {
			if errors.Is(e, errNetwork) {
				// Keep the installed credential on an ambiguous network failure.
				w.current = &c
				w.clearSelection()
				w.code = ""
				return errors.New("Antwort ausstehend. Verbindung testen oder die Kopplung im Portal prüfen.")
			}
			if cleanup := removeInstalled(c); cleanup != nil {
				return cleanup
			}
			if errors.Is(e, errAuth) {
				w.code = ""
				w.clearSelection()
				w.company = ""
				return errors.New("Kopplung abgelaufen. Einen neuen Code erstellen.")
			}
			return e
		}
		w.current = &c
		w.clearSelection()
		w.code = ""
		return startInstalled(c)
	}
	return errors.New("Unbekannte Aktion.")
}

func checkTarget(d drive) error {
	dir, e := d.Open(".")
	if e != nil {
		return folderError(e, errFolder)
	}
	defer dir.Close()
	entries, e := dir.ReadDir(1)
	if e != nil && e != io.EOF {
		return folderError(e, errFolder)
	}
	if len(entries) > 0 {
		return errNotEmpty
	}
	return d.probe()
}

func (w *wizard) handler() http.Handler {
	folder, _ := fs.Sub(assets, "ui")
	files := http.FileServer(http.FS(folder))
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		rw.Header().Set("Cache-Control", "no-store")
		rw.Header().Set("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
		rw.Header().Set("X-Content-Type-Options", "nosniff")
		rw.Header().Set("Referrer-Policy", "no-referrer")
		if r.Host != w.address {
			http.Error(rw, "Forbidden", 403)
			return
		}
		if r.URL.Path != "/action" {
			files.ServeHTTP(rw, r)
			return
		}
		if r.Method != "POST" || r.Header.Get("Origin") != "http://"+w.address || r.Header.Get("X-Setup") != w.access || r.Header.Get("Content-Type") != "application/json" {
			http.Error(rw, "Forbidden", 403)
			return
		}
		var a action
		if json.NewDecoder(http.MaxBytesReader(rw, r.Body, 12288)).Decode(&a) != nil {
			http.Error(rw, "Bad request", 400)
			return
		}
		w.mu.Lock()
		defer w.mu.Unlock()
		w.last = time.Now()
		err := w.perform(r.Context(), a)
		result := w.state(r.Context())
		if err != nil {
			result.Error = err.Error()
			if a.Action == "test" && result.FolderFault != "" {
				result.Error = result.FolderFault
			}
		}
		rw.Header().Set("Content-Type", "application/json")
		json.NewEncoder(rw).Encode(result)
	})
}

func show(cfg *config, port string) error {
	listener, e := net.Listen("tcp4", "127.0.0.1:"+port)
	if e != nil {
		return e
	}
	defer listener.Close()
	w := &wizard{drives: driveChoices(), address: listener.Addr().String(), access: nonce(), last: time.Now(), current: cfg}
	server := http.Server{Handler: w.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	if !demo {
		go func() {
			for range time.Tick(time.Minute) {
				w.mu.Lock()
				idle := time.Since(w.last)
				w.mu.Unlock()
				if idle > 10*time.Minute {
					server.Close()
					return
				}
			}
		}()
	}
	if e = launch("http://" + w.address + "/#" + w.access); e != nil {
		return e
	}
	e = server.Serve(listener)
	if errors.Is(e, http.ErrServerClosed) {
		return nil
	}
	return e
}
func hostName() string {
	name, _ := os.Hostname()
	if strings.TrimSpace(name) == "" {
		return "Windows"
	}
	return name
}
