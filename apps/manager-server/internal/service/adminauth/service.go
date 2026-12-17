package adminauth

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/config"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/model"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/security"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/store"
)

const MinAdminKeyLength = 8

var (
	ErrAdminKeyEnvManaged     = errors.New("admin key is managed by environment variables or secret file")
	ErrCurrentAdminKeyInvalid = errors.New("current admin key is invalid")
	ErrNewAdminKeyRequired    = errors.New("new admin key is required")
	ErrNewAdminKeyTooShort    = errors.New("new admin key must be at least 8 characters")
	ErrNewAdminKeyUnchanged   = errors.New("new admin key must be different from current admin key")
)

type AdminKeyStatus struct {
	Source           string `json:"source"`
	ManagedByEnv     bool   `json:"managedByEnv"`
	ManagedBy        string `json:"managedBy,omitempty"`
	CredentialSource string `json:"credentialSource,omitempty"`
	CreatedAtMS      int64  `json:"createdAtMs,omitempty"`
	RotatedAtMS      int64  `json:"rotatedAtMs,omitempty"`
}

type ChangeAdminKeyRequest struct {
	CurrentAdminKey string `json:"currentAdminKey"`
	NewAdminKey     string `json:"newAdminKey"`
	Generate        bool   `json:"generate,omitempty"`
}

type ChangeAdminKeyResult struct {
	AdminKey  string         `json:"adminKey,omitempty"`
	Generated bool           `json:"generated"`
	Status    AdminKeyStatus `json:"status"`
}

type Service struct {
	cfg   config.Config
	store *store.Store
}

func New(cfg config.Config, store *store.Store) *Service {
	return &Service{cfg: cfg, store: store}
}

func (s *Service) VerifyHeader(ctx context.Context, authorizationHeader string) (bool, error) {
	credential, ok, err := s.store.LoadAdminCredential(ctx)
	if err != nil {
		return false, err
	}
	if !ok {
		return false, errors.New("admin credential is not initialized")
	}
	return security.VerifyAdminKey(credential, security.ExtractBearerToken(authorizationHeader)), nil
}

func (s *Service) VerifyPanelHeader(ctx context.Context, authorizationHeader string) (bool, error) {
	return s.VerifyHeader(ctx, authorizationHeader)
}

func (s *Service) VerifySubmittedExternalConfigHeader(ctx context.Context, authorizationHeader string, cfg store.ManagerConfig) (bool, error) {
	return s.VerifyHeader(ctx, authorizationHeader)
}

func (s *Service) PanelUsesExternalManagementKey(ctx context.Context) (bool, error) {
	return false, nil
}

func (s *Service) Status(ctx context.Context) (AdminKeyStatus, error) {
	credential, ok, err := s.store.LoadAdminCredential(ctx)
	if err != nil {
		return AdminKeyStatus{}, err
	}
	return s.buildStatus(credential, ok), nil
}

func (s *Service) ChangeAdminKey(ctx context.Context, req ChangeAdminKeyRequest) (ChangeAdminKeyResult, error) {
	if s.isExternallyManaged() {
		return ChangeAdminKeyResult{}, ErrAdminKeyEnvManaged
	}

	existing, ok, err := s.store.LoadAdminCredential(ctx)
	if err != nil {
		return ChangeAdminKeyResult{}, err
	}
	if !ok {
		return ChangeAdminKeyResult{}, errors.New("admin credential is not initialized")
	}
	if !security.VerifyAdminKey(existing, req.CurrentAdminKey) {
		return ChangeAdminKeyResult{}, ErrCurrentAdminKeyInvalid
	}

	var newKey string
	var source string
	generated := false
	if req.Generate {
		value, err := security.GenerateAdminKey()
		if err != nil {
			return ChangeAdminKeyResult{}, err
		}
		newKey = value
		source = "ui-generated"
		generated = true
	} else {
		newKey = strings.TrimSpace(req.NewAdminKey)
		if newKey == "" {
			return ChangeAdminKeyResult{}, ErrNewAdminKeyRequired
		}
		if utf8.RuneCountInString(newKey) < MinAdminKeyLength {
			return ChangeAdminKeyResult{}, ErrNewAdminKeyTooShort
		}
		if security.VerifyAdminKey(existing, newKey) {
			return ChangeAdminKeyResult{}, ErrNewAdminKeyUnchanged
		}
		source = "ui"
	}

	credential, err := security.NewAdminCredential(newKey, source)
	if err != nil {
		return ChangeAdminKeyResult{}, err
	}
	if existing.CreatedAtMS > 0 {
		credential.CreatedAtMS = existing.CreatedAtMS
	}
	credential.RotatedAtMS = time.Now().UnixMilli()
	if err := s.store.SaveAdminCredential(ctx, credential); err != nil {
		return ChangeAdminKeyResult{}, err
	}

	result := ChangeAdminKeyResult{
		Generated: generated,
		Status:    s.buildStatus(credential, true),
	}
	if generated {
		result.AdminKey = newKey
	}
	return result, nil
}

func (s *Service) isExternallyManaged() bool {
	return strings.TrimSpace(s.cfg.AdminKey) != ""
}

func (s *Service) buildStatus(credential model.AdminCredential, ok bool) AdminKeyStatus {
	managed := s.isExternallyManaged()
	status := AdminKeyStatus{
		Source:       "db",
		ManagedByEnv: managed,
	}
	if managed {
		status.Source = "env"
		managedBy := strings.TrimSpace(s.cfg.AdminKeyManagedBy)
		if managedBy == "" {
			managedBy = "env"
		}
		status.ManagedBy = managedBy
	}
	if ok {
		status.CredentialSource = credential.Source
		status.CreatedAtMS = credential.CreatedAtMS
		status.RotatedAtMS = credential.RotatedAtMS
	}
	return status
}
