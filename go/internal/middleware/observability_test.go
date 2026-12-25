package middleware

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseSentryDSN(t *testing.T) {
	dsn, err := ParseSentryDSN("https://abc123key@o450000.ingest.sentry.io/450000123")
	if err != nil {
		t.Fatalf("expected valid DSN to parse, got error: %v", err)
	}
	if dsn.PublicKey != "abc123key" {
		t.Errorf("expected public key abc123key, got %s", dsn.PublicKey)
	}
	if dsn.ProjectID != "450000123" {
		t.Errorf("expected project ID 450000123, got %s", dsn.ProjectID)
	}
	if want := "https://o450000.ingest.sentry.io/api/450000123/envelope/"; dsn.EnvelopeURL() != want {
		t.Errorf("expected envelope URL %s, got %s", want, dsn.EnvelopeURL())
	}

	if _, err := ParseSentryDSN("ftp://bad@host/1"); err == nil {
		t.Error("expected error for unsupported DSN scheme")
	}
	if _, err := ParseSentryDSN("https://host/1"); err == nil {
		t.Error("expected error for DSN missing public key")
	}
}

func TestBuildSentryEnvelope(t *testing.T) {
	dsn, err := ParseSentryDSN("https://pub@ingest.example.com/42")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	envBytes, err := BuildSentryEnvelope(dsn, "1234567890abcdef1234567890abcdef", "error", "boom", "stacktrace", "/api/items", "GET")
	if err != nil {
		t.Fatalf("failed to build envelope: %v", err)
	}
	lines := strings.Split(strings.TrimSpace(string(envBytes)), "\n")
	if len(lines) != 3 {
		t.Fatalf("expected 3 NDJSON envelope lines, got %d", len(lines))
	}
	if !strings.Contains(lines[2], `"platform":"go"`) {
		t.Errorf("expected Go platform tag in event payload, got %s", lines[2])
	}
}

func TestRecoverAndTrackRecoversPanics(t *testing.T) {
	panicking := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		panic("unexpected nil pointer")
	})

	handler := RecoverAndTrack(panicking)
	req := httptest.NewRequest(http.MethodGet, "/api/items", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected status 500 on panic, got %d", rec.Code)
	}

	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("expected JSON error response, got error: %v", err)
	}
	if body["eventId"] == "" {
		t.Error("expected non-empty Sentry eventId in recovered panic response")
	}
}
