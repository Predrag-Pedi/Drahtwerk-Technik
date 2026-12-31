//go:build preview

// A supervised, loopback-only rehearsal of the embedded UI and the same worker.
// No privileged install, system changes or arbitrary paths on the demo host.
package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"syscall"
)

const demo = true

var previewBase string
var stop context.CancelFunc
var targets = map[string]string{"Projekte": `D:\Projekte\SchaltBase`, "NAS": `\\NAS01\Projekte\SchaltBase`, "Daten": `C:\Firmendaten\SchaltBase`}

func fileID(_ *os.File, s os.FileInfo) (string, error) {
	st := s.Sys().(*syscall.Stat_t)
	if !s.IsDir() && st.Nlink != 1 {
		return "", errChanged
	}
	return fmt.Sprintf("%d-%d", st.Dev, st.Ino), nil
}
func label(path string) string { return targets[filepath.Base(filepath.Dir(path))] }
func computer() string         { return "SRV-WERKSTATT" }
func launch(address string) error {
	// Passed only to the private preview host.
	return os.WriteFile(filepath.Join(previewBase, "launcher"), []byte(address), 0600)
}
func choose(selection string) (string, error) {
	if targets[selection] == "" {
		return "", errChanged
	}
	path := filepath.Join(previewBase, selection, "SchaltBase")
	return path, os.MkdirAll(path, 0700)
}
func prepare(config) error { return nil }
func startInstalled(c config) error {
	if stop == nil {
		ctx, cancel := context.WithCancel(context.Background())
		stop = cancel
		go c.run(ctx)
	}
	return nil
}
func removeInstalled(config) error {
	if stop != nil {
		stop()
		stop = nil
	}
	return nil
}
func main() {
	if len(os.Args) != 4 {
		panic("preview arguments missing")
	}
	port, e := net.LookupPort("tcp", os.Args[1])
	if e != nil || port < 1024 {
		panic("preview port")
	}
	site = fmt.Sprintf("http://127.0.0.1:%d", port)
	previewBase = os.Args[2]
	if e = show(nil, os.Args[3]); e != nil {
		panic(e)
	}
}
