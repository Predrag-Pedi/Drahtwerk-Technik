package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testDrive(t *testing.T) drive {
	t.Helper()
	d, e := openFolder(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { d.Close() })
	return d
}

func TestProjectLifecycle(t *testing.T) {
	d := testDrive(t)
	if err := checkTarget(d); err != nil {
		t.Fatal(err)
	}
	run := func(j job) any {
		t.Helper()
		value, e := d.run(j)
		if e != nil {
			t.Fatal(e)
		}
		return value
	}
	if len(run(job{Op: "list"}).([]entry)) != 0 {
		t.Fatal("probe left an artefact")
	}
	offer := run(job{Op: "create", Name: "Offerte"}).(entry)
	if checkTarget(d) == nil {
		t.Fatal("setup accepted a non-empty directory")
	}
	prior := run(job{Op: "write", Dir: offer.ID, Name: "Büro.pdf", Data: []byte("first")}).(entry)
	update := job{Op: "write", Dir: offer.ID, ID: prior.ID, UID: prior.UID, Name: prior.Name, Data: []byte("second")}
	current := run(update).(entry)
	if _, e := d.run(update); e == nil {
		t.Fatal("accepted stale file identity")
	}
	order := run(job{Op: "move", Name: "Auftrag", ID: offer.ID, UID: offer.UID}).(entry)
	if order.UID != offer.UID {
		t.Fatal("order lost directory identity")
	}
	list := run(job{Op: "list", Dir: order.ID}).([]entry)
	if len(list) != 1 || list[0].UID != current.UID {
		t.Fatal("document missing after move")
	}
	if string(run(job{Op: "read", ID: list[0].ID, UID: current.UID}).([]byte)) != "second" {
		t.Fatal("wrong revision")
	}
}

func TestRejectUntrustedTargets(t *testing.T) {
	d := testDrive(t)
	for _, j := range []job{{Op: "list", Dir: ".."}, {Op: "create", Name: "../file"}, {Op: "write", Name: "x:stream", Data: []byte("secret")}, {Op: "create", Name: `C:\wrong`}, {Op: "write", Name: "empty.pdf"}, {Op: "create", Name: ".hidden"}, {Op: "delete", Name: "file"}} {
		if _, e := d.run(j); e == nil {
			t.Fatalf("accepted unsafe operation %s", j.Op)
		}
	}
	cfg := config{Path: d.Name(), RootID: "wrong"}
	if _, e := cfg.open(); e == nil {
		t.Fatal("accepted wrong root identity")
	}
	outside := filepath.Join(t.TempDir(), "source")
	if e := os.WriteFile(outside, []byte("private"), 0600); e != nil {
		t.Fatal(e)
	}
	if e := os.Link(outside, filepath.Join(d.Name(), "hard")); e == nil {
		if _, e := d.lookup("hard"); e == nil {
			t.Fatal("accepted hard link")
		}
	}
	if e := os.Symlink(outside, filepath.Join(d.Name(), "soft")); e == nil {
		if _, e := d.lookup("soft"); e == nil {
			t.Fatal("accepted symbolic link")
		}
	}
}

func TestWizardRequiresExactOriginAndRandomToken(t *testing.T) {
	w := &wizard{address: "127.0.0.1:5678", access: nonce(), last: time.Now()}
	origin := "http://" + w.address
	for _, x := range []struct {
		origin, key, host string
		want              int
	}{
		{origin, w.access, w.address, 200}, {"https://example.org", w.access, w.address, 403},
		{origin, nonce(), w.address, 403}, {origin, w.access, "localhost", 403},
	} {
		req := httptest.NewRequest(http.MethodPost, origin+"/action", strings.NewReader(`{"action":"status"}`))
		req.Host = x.host
		req.Header.Set("Origin", x.origin)
		req.Header.Set("X-Setup", x.key)
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		w.handler().ServeHTTP(res, req)
		if res.Code != x.want || strings.Contains(res.Body.String(), w.access) {
			t.Fatal("wizard access", res.Code)
		}
	}
}

func TestReleaseVerificationAndRollbackProtection(t *testing.T) {
	pk, sk, e := ed25519.GenerateKey(rand.Reader)
	if e != nil {
		t.Fatal(e)
	}
	der, e := x509.MarshalPKIXPublicKey(pk)
	if e != nil {
		t.Fatal(e)
	}
	oldKey, oldSite := updatePublicKey, site
	t.Cleanup(func() { updatePublicKey, site = oldKey, oldSite })
	updatePublicKey = base64.StdEncoding.EncodeToString(der)
	original := "MZtest"
	hash := sha256.Sum256([]byte(original))
	r := releaseInfo{Version: "1.1.0", SHA256: hex.EncodeToString(hash[:])}
	r.Signature = base64.StdEncoding.EncodeToString(ed25519.Sign(sk, []byte("SchaltBase/windows-amd64/"+r.Version+"/"+r.SHA256)))
	server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		if strings.HasSuffix(req.URL.Path, ".json") {
			json.NewEncoder(rw).Encode(r)
			return
		}
		rw.Write([]byte(original))
	}))
	defer server.Close()
	site = server.URL
	ctx := context.Background()
	if _, v, e := fetchUpdate(ctx, "1.0.9"); e != nil || string(v) != original {
		t.Fatal("valid release rejected", e)
	}
	if _, v, e := fetchUpdate(ctx, "1.2.0"); e != nil || v != nil {
		t.Fatal("downgrade accepted")
	}
	original = "MZchanged"
	if _, _, e := fetchUpdate(ctx, "1.0.9"); e == nil {
		t.Fatal("modified file accepted")
	}
	r.Version = "2.0.0"
	if _, _, e := fetchUpdate(ctx, "1.0.9"); e == nil {
		t.Fatal("modified version accepted")
	}
}
