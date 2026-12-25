package middleware

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"runtime/debug"
	"strings"
	"time"
)

// SentryDSN holds parsed Sentry ingestion endpoint coordinates.
type SentryDSN struct {
	Raw       string
	Scheme    string
	PublicKey string
	Host      string
	ProjectID string
}

// ParseSentryDSN parses a standard Sentry DSN (https://<key>@<host>/<project_id>).
func ParseSentryDSN(raw string) (*SentryDSN, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, fmt.Errorf("empty SENTRY_DSN")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("parse SENTRY_DSN: %w", err)
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return nil, fmt.Errorf("unsupported SENTRY_DSN scheme: %s", u.Scheme)
	}
	if u.User == nil || u.User.Username() == "" {
		return nil, fmt.Errorf("SENTRY_DSN missing public key")
	}
	projectID := strings.Trim(u.Path, "/")
	if projectID == "" {
		return nil, fmt.Errorf("SENTRY_DSN missing project ID")
	}
	return &SentryDSN{
		Raw:       trimmed,
		Scheme:    u.Scheme,
		PublicKey: u.User.Username(),
		Host:      u.Host,
		ProjectID: projectID,
	}, nil
}

// EnvelopeURL returns the Sentry Envelope v7 ingestion endpoint.
func (d *SentryDSN) EnvelopeURL() string {
	return fmt.Sprintf("%s://%s/api/%s/envelope/", d.Scheme, d.Host, d.ProjectID)
}

func newSentryEventID() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%032x", time.Now().UnixNano())
	}
	return hex.EncodeToString(buf)
}

// BuildSentryEnvelope formats a Sentry v7 envelope payload for a Go runtime error/panic.
func BuildSentryEnvelope(dsn *SentryDSN, eventID, level, message, stack, route, method string) ([]byte, error) {
	env := os.Getenv("SENTRY_ENVIRONMENT")
	if env == "" {
		env = "development"
	}
	release := os.Getenv("SENTRY_RELEASE")
	if release == "" {
		release = "lxvos-go-gateway@2.5.0"
	}

	header := map[string]any{
		"event_id": eventID,
		"sent_at":  time.Now().UTC().Format(time.RFC3339),
		"dsn":      dsn.Raw,
	}
	itemHeader := map[string]any{
		"type": "event",
	}
	payload := map[string]any{
		"event_id":  eventID,
		"timestamp": time.Now().UTC().Format(time.RFC3339),
		"platform":  "go",
		"level":     level,
		"environment": env,
		"release":   release,
		"logger":    "lxvos-go-middleware",
		"tags": map[string]string{
			"service": "go-gateway",
			"route":   route,
			"method":  method,
		},
		"exception": map[string]any{
			"values": []map[string]any{
				{
					"type":  "RuntimeError",
					"value": message,
				},
			},
		},
		"extra": map[string]any{
			"stacktrace": stack,
		},
	}

	hBytes, err := json.Marshal(header)
	if err != nil {
		return nil, fmt.Errorf("marshal envelope header: %w", err)
	}
	ihBytes, err := json.Marshal(itemHeader)
	if err != nil {
		return nil, fmt.Errorf("marshal item header: %w", err)
	}
	pBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal event payload: %w", err)
	}

	var buf bytes.Buffer
	buf.Write(hBytes)
	buf.WriteByte('\n')
	buf.Write(ihBytes)
	buf.WriteByte('\n')
	buf.Write(pBytes)
	buf.WriteByte('\n')
	return buf.Bytes(), nil
}

// CaptureException logs a structured JSON exception and sends it asynchronously to Sentry if SENTRY_DSN is set.
func CaptureException(level, message, stack, route, method string) string {
	eventID := newSentryEventID()
	logEntry, _ := json.Marshal(map[string]any{
		"timestamp": time.Now().UTC().Format(time.RFC3339),
		"level":     level,
		"service":   "lxvos-go-gateway",
		"eventId":   eventID,
		"message":   message,
		"route":     route,
		"method":    method,
	})
	log.Println(string(logEntry))

	rawDSN := strings.TrimSpace(os.Getenv("SENTRY_DSN"))
	if rawDSN == "" {
		return eventID
	}

	dsn, err := ParseSentryDSN(rawDSN)
	if err != nil {
		log.Printf("[sentry-go] invalid SENTRY_DSN: %v", err)
		return eventID
	}

	envelope, err := BuildSentryEnvelope(dsn, eventID, level, message, stack, route, method)
	if err != nil {
		log.Printf("[sentry-go] failed building envelope: %v", err)
		return eventID
	}

	go func() {
		client := &http.Client{Timeout: 3 * time.Second}
		req, reqErr := http.NewRequest(http.MethodPost, dsn.EnvelopeURL(), bytes.NewReader(envelope))
		if reqErr != nil {
			return
		}
		req.Header.Set("Content-Type", "application/x-sentry-envelope")
		req.Header.Set(
			"X-Sentry-Auth",
			fmt.Sprintf("Sentry sentry_version=7, sentry_client=lxvos-go/1.0, sentry_key=%s", dsn.PublicKey),
		)
		resp, respErr := client.Do(req)
		if respErr != nil {
			return
		}
		_ = resp.Body.Close()
	}()

	return eventID
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

// RecoverAndTrack wraps an HTTP handler with panic recovery and 5xx error reporting to Sentry.
func RecoverAndTrack(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		defer func() {
			if recovered := recover(); recovered != nil {
				stack := string(debug.Stack())
				msg := fmt.Sprintf("panic recovered: %v", recovered)
				eventID := CaptureException("fatal", msg, stack, r.URL.Path, r.Method)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]any{
					"error":   "Internal server error",
					"eventId": eventID,
				})
			}
		}()

		next.ServeHTTP(rec, r)
		if rec.status >= http.StatusInternalServerError {
			CaptureException(
				"error",
				fmt.Sprintf("HTTP %d response returned by handler", rec.status),
				"",
				r.URL.Path,
				r.Method,
			)
		}
	})
}
