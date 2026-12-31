package main

import (
	"errors"
	"fmt"
	"testing"
	"time"
)

func TestMappedAndDirectShares(t *testing.T) {
	drives := []mapping{{"Z:", `\\NAS_Lab\Server`}, {"P:", `\\NAS_Lab\Projekte\Büro`}}
	for _, tt := range []struct {
		server, share, sub, letter, want string
		browse                           bool
	}{
		{"NAS_Lab", "Server", "SchaltBase", "", `\\NAS_Lab\Server\SchaltBase`, false},
		{"192.168.1.20", "Daten", `Team\Anlagen`, "", `\\192.168.1.20\Daten\Team\Anlagen`, false},
		{"", "", `Z:\SchaltBase`, "", `\\NAS_Lab\Server\SchaltBase`, false},
		{"", "", `z:\SchaltBase\`, "Z:", `\\NAS_Lab\Server\SchaltBase`, false},
		{"", "", "SchaltBase", "z:", `\\NAS_Lab\Server\SchaltBase`, false},
		{"", "", "", "P:", `\\NAS_Lab\Projekte\Büro`, false},
		{"NAS_Lab", "Server", "", "", `\\NAS_Lab\Server`, true},
	} {
		got, e := networkPath(tt.server, tt.share, tt.sub, tt.letter, drives, tt.browse)
		if e != nil || got != tt.want {
			t.Errorf("want %s, got %s (%v)", tt.want, got, e)
		}
	}
	for _, tt := range [][4]string{
		{"", "", "", "Z:"}, {"", "", "SchaltBase", "D:"}, {"", "", `Z:\foo`, "P:"}, {"", "", `Z:relative`, ""},
		{"NAS", "Server", `Z:\folder`, ""}, {"host", "share", "x", "P:"}, {"NAS", "Server", `..\folder`, ""},
		{"NAS", "Server", `folder\\other`, ""}, {"NAS", "IPC$", "abc", ""}, {"?", "UNC", "abc", ""},
		{"NAS@SSL", "Server", "abc", ""}, {"NAS", "folder", "test:stream", ""}, {"0.0.0.0", "Share", "abc", ""},
		{"999.999.999.999", "Data", "test", ""}, {"nas", `share\other`, "test", ""}, {"nas", "share", "   ", ""},
	} {
		if p, e := networkPath(tt[0], tt[1], tt[2], tt[3], drives, false); e == nil {
			t.Errorf("unsafe target %q", p)
		}
	}
}

func TestCredentialsAndStatusCodes(t *testing.T) {
	for _, l := range []login{{"user", "x"}, {`OFFICE\me`, "ä  "}, {"user@example.org", "p"}, {}} {
		if validateLogin(l) != nil {
			t.Error("valid login rejected")
		}
	}
	for _, l := range []login{{"user", ""}, {"", "x"}, {`bad\name\another`, "x"}, {"user", "\x00"}, {"user\n", "pass"}} {
		if validateLogin(l) == nil {
			t.Error("invalid login accepted")
		}
	}
	if _, e := localLogin(action{Auth: "nas"}, login{}); e == nil {
		t.Error("missing NAS login accepted")
	}
	if l, e := localLogin(action{Auth: "windows", User: "ignored", Password: "ignored"}, login{"old", "test"}); e != nil || l != (login{}) {
		t.Error("expected service identity")
	}
	if issueCode(nil) != "" || issueCode(errors.New("private device details")) != "folder" {
		t.Fatal("invalid fallback")
	}
	for _, x := range issues {
		if issueCode(fmt.Errorf("wrapped: %w", x.err)) != x.code || !errors.Is(issueMessage(x.code), x.err) {
			t.Error("lost diagnostic", x.code)
		}
	}
}

func TestAccessGuard(t *testing.T) {
	now := time.Now()
	for _, problem := range []error{errLogin, errLocked, errDenied} {
		var guard accessGuard
		calls := 0
		fn := func() error { calls++; return problem }
		for i := range 50 {
			if guard.check(now.Add(time.Duration(i)*time.Hour), fn) != problem {
				t.Fatal("missing failure")
			}
		}
		if calls != 1 {
			t.Fatal("repeated logon after rejection")
		}
	}
	var guard accessGuard
	calls := 0
	reconnect := func() error {
		calls++
		if calls == 1 {
			return errOffline
		}
		return nil
	}
	if guard.check(now, reconnect) != errOffline || guard.check(now.Add(time.Second), reconnect) != errOffline ||
		guard.check(now.Add(time.Minute), reconnect) != nil || calls != 2 {
		t.Fatal("reconnect failed")
	}
}
