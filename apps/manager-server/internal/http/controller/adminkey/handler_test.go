package adminkey

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/app"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/config"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/security"
	adminauthsvc "github.com/seakee/cpa-manager-plus/apps/manager-server/internal/service/adminauth"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/store"
)

func newTestHandler(t *testing.T, cfg config.Config, initialKey string) *Handler {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "usage.sqlite"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	cred, err := security.NewAdminCredential(initialKey, "generated")
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}
	if err := st.SaveAdminCredential(context.Background(), cred); err != nil {
		t.Fatalf("save credential: %v", err)
	}

	return &Handler{
		App: &app.Context{
			Config:           cfg,
			Store:            st,
			AdminAuthService: adminauthsvc.New(cfg, st),
		},
	}
}

func TestHandlerRequiresAuthAndRotatesKey(t *testing.T) {
	h := newTestHandler(t, config.Config{}, "cpamp_initial_secret")

	// Unauthenticated GET -> 401
	unauthReq := httptest.NewRequest(http.MethodGet, "/usage-service/admin-key", nil)
	unauthRec := httptest.NewRecorder()
	h.Handle(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth GET status = %d, want 401", unauthRec.Code)
	}

	// Authenticated GET -> 200
	getReq := httptest.NewRequest(http.MethodGet, "/usage-service/admin-key", nil)
	getReq.Header.Set("Authorization", "Bearer cpamp_initial_secret")
	getRec := httptest.NewRecorder()
	h.Handle(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("auth GET status = %d, want 200, body=%s", getRec.Code, getRec.Body.String())
	}
	var status adminauthsvc.AdminKeyStatus
	if err := json.Unmarshal(getRec.Body.Bytes(), &status); err != nil {
		t.Fatalf("decode status: %v", err)
	}
	if status.Source != "db" || status.ManagedByEnv {
		t.Fatalf("unexpected status: %#v", status)
	}

	// Wrong currentAdminKey -> 400 with invalid_current_admin_key (not 401)
	badBody := `{"currentAdminKey":"wrong_secret","newAdminKey":"cpamp_rotated_secret"}`
	badReq := httptest.NewRequest(http.MethodPut, "/usage-service/admin-key", bytes.NewBufferString(badBody))
	badReq.Header.Set("Authorization", "Bearer cpamp_initial_secret")
	badRec := httptest.NewRecorder()
	h.Handle(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("wrong current key status = %d, want 400, body=%s", badRec.Code, badRec.Body.String())
	}
	var errPayload map[string]string
	_ = json.Unmarshal(badRec.Body.Bytes(), &errPayload)
	if errPayload["code"] != "invalid_current_admin_key" {
		t.Fatalf("error code = %q, want invalid_current_admin_key", errPayload["code"])
	}

	// Valid PUT -> 200
	putBody := `{"currentAdminKey":"cpamp_initial_secret","newAdminKey":"cpamp_rotated_secret"}`
	putReq := httptest.NewRequest(http.MethodPut, "/usage-service/admin-key", bytes.NewBufferString(putBody))
	putReq.Header.Set("Authorization", "Bearer cpamp_initial_secret")
	putRec := httptest.NewRecorder()
	h.Handle(putRec, putReq)
	if putRec.Code != http.StatusOK {
		t.Fatalf("valid PUT status = %d, want 200, body=%s", putRec.Code, putRec.Body.String())
	}

	// Old key now returns 401, new key returns 200
	oldReq := httptest.NewRequest(http.MethodGet, "/usage-service/admin-key", nil)
	oldReq.Header.Set("Authorization", "Bearer cpamp_initial_secret")
	oldRec := httptest.NewRecorder()
	h.Handle(oldRec, oldReq)
	if oldRec.Code != http.StatusUnauthorized {
		t.Fatalf("old key GET status = %d, want 401", oldRec.Code)
	}

	newReq := httptest.NewRequest(http.MethodGet, "/usage-service/admin-key", nil)
	newReq.Header.Set("Authorization", "Bearer cpamp_rotated_secret")
	newRec := httptest.NewRecorder()
	h.Handle(newRec, newReq)
	if newRec.Code != http.StatusOK {
		t.Fatalf("new key GET status = %d, want 200", newRec.Code)
	}
}

func TestHandlerRejectsEnvManagedAdminKey(t *testing.T) {
	h := newTestHandler(t, config.Config{
		AdminKey:          "cpamp_env_secret",
		AdminKeyManagedBy: "env",
	}, "cpamp_env_secret")

	putBody := `{"currentAdminKey":"cpamp_env_secret","newAdminKey":"cpamp_other_secret"}`
	putReq := httptest.NewRequest(http.MethodPut, "/usage-service/admin-key", bytes.NewBufferString(putBody))
	putReq.Header.Set("Authorization", "Bearer cpamp_env_secret")
	putRec := httptest.NewRecorder()
	h.Handle(putRec, putReq)
	if putRec.Code != http.StatusConflict {
		t.Fatalf("env-managed PUT status = %d, want 409, body=%s", putRec.Code, putRec.Body.String())
	}
	var errPayload map[string]string
	_ = json.Unmarshal(putRec.Body.Bytes(), &errPayload)
	if errPayload["code"] != "admin_key_env_managed" {
		t.Fatalf("error code = %q, want admin_key_env_managed", errPayload["code"])
	}
}
