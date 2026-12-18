package worker

import (
	"context"
	"log"

	collectorpkg "github.com/seakee/cpa-manager-plus/apps/manager-server/internal/collector"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/config"
	collectorservice "github.com/seakee/cpa-manager-plus/apps/manager-server/internal/service/collector"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/service/managerconfig"
	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/store"
)

type CollectorWorker struct {
	cfg              config.Config
	store            *store.Store
	collectorService *collectorservice.Service
}

func NewCollectorWorker(cfg config.Config, store *store.Store, collectorService *collectorservice.Service) *CollectorWorker {
	return &CollectorWorker{
		cfg:              cfg,
		store:            store,
		collectorService: collectorService,
	}
}

func (w *CollectorWorker) Start(ctx context.Context) {
	// The resolved configuration carries the connection Manager Server
	// actually uses. A connection saved in the panel overrides the connection
	// the environment declares, so a rotated management key survives a
	// restart.
	resolved, _, found, err := managerconfig.New(w.cfg, w.store, w.collectorService).ResolveManagerConfigWithSource(ctx)
	if err != nil {
		log.Printf("resolve manager config: %v", err)
		return
	}
	if found && resolved.CPAConnection.CPABaseURL != "" && resolved.CPAConnection.ManagementKey != "" {
		if collectorservice.ManagerCollectorEnabled(resolved) {
			_ = w.collectorService.StartRuntime(ctx, collectorservice.RuntimeConfigFromManagerConfigWithFallback(resolved, w.cfg))
		}
		return
	}

	if setup, ok, err := w.store.LoadSetup(ctx); err == nil && ok {
		_ = w.collectorService.StartRuntime(ctx, collectorpkg.RuntimeConfig{
			CPAUpstreamURL: setup.CPAUpstreamURL,
			ManagementKey:  setup.ManagementKey,
			CollectorMode:  w.cfg.CollectorMode,
			Queue:          setup.Queue,
			PopSide:        setup.PopSide,
			BatchSize:      w.cfg.BatchSize,
			PollInterval:   w.cfg.PollInterval,
			TLSSkipVerify:  w.cfg.TLSSkipVerify,
		})
	} else if err != nil {
		log.Printf("load setup: %v", err)
	}
}

func (w *CollectorWorker) Stop(ctx context.Context) {
	if err := w.collectorService.Stop(ctx); err != nil {
		log.Printf("stop collector: %v", err)
	}
}
