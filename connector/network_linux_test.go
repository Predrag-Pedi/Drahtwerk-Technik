//go:build preview

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testNetworkWizard(t *testing.T) *wizard {
	t.Helper()
	previous, labels := previewBase, previewNames
	previewBase = t.TempDir()
	previewNames = map[string]string{}
	t.Cleanup(func() { previewBase, previewNames = previous, labels })
	return &wizard{code: "in-memory-test", company: "Test", drives: driveChoices()}
}

func TestNetworkWizard(t *testing.T) {
	w := testNetworkWizard(t)
	ctx := context.Background()
	a := action{Action: "network", Letter: "Z:", Subfolder: `Z:\SchaltBase`, Auth: "nas", User: "private-account", Password: nonce()}
	if e := w.perform(ctx, a); e != nil {
		t.Fatal(e)
	}
	s := w.state(ctx)
	if !s.Network || !s.HasLogin || s.Path != `\\NAS01\Projekte\SchaltBase` {
		t.Fatal("network path not selected")
	}
	out, _ := json.Marshal(s)
	if bytes.Contains(out, []byte(a.User)) || bytes.Contains(out, []byte(a.Password)) {
		t.Fatal("login in setup response")
	}
	a.Action = "children"
	a.Subfolder = ""
	if e := w.perform(ctx, a); e != nil || len(w.children) != 1 || w.children[0] != "SchaltBase" || w.path != "" || w.selectedLogin != (login{}) {
		t.Fatal("unsafe browse", e)
	}
	a.Action = "network"
	if e := w.perform(ctx, a); !errors.Is(e, errSubfolder) {
		t.Fatal("selected share root")
	}
	a.Subfolder = "SchaltBase"
	if e := w.perform(ctx, a); e != nil {
		t.Fatal(e)
	}
	w.selectedAt = time.Now().Add(-11 * time.Minute)
	if e := w.perform(ctx, action{Action: "install"}); e == nil || w.selectedLogin != (login{}) || w.path != "" {
		t.Fatal("stale selection persisted")
	}
	if e := w.perform(ctx, a); e != nil {
		t.Fatal(e)
	}
	path := w.path
	a.User = "Testfehler"
	if e := w.perform(ctx, a); e != errLogin || w.selectedID != "" || w.selectedLogin != (login{}) || w.path != "" {
		t.Fatal("failed login reused selection")
	}
	if e := os.WriteFile(filepath.Join(path, "existing.pdf"), []byte("original"), 0600); e != nil {
		t.Fatal(e)
	}
	a.User = "valid"
	if e := w.perform(ctx, a); e != errNotEmpty {
		t.Fatal("new installation accepted non-empty folder")
	}
}

func TestExistingNASRejectsFailedRepairWithoutNewPairing(t *testing.T) {
	w := testNetworkWizard(t)
	path, e := nativeNetworkPath(`\\NAS01\Projekte\SchaltBase`)
	if e != nil {
		t.Fatal(e)
	}
	c := config{Path: path, Company: "test", Key: nonce(), Automatic: false}
	c.RootID, e = checkSelection(c, true)
	if e != nil {
		t.Fatal(e)
	}
	f := filepath.Join(path, "original.pdf")
	if e = os.WriteFile(f, []byte("untouched"), 0600); e != nil {
		t.Fatal(e)
	}
	w.current = &c
	original := c
	auto := true
	a := action{Action: "settings", Automatic: &auto, Auth: "nas", User: "Testfehler", Password: nonce(), Server: "other", Share: "wrong"}
	if e = w.perform(t.Context(), a); e != errLogin || *w.current != original {
		t.Fatal("failed edit changed existing setup")
	}
	a.User = "private-user"
	updated := original
	updated.NAS = login{User: a.User, Password: a.Password}
	updated.Automatic = true
	oldSite := site
	ctx, cancel := context.WithCancel(context.Background())
	received := make(chan struct{}, 1)
	testServer := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if r.URL.Path != "/api/filing-agent" || r.Header.Get("Authorization") != "Bearer "+original.Key {
			t.Error("unexpected pairing or authorization")
		}
		for _, value := range []string{a.User, a.Password, "NAS01", original.Path} {
			if strings.Contains(string(b), value) {
				t.Error("private fields in agent request")
			}
		}
		select {
		case received <- struct{}{}:
		default:
		}
		select {
		case <-ctx.Done():
		case <-r.Context().Done():
		}
	}))
	defer testServer.Close()
	defer cancel()
	site = testServer.URL
	defer func() { site = oldSite }()
	defer removeInstalled(updated)
	if e = w.perform(t.Context(), a); e != nil || *w.current != updated {
		t.Fatal("lost identity or pairing", e)
	}
	select {
	case <-received:
	case <-time.After(3 * time.Second):
		t.Fatal("worker not restarted")
	}
	if b, e := os.ReadFile(f); e != nil || string(b) != "untouched" {
		t.Fatal("original changed")
	}
}
