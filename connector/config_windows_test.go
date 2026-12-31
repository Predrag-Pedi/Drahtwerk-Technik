package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

// Native check for the DPAPI format. No service or registry change is needed.
func TestWindowsConfiguration(t *testing.T) {
	old := conf
	t.Cleanup(func() { conf = old })
	conf = filepath.Join(t.TempDir(), "test.dat")
	cfg := config{Path: `D:\SchaltBase`, RootID: "unit", Key: nonce(), Company: "Test AG", Automatic: true, Updates: true}
	if e := writeConfig(cfg); e != nil {
		t.Fatal(e)
	}
	raw, e := os.ReadFile(conf)
	if e != nil || bytes.Contains(raw, []byte(cfg.Key)) {
		t.Fatal("unprotected service key")
	}
	saved, e := readConfig()
	if e != nil || *saved != cfg {
		t.Fatal("configuration round trip", e)
	}
	raw[len(raw)/2] ^= 255
	if _, e = protect(raw, false); e == nil {
		t.Fatal("modified configuration accepted")
	}
}
