package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestUserHasTeamAndRole(t *testing.T) {
	member := &User{
		ID:        "usr_member",
		TeamRoles: map[string][]string{"team_alpha": {"member"}},
	}

	if !member.HasTeam("team_alpha") {
		t.Error("expected member to belong to team_alpha")
	}
	if member.HasTeam("team_other") {
		t.Error("expected member not to belong to team_other")
	}
	if member.HasTeam("") {
		t.Error("expected empty teamID to return false")
	}
	if !member.HasTeamRole("team_alpha", RoleMember) {
		t.Error("expected member role to satisfy member minimum")
	}
	if member.HasTeamRole("team_alpha", RoleAdmin) {
		t.Error("expected member role not to satisfy admin minimum")
	}
	if member.HasTeamRole("team_other", RoleViewer) {
		t.Error("expected no role in an unrelated team")
	}

	owner := &User{
		ID:        "usr_owner",
		TeamRoles: map[string][]string{"team_alpha": {"owner"}},
	}
	if !owner.HasTeamRole("team_alpha", RoleAdmin) {
		t.Error("expected owner to satisfy admin minimum via role hierarchy")
	}
}

func TestGetUserFallback(t *testing.T) {
	if user := GetUser(context.Background()); user != nil {
		t.Errorf("expected nil fallback for an anonymous context, got %+v", user)
	}
}

func TestExtractBearerToken(t *testing.T) {
	cases := []struct {
		name   string
		header string
		want   string
	}{
		{"valid", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.signature", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.signature"},
		{"missing", "", ""},
		{"wrong scheme", "Basic abc.def.ghi", ""},
		{"too short", "Bearer abc.def.ghi", ""},
		{"not a jwt", "Bearer this-is-not-a-jwt-token-at-all", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
			if tc.header != "" {
				req.Header.Set("Authorization", tc.header)
			}
			if got := extractBearerToken(req); got != tc.want {
				t.Errorf("extractBearerToken() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestStripSpoofableHeaders(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
	req.Header.Set("X-User-Id", "spoofed")
	req.Header.Set("X-Appwrite-Key", "spoofed")
	req.Header.Set("Authorization", "Bearer keep-me")

	stripSpoofableHeaders(req)

	if req.Header.Get("X-User-Id") != "" || req.Header.Get("X-Appwrite-Key") != "" {
		t.Error("expected spoofable identity headers to be stripped")
	}
	if req.Header.Get("Authorization") != "Bearer keep-me" {
		t.Error("expected the Authorization header to be preserved")
	}
}

func TestRequireAuthRejectsMissingToken(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("next handler must not run without a token")
	})
	req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
	rec := httptest.NewRecorder()

	RequireAuth(next).ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestRequireTeamRole(t *testing.T) {
	user := &User{ID: "usr_member", TeamRoles: map[string][]string{"team_alpha": {"member"}}}

	call := func(teamID string, minRole TeamRole) int {
		var code int
		next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			code = http.StatusOK
		})
		req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
		if teamID != "" {
			req.Header.Set("X-Team-Id", teamID)
		}
		req = req.WithContext(context.WithValue(req.Context(), userContextKey, user))
		rec := httptest.NewRecorder()
		RequireTeamRole(minRole)(next).ServeHTTP(rec, req)
		if code == 0 {
			code = rec.Code
		}
		return code
	}

	if got := call("team_alpha", RoleMember); got != http.StatusOK {
		t.Errorf("expected 200 for member in team_alpha, got %d", got)
	}
	if got := call("team_alpha", RoleAdmin); got != http.StatusForbidden {
		t.Errorf("expected 403 for member requiring admin, got %d", got)
	}
	if got := call("team_other", RoleViewer); got != http.StatusForbidden {
		t.Errorf("expected 403 for outsider, got %d", got)
	}
}
