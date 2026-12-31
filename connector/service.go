package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

var version = "1.1.0"
var site = "https://schaltbase.ch"
var client = &http.Client{Timeout: 50 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
var errNetwork = errors.New("SchaltBase ist nicht erreichbar. Bitte die Internetverbindung prüfen.")
var errAuth = errors.New("Verbindung getrennt. Bitte im Firmenportal neu koppeln.")

type config struct {
	Path, RootID, Key, Company string
	Automatic, Updates         bool
	NAS                        login
}

func post(ctx context.Context, path, key string, data, out any) error {
	payload, e := json.Marshal(data)
	if e != nil {
		return e
	}
	req, e := http.NewRequestWithContext(ctx, "POST", site+"/api/"+path, bytes.NewReader(payload))
	if e != nil {
		return errNetwork
	}
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	res, e := client.Do(req)
	if e != nil {
		return errNetwork
	}
	defer res.Body.Close()
	if res.StatusCode == 403 {
		return errAuth
	}
	if path == "connector/status" && (res.StatusCode == 409 || res.StatusCode == 503) {
		return errors.New("Prüfung fehlgeschlagen. Bitte Dienst, Ordner und Schreibrechte prüfen.")
	}
	if res.StatusCode == 429 {
		return errors.New("Zu viele Versuche. Bitte in einer Minute erneut versuchen.")
	}
	if res.StatusCode != 200 {
		return fmt.Errorf("SchaltBase meldet HTTP %d.", res.StatusCode)
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 30<<20)).Decode(out); e != nil {
		return errNetwork
	}
	return nil
}

func (c config) open() (drive, error) {
	d, e := openFolder(c.Path)
	if e != nil {
		return drive{}, e
	}
	uid, e := d.identify()
	if e != nil || uid != c.RootID {
		d.Close()
		if e != nil {
			return drive{}, folderError(e, errIdentity)
		}
		return drive{}, errIdentity
	}
	return d, nil
}
func (c config) run(ctx context.Context) {
	device := map[string]string{"version": version}
	reply := map[string]any{}
	// Only a single outgoing long poll. Never listen for incoming file requests.
	var checked time.Time
	var guard accessGuard
	for ctx.Err() == nil {
		if time.Since(checked) > time.Minute || guard.last != nil {
			device["fault"] = issueCode(guard.check(time.Now(), c.probe))
			checked = time.Now()
		}
		reply["device"] = device
		var j job
		if e := post(ctx, "filing-agent", c.Key, reply, &j); e != nil {
			delay := 10 * time.Second
			if errors.Is(e, errAuth) {
				delay = time.Minute
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay):
				continue
			}
		}
		reply = map[string]any{}
		if j.Ticket == "" {
			continue
		}
		reply["ticket"] = j.Ticket
		var jobErr error
		if j.Op == "probe" && errors.Is(guard.last, errDenied) {
			guard = accessGuard{}
		}
		accessErr := guard.check(time.Now(), func() error {
			return c.access(func(d drive) error {
				reply["value"], jobErr = d.run(j)
				if j.Op == "probe" {
					return jobErr
				}
				// A conflict with one document does not imply the folder is offline.
				if jobErr != nil {
					return d.probe()
				}
				return nil
			})
		})
		if j.Op == "probe" || accessErr != nil || jobErr != nil {
			device["fault"] = issueCode(accessErr)
			checked = time.Now()
		}
		if jobErr != nil || accessErr != nil {
			delete(reply, "value")
			reply["error"] = true
		}
	}
}
