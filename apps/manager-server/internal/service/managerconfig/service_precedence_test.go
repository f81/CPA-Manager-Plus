package managerconfig

import (
	"context"
	"testing"

	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/collector"
	collectorservice "github.com/seakee/cpa-manager-plus/apps/manager-server/internal/service/collector"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/store"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/testutil"
)

func TestResolveEffectiveCPAConnection(t *testing.T) {
	persisted := LegacyConnection{BaseURL: "http://persisted.local:8317", ManagementKey: "persisted-key"}
	env := LegacyConnection{BaseURL: "http://env.local:8317", ManagementKey: "env-key"}
	partial := LegacyConnection{BaseURL: "http://partial.local:8317"}

	tests := []struct {
		name                  string
		persisted             LegacyConnection
		persistedOverridesEnv bool
		env                   LegacyConnection
		envConfigured         bool
		wantConnection        LegacyConnection
		wantSource            Source
	}{
		{
			name:                  "saved connection overrides the environment",
			persisted:             persisted,
			persistedOverridesEnv: true,
			env:                   env,
			envConfigured:         true,
			wantConnection:        persisted,
			wantSource:            SourceDB,
		},
		{
			name:           "environment wins over a connection stored by an earlier release",
			persisted:      persisted,
			env:            env,
			envConfigured:  true,
			wantConnection: env,
			wantSource:     SourceEnv,
		},
		{
			name:           "stored connection wins when no environment connection exists",
			persisted:      persisted,
			wantConnection: persisted,
			wantSource:     SourceDB,
		},
		{
			name:           "environment provides the bootstrap connection",
			env:            env,
			envConfigured:  true,
			wantConnection: env,
			wantSource:     SourceEnv,
		},
		{
			name:           "incomplete saved connection cannot override the environment",
			persisted:      partial,
			env:            env,
			envConfigured:  true,
			wantConnection: env,
			wantSource:     SourceEnv,
		},
		{
			name:           "no connection at all",
			wantConnection: LegacyConnection{},
			wantSource:     SourceNone,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			connection, source := ResolveEffectiveCPAConnection(
				tt.persisted,
				tt.persistedOverridesEnv,
				tt.env,
				tt.envConfigured,
			)
			if connection != tt.wantConnection || source != tt.wantSource {
				t.Fatalf("connection = %#v source = %q, want %#v source = %q",
					connection, source, tt.wantConnection, tt.wantSource)
			}
		})
	}
}

func newTestService(t *testing.T, envKey string) (*Service, *store.Store) {
	t.Helper()
	cfg := testutil.NewConfig(t)
	cfg.CPAUpstreamURL = "http://env.local:8317"
	cfg.ManagementKey = envKey
	db := testutil.NewStore(t, cfg)
	return New(cfg, db, collectorservice.New(collector.NewManager(cfg, db))), db
}

func TestUpdateSavesConnectionThatOverridesTheEnvironment(t *testing.T) {
	cpa := testutil.NewCPAMock(t)
	cpa.ManagementKey = "rotated-management-key"
	service, db := newTestService(t, "management-key")
	ctx := context.Background()

	response, err := service.Update(ctx, store.ManagerConfig{
		CPAConnection: store.ManagerCPAConnectionConfig{
			CPABaseURL:    cpa.URL(),
			ManagementKey: "rotated-management-key",
		},
		Collector: store.ManagerCollectorConfig{Enabled: BoolPtr(false)},
	})
	if err != nil {
		t.Fatalf("update in environment-managed deployment: %v", err)
	}
	if response.Source != string(SourceDB) {
		t.Fatalf("source = %q, want %q", response.Source, SourceDB)
	}
	if response.Config.CPAConnection.CPABaseURL != cpa.URL() || !response.Config.CPAConnection.ManagementKeyConfigured {
		t.Fatalf("response connection = %#v", response.Config.CPAConnection)
	}

	saved, ok, err := db.LoadManagerConfig(ctx)
	if err != nil || !ok {
		t.Fatalf("load manager config ok=%v err=%v", ok, err)
	}
	if saved.CPAConnection.ManagementKey != "rotated-management-key" || !saved.CPAConnection.OverridesEnv {
		t.Fatalf("saved connection = %#v", saved.CPAConnection)
	}

	setup, source, ok, err := service.ResolveSetupWithSource(ctx)
	if err != nil || !ok {
		t.Fatalf("resolve setup ok=%v err=%v", ok, err)
	}
	if source != SourceDB || setup.ManagementKey != "rotated-management-key" || setup.CPAUpstreamURL != cpa.URL() {
		t.Fatalf("resolved setup = %#v source = %q", setup, source)
	}

	resolved, source, _, err := service.ResolveManagerConfigWithSource(ctx)
	if err != nil {
		t.Fatalf("resolve manager config: %v", err)
	}
	if source != SourceDB || resolved.CPAConnection.ManagementKey != "rotated-management-key" {
		t.Fatalf("resolved manager config = %#v source = %q", resolved.CPAConnection, source)
	}
}

func TestUpdateKeepsEnvironmentConnectionOutOfTheStore(t *testing.T) {
	cpa := testutil.NewCPAMock(t)
	cfg := testutil.NewConfig(t)
	cfg.CPAUpstreamURL = cpa.URL()
	cfg.ManagementKey = "management-key"
	db := testutil.NewStore(t, cfg)
	service := New(cfg, db, collectorservice.New(collector.NewManager(cfg, db)))
	ctx := context.Background()

	response, err := service.Update(ctx, store.ManagerConfig{
		CPAConnection: store.ManagerCPAConnectionConfig{CPABaseURL: cpa.URL()},
		Collector:     store.ManagerCollectorConfig{Enabled: BoolPtr(false)},
	})
	if err != nil {
		t.Fatalf("update collector settings: %v", err)
	}
	if response.Source != string(SourceEnv) {
		t.Fatalf("source = %q, want %q", response.Source, SourceEnv)
	}

	saved, ok, err := db.LoadManagerConfig(ctx)
	if err != nil || !ok {
		t.Fatalf("load manager config ok=%v err=%v", ok, err)
	}
	if saved.CPAConnection.ManagementKey != "" {
		t.Fatalf("environment secret was stored: %#v", saved.CPAConnection)
	}

	resolved, source, _, err := service.ResolveManagerConfigWithSource(ctx)
	if err != nil {
		t.Fatalf("resolve manager config: %v", err)
	}
	if source != SourceEnv || resolved.CPAConnection.ManagementKey != "management-key" {
		t.Fatalf("resolved manager config = %#v source = %q", resolved.CPAConnection, source)
	}
}
