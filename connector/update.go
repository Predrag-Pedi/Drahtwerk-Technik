package main

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
)

type releaseInfo struct{ Version, SHA256, Signature string }

var badUpdate = errors.New("Windows-Update nicht vertrauenswürdig.")

func newer(next, current string) bool {
	a, b := strings.Split(next, "."), strings.Split(current, ".")
	if len(a) != 3 || len(b) != 3 {
		return false
	}
	delta := 0
	for i := range a {
		n, e := strconv.Atoi(a[i])
		v, f := strconv.Atoi(b[i])
		if e != nil || f != nil || n < 0 || v < 0 || strconv.Itoa(n) != a[i] || strconv.Itoa(v) != b[i] {
			return false
		}
		if delta == 0 {
			delta = n - v
		}
	}
	return delta > 0
}
func verifyRelease(r releaseInfo, pub string) bool {
	raw, e := base64.StdEncoding.DecodeString(pub)
	if e != nil {
		return false
	}
	key, e := x509.ParsePKIXPublicKey(raw)
	if e != nil {
		return false
	}
	pk, ok := key.(ed25519.PublicKey)
	if !ok {
		return false
	}
	sig, e := base64.StdEncoding.DecodeString(r.Signature)
	return e == nil && ed25519.Verify(pk, []byte("SchaltBase/windows-amd64/"+r.Version+"/"+r.SHA256), sig)
}
func download(ctx context.Context, file string, max int64) ([]byte, error) {
	req, e := http.NewRequestWithContext(ctx, "GET", site+"/api/connector/"+file, nil)
	if e != nil {
		return nil, e
	}
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, errNetwork
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, max+1))
	if e != nil || int64(len(b)) > max {
		return nil, badUpdate
	}
	return b, nil
}
func fetchUpdate(ctx context.Context, current string) (string, []byte, error) {
	raw, e := download(ctx, "release.json", 4096)
	if e != nil {
		return "", nil, e
	}
	var r releaseInfo
	if json.Unmarshal(raw, &r) != nil || !verifyRelease(r, updatePublicKey) {
		return "", nil, badUpdate
	}
	if !newer(r.Version, current) {
		return "", nil, nil
	}
	binary, e := download(ctx, "SchaltBase-Setup.exe", 40<<20)
	if e != nil {
		return "", nil, e
	}
	hash := sha256.Sum256(binary)
	if hex.EncodeToString(hash[:]) != r.SHA256 || len(binary) < 2 || string(binary[:2]) != "MZ" {
		return "", nil, badUpdate
	}
	return r.Version, binary, nil
}
