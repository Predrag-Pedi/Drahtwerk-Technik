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
	legacy, e := protect([]byte(`{"Path":"D:\\SchaltBase","Key":"old","RootID":"saved","Company":"Test AG","Automatic":true}`), true)
	if e != nil || atomicConfig(legacy) != nil {
		t.Fatal("cannot create v1 fixture")
	}
	before, e := readConfig()
	if e != nil || before.NAS != (login{}) || before.Key != "old" || !before.Automatic {
		t.Fatal("cannot open v1 configuration")
	}
	cfg := config{Path: `\\NAS01\Projekte\SchaltBase`, NAS: login{User: "project-test", Password: nonce()}, RootID: "unit", Key: nonce(), Company: "Test AG", Automatic: true, Updates: true}
	if e := writeConfig(cfg); e != nil {
		t.Fatal(e)
	}
	raw, e := os.ReadFile(conf)
	if e != nil || bytes.Contains(raw, []byte(cfg.NAS.User)) || bytes.Contains(raw, []byte(cfg.NAS.Password)) || bytes.Contains(raw, []byte(cfg.Key)) {
		t.Fatal("unprotected credentials")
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
