package main

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const maxBytes = 20 << 20

var errFolder = errors.New("Ordner nicht erreichbar. Bitte den Pfad und die Rechte des Dienstkontos prüfen.")
var errChanged = errors.New("Unzulässige Datei oder geänderte Zuordnung.")

type job struct {
	Ticket, Op, Dir, Name, ID, UID string
	Data                           []byte
}
type entry struct {
	Name     string `json:"name"`
	ID       string `json:"id"`
	UID      string `json:"uid"`
	Folder   bool   `json:"folder"`
	Size     int64  `json:"size"`
	Modified string `json:"modified"`
}

func nonce() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func valid(s string) bool {
	if s == "" || len([]rune(s)) > 190 || strings.TrimSpace(s) != s || strings.HasPrefix(s, ".") || strings.HasSuffix(s, ".") || strings.ContainsAny(s, "\\/:*?\"<>|") || !filepath.IsLocal(s) {
		return false
	}
	for _, c := range s {
		if c < 32 {
			return false
		}
	}
	return true
}

type drive struct{ *os.Root }

func openFolder(path string) (drive, error) {
	if !filepath.IsAbs(path) || filepath.Dir(path) == path {
		return drive{}, errSubfolder
	}
	info, err := os.Lstat(path)
	if err != nil {
		return drive{}, folderError(err, errFolder)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return drive{}, errLink
	}
	if !info.IsDir() {
		return drive{}, errPath
	}
	root, err := os.OpenRoot(path)
	return drive{root}, folderError(err, errFolder)
}

// RPC paths always use slash separators. os.Root keeps every operation under
// the opened directory, including when an intermediate folder is replaced.
func (d drive) lookup(id string) (entry, error) {
	if id == "" || len([]rune(id)) > 610 {
		return entry{}, errChanged
	}
	parts := strings.Split(id, "/")
	var path string
	for i, s := range parts {
		if !valid(s) {
			return entry{}, errChanged
		}
		path = filepath.Join(path, s)
		st, e := d.Lstat(path)
		if e != nil || st.Mode()&os.ModeSymlink != 0 || (!st.IsDir() && (!st.Mode().IsRegular() || i < len(parts)-1)) {
			return entry{}, errChanged
		}
	}
	f, e := d.Open(path)
	if e != nil {
		return entry{}, e
	}
	defer f.Close()
	return describe(f, id)
}
func describe(f *os.File, id string) (entry, error) {
	st, e := f.Stat()
	if e != nil {
		return entry{}, e
	}
	uid, e := fileID(f, st)
	if e != nil {
		return entry{}, e
	}
	return entry{filepath.Base(id), id, uid, st.IsDir(), st.Size(), st.ModTime().UTC().Format("2006-01-02T15:04:05.000Z")}, nil
}
func (d drive) identify() (string, error) {
	f, e := d.Open(".")
	if e != nil {
		return "", e
	}
	defer f.Close()
	st, e := f.Stat()
	if e != nil {
		return "", e
	}
	return fileID(f, st)
}
func (d drive) probe() error {
	name := ".schaltbase-" + nonce()
	f, e := d.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return folderError(e, errWrite)
	}
	_, e = f.WriteString("SchaltBase")
	if f.Close() != nil || e != nil {
		d.Remove(name)
		return errWrite
	}
	if e := d.Rename(name, name+".check"); e != nil {
		d.Remove(name)
		return errMove
	}
	data, e := d.ReadFile(name + ".check")
	if d.Remove(name+".check") != nil {
		return errDelete
	}
	if e != nil || string(data) != "SchaltBase" {
		return errRead
	}
	return nil
}
func (d drive) run(j job) (any, error) {
	if j.Op == "probe" {
		return true, d.probe()
	}
	dir := "."
	if j.Dir != "" {
		parent, e := d.lookup(j.Dir)
		if e != nil || !parent.Folder {
			return nil, errChanged
		}
		dir = filepath.FromSlash(j.Dir)
	}
	if j.Op == "list" {
		f, e := d.Open(dir)
		if e != nil {
			return nil, e
		}
		defer f.Close()
		names, e := f.ReadDir(3001)
		if e != nil && e != io.EOF {
			return nil, e
		}
		if len(names) > 3000 {
			return nil, errChanged
		}
		out := []entry{}
		for _, s := range names {
			if !valid(s.Name()) {
				continue
			}
			item, err := d.lookup(filepath.ToSlash(filepath.Join(dir, s.Name())))
			if err == nil {
				out = append(out, item)
			}
		}
		return out, nil
	}
	if j.Op == "read" {
		item, e := d.lookup(j.ID)
		if e != nil || item.Folder || j.UID != item.UID || item.Size > maxBytes {
			return nil, errChanged
		}
		f, e := d.Open(filepath.FromSlash(j.ID))
		if e != nil {
			return nil, e
		}
		defer f.Close()
		live, e := describe(f, j.ID)
		if e != nil || live.UID != j.UID {
			return nil, errChanged
		}
		b, e := io.ReadAll(io.LimitReader(f, maxBytes+1))
		if len(b) > maxBytes {
			return nil, errChanged
		}
		return b, e
	}
	if !valid(j.Name) {
		return nil, errChanged
	}
	path := filepath.Join(dir, j.Name)
	id := filepath.ToSlash(path)
	_, e := d.Lstat(path)
	exists := !errors.Is(e, os.ErrNotExist)
	switch j.Op {
	case "create":
		if e = d.Mkdir(path, 0750); e != nil {
			return nil, e
		}
	case "move":
		item, err := d.lookup(j.ID)
		if exists || err != nil || !item.Folder || j.UID != item.UID {
			return nil, errChanged
		}
		if e = d.Rename(filepath.FromSlash(j.ID), path); e != nil {
			return nil, e
		}
	case "write":
		if len(j.Data) == 0 || len(j.Data) > maxBytes {
			return nil, errChanged
		}
		if j.UID == "" {
			f, err := d.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0640)
			if err != nil {
				return nil, err
			}
			_, err = f.Write(j.Data)
			closed := f.Close()
			if err != nil || closed != nil {
				d.Remove(path)
				return nil, errFolder
			}
		} else {
			tmp := filepath.Join(dir, ".schaltbase-"+nonce())
			defer d.Remove(tmp)
			if e = d.WriteFile(tmp, j.Data, 0640); e != nil {
				return nil, e
			}
			prior, err := d.lookup(id)
			if err != nil || prior.Folder || prior.UID != j.UID || j.ID != id {
				return nil, errChanged
			}
			if e = d.Rename(tmp, path); e != nil {
				return nil, fmt.Errorf("PDF aktualisieren: %w", e)
			}
		}
	default:
		return nil, errChanged
	}
	return d.lookup(id)
}
