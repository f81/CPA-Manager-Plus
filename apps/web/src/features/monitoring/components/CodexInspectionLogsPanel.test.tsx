import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type { InspectionLogViewEntry } from '@/features/monitoring/model/codexInspectionPresentation';
import { CodexInspectionLogsPanel } from './CodexInspectionLogsPanel';

const logs: InspectionLogViewEntry[] = [
  {
    id: 'info-log',
    level: 'info',
    message: 'Loading authentication files; target: Codex + xAI',
    timestamp: Date.UTC(2026, 6, 23, 12, 0, 0),
  },
  {
    id: 'error-log',
    level: 'error',
    message: 'xai@example.com -> Disable (Billing check: spending limit reached)',
    detail: '{"provider":"xai","inspectionMode":"Billing check"}',
    timestamp: Date.UTC(2026, 6, 23, 12, 0, 1),
  },
];

const renderPanel = ({
  logsCollapsed = false,
  levelFilter = 'all',
}: {
  logsCollapsed?: boolean;
  levelFilter?: 'all' | 'info' | 'success' | 'warning' | 'error';
} = {}) =>
  renderToStaticMarkup(
    <CodexInspectionLogsPanel
      logs={logs}
      logsCollapsed={logsCollapsed}
      levelFilter={levelFilter}
      logListRef={createRef<HTMLDivElement>()}
      locale="en"
      t={i18n.getFixedT('en')}
      onLevelFilterChange={vi.fn()}
      onToggleCollapsed={vi.fn()}
    />
  );

describe('CodexInspectionLogsPanel', () => {
  it('renders concise summaries and keeps structured data behind details', () => {
    const markup = renderPanel();

    expect(markup).toContain('Loading authentication files; target: Codex + xAI');
    expect(markup).toContain('xai@example.com -&gt; Disable (Billing check: spending limit reached)');
    expect(markup).toContain('<details');
    expect(markup).toContain('Details');
    expect(markup).toContain('inspectionMode');
  });

  it('applies the same level filter to local and server log entries', () => {
    const markup = renderPanel({ levelFilter: 'error' });

    expect(markup).not.toContain('Loading authentication files; target: Codex + xAI');
    expect(markup).toContain('xai@example.com -&gt; Disable (Billing check: spending limit reached)');
  });

  it('distinguishes an empty level filter from an inspection that has not started', () => {
    const markup = renderPanel({ levelFilter: 'warning' });

    expect(markup).toContain('No logs match the selected level.');
    expect(markup).not.toContain('Inspection has not started yet.');
  });

  it('uses the shared collapsed presentation without rendering log details', () => {
    const markup = renderPanel({ logsCollapsed: true });

    expect(markup).toContain('Logs collapsed, 2 entries in total.');
    expect(markup).not.toContain('<details');
    expect(markup).not.toContain('xai@example.com');
  });
});
