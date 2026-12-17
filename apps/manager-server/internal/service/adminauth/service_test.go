package adminauth

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/config"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/security"
)

func TestServiceStatusReportsDBAndEnvSources(t *testing.T) {
	st := newResetTestStore(t)
	credential, err := security.NewAdminCredential("cpamp_initial_key", "generated")
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}
	if err := st.SaveAdminCredential(context.Background(), credential); err != nil {
		t.Fatalf("save credential: %v", err)
	}

	dbSvc := New(config.Config{}, st)
	dbStatus, err := dbSvc.Status(context.Background())
	if err != nil {
		t.Fatalf("db status: %v", err)
	}
	if dbStatus.Source != "db" || dbStatus.ManagedByEnv || dbStatus.ManagedBy != "" {
		t.Fatalf("db status = %#v", dbStatus)
	}
	if dbStatus.CredentialSource != "generated" || dbStatus.CreatedAtMS != credential.CreatedAtMS {
		t.Fatalf("db status metadata = %#v", dbStatus)
	}

	envSvc := New(config.Config{AdminKey: "cpamp_from_env", AdminKeyManagedBy: "env"}, st)
	envStatus, err := envSvc.Status(context.Background())
	if err != nil {
		t.Fatalf("env status: %v", err)
	}
	if envStatus.Source != "env" || !envStatus.ManagedByEnv || envStatus.ManagedBy != "env" {
		t.Fatalf("env status = %#v", envStatus)
	}

	fileSvc := New(config.Config{AdminKey: "cpamp_from_file", AdminKeyManagedBy: "file"}, st)
	fileStatus, err := fileSvc.Status(context.Background())
	if err != nil {
		t.Fatalf("file status: %v", err)
	}
	if fileStatus.Source != "env" || !fileStatus.ManagedByEnv || fileStatus.ManagedBy != "file" {
		t.Fatalf("file status = %#v", fileStatus)
	}
}

func TestServiceChangeAdminKeyCustomAndGenerated(t *testing.T) {
	st := newResetTestStore(t)
	initial, err := security.NewAdminCredential("cpamp_old_secret", "generated")
	if err != nil {
		t.Fatalf("create initial credential: %v", err)
	}
	if err := st.SaveAdminCredential(context.Background(), initial); err != nil {
		t.Fatalf("save initial credential: %v", err)
	}

	svc := New(config.Config{}, st)

	// Custom key rotation
	customResult, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "cpamp_old_secret",
		NewAdminKey:     "my-new-strong-pass",
	})
	if err != nil {
		t.Fatalf("change custom key: %v", err)
	}
	if customResult.Generated || customResult.AdminKey != "" {
		t.Fatalf("custom result should not echo key: %#v", customResult)
	}
	if customResult.Status.CredentialSource != "ui" || customResult.Status.RotatedAtMS <= 0 {
		t.Fatalf("custom status = %#v", customResult.Status)
	}
	if customResult.Status.CreatedAtMS != initial.CreatedAtMS {
		t.Fatalf("CreatedAtMS = %d, want %d", customResult.Status.CreatedAtMS, initial.CreatedAtMS)
	}
	if ok, err := svc.VerifyHeader(context.Background(), "Bearer my-new-strong-pass"); err != nil || !ok {
		t.Fatalf("new key verify ok=%v err=%v", ok, err)
	}
	if ok, err := svc.VerifyHeader(context.Background(), "Bearer cpamp_old_secret"); err != nil || ok {
		t.Fatalf("old key should fail verify ok=%v err=%v", ok, err)
	}

	// Generated key rotation
	genResult, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "my-new-strong-pass",
		Generate:        true,
	})
	if err != nil {
		t.Fatalf("change generated key: %v", err)
	}
	if !genResult.Generated || !strings.HasPrefix(genResult.AdminKey, "cpamp_") {
		t.Fatalf("generated result = %#v", genResult)
	}
	if genResult.Status.CredentialSource != "ui-generated" {
		t.Fatalf("generated status = %#v", genResult.Status)
	}
	if ok, err := svc.VerifyHeader(context.Background(), "Bearer "+genResult.AdminKey); err != nil || !ok {
		t.Fatalf("generated key verify ok=%v err=%v", ok, err)
	}
}

func TestServiceChangeAdminKeyValidationAndEnvGuard(t *testing.T) {
	st := newResetTestStore(t)
	initial, err := security.NewAdminCredential("cpamp_old_secret", "generated")
	if err != nil {
		t.Fatalf("create initial credential: %v", err)
	}
	if err := st.SaveAdminCredential(context.Background(), initial); err != nil {
		t.Fatalf("save initial credential: %v", err)
	}

	svc := New(config.Config{}, st)

	if _, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "wrong-key",
		NewAdminKey:     "new-valid-key",
	}); !errors.Is(err, ErrCurrentAdminKeyInvalid) {
		t.Fatalf("expected ErrCurrentAdminKeyInvalid, got %v", err)
	}

	if _, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "cpamp_old_secret",
		NewAdminKey:     "   ",
	}); !errors.Is(err, ErrNewAdminKeyRequired) {
		t.Fatalf("expected ErrNewAdminKeyRequired, got %v", err)
	}

	if _, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "cpamp_old_secret",
		NewAdminKey:     "short7",
	}); !errors.Is(err, ErrNewAdminKeyTooShort) {
		t.Fatalf("expected ErrNewAdminKeyTooShort, got %v", err)
	}

	if _, err := svc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "cpamp_old_secret",
		NewAdminKey:     "cpamp_old_secret",
	}); !errors.Is(err, ErrNewAdminKeyUnchanged) {
		t.Fatalf("expected ErrNewAdminKeyUnchanged, got %v", err)
	}

	envSvc := New(config.Config{AdminKey: "cpamp_old_secret", AdminKeyManagedBy: "env"}, st)
	if _, err := envSvc.ChangeAdminKey(context.Background(), ChangeAdminKeyRequest{
		CurrentAdminKey: "cpamp_old_secret",
		NewAdminKey:     "new-valid-key",
	}); !errors.Is(err, ErrAdminKeyEnvManaged) {
		t.Fatalf("expected ErrAdminKeyEnvManaged, got %v", err)
	}
}
