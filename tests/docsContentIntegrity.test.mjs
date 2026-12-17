import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsRoot = path.join(repoRoot, 'apps/docs');
const configPath = path.join(docsRoot, '.vitepress/config.ts');

const contentRoots = [
  'guide',
  'gateway',
  'manual',
  'deployment',
  'operations',
  'migration',
  'troubleshooting',
  'reference',
];

const markdownFiles = (root) => {
  const result = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolutePath);
      else if (entry.isFile() && entry.name.endsWith('.md')) result.push(absolutePath);
    }
  };
  visit(root);
  return result;
};

const routeToMarkdownPath = (route) => {
  if (route === '/') return path.join(docsRoot, 'index.md');
  return path.join(docsRoot, `${route.replace(/^\//, '')}.md`);
};

describe('documentation content integrity', () => {
  it('keeps the English documentation page set complete', () => {
    for (const root of contentRoots) {
      expect(existsSync(path.join(docsRoot, root)), root).toBe(true);
      expect(markdownFiles(path.join(docsRoot, root)).length, root).toBeGreaterThan(0);
    }
    expect(existsSync(path.join(docsRoot, 'index.md'))).toBe(true);
    expect(existsSync(path.join(docsRoot, 'en'))).toBe(false);
  });

  it('keeps local VitePress navigation and sidebar links resolvable', () => {
    const config = readFileSync(configPath, 'utf8');
    const routes = [...config.matchAll(/link:\s*'([^']+)'/g)]
      .map((match) => match[1])
      .filter((route) => route.startsWith('/'));
    const missing = [...new Set(routes)].filter((route) => !existsSync(routeToMarkdownPath(route)));

    expect(missing).toEqual([]);
  });

  it('requires title and description frontmatter on discovery-critical pages', () => {
    const criticalPages = [
      'index.md',
      'guide/choosing-a-panel.md',
      'deployment/cpa-panel.md',
      'reference/capability-matrix.md',
      'manual/ai-providers.md',
      'manual/codex-inspection.md',
      'manual/monitoring.md',
      'manual/usage-analytics.md',
    ];

    for (const relativePath of criticalPages) {
      const content = readFileSync(path.join(docsRoot, relativePath), 'utf8');
      expect(content, `${relativePath} title`).toMatch(/^---[\s\S]*?\ntitle:\s*.+/);
      expect(content, `${relativePath} description`).toMatch(/^---[\s\S]*?\ndescription:\s*.+/);
    }
  });

  it('keeps README discovery language and primary docs entry points', () => {
    const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

    expect(readme).toContain('CPA / CLIProxyAPI management panel');
    expect(readme).toContain('Choosing A CPA Panel');
    expect(readme).toContain('CPAMP Lightweight Panel');
    expect(readme).toContain('Capability Matrix');
    expect(readme).not.toContain('README_CN.md');
  });

  it('keeps lightweight-panel and Manager Server boundaries accurate', () => {
    const docsContent = markdownFiles(docsRoot)
      .map((filePath) => readFileSync(filePath, 'utf8'))
      .join('\n');
    const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

    expect(readme).not.toContain('| CPA-hosted panel');
    expect(docsContent).not.toContain('After connecting Manager Server');
    expect(docsContent).not.toContain('full usage features still need Manager Server');
    expect(docsContent).not.toContain('remote-management.panel-repo');
    expect(docsContent).toContain('panel-github-repository');
  });

  it('separates runnable product modes from the demo preview', () => {
    const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
    const docsIndex = readFileSync(path.join(docsRoot, 'index.md'), 'utf8');
    const choosingPanel = readFileSync(path.join(docsRoot, 'guide/choosing-a-panel.md'), 'utf8');
    const capabilityMatrix = readFileSync(
      path.join(docsRoot, 'reference/capability-matrix.md'),
      'utf8'
    );

    expect(readme).toContain('| CPAMP Lightweight Panel');
    expect(readme).toContain('| CPAMP Full Mode');
    expect(readme).not.toContain('| Live Demo');
    expect(readme).toContain('It is not a deployment or runtime mode');
    expect(readme).not.toContain('| Native Manager Server');
    expect(docsIndex.split('## Preview The Interface')[0]).not.toContain('<h3>Live Demo</h3>');
    expect(docsIndex).toContain('not a deployment or runtime mode');
    expect(choosingPanel).not.toContain('| Live Demo');
    expect(choosingPanel).toContain('It is not a panel, deployment option, or runtime mode');
    expect(capabilityMatrix).toContain('CPAMP Lightweight Panel');
    expect(capabilityMatrix).toContain('CPAMP Full Mode');
    expect(capabilityMatrix).not.toContain('| Live Demo');
    expect(capabilityMatrix).toContain('The Live Demo is not a runtime mode');
    expect(capabilityMatrix).not.toContain('| Native Manager Server');
  });

  it('keeps primary documentation user-focused and progressive', () => {
    const config = readFileSync(configPath, 'utf8');
    const gettingStarted = readFileSync(path.join(docsRoot, 'guide/getting-started.md'), 'utf8');
    const dashboard = readFileSync(path.join(docsRoot, 'manual/dashboard.md'), 'utf8');
    const troubleshooting = readFileSync(
      path.join(docsRoot, 'troubleshooting/request-monitoring.md'),
      'utf8'
    );
    const releases = readFileSync(path.join(docsRoot, 'reference/releases.md'), 'utf8');

    expect(config).toContain("text: 'Get Started'");
    expect(config).toContain("text: 'Daily Use'");
    expect(config).toContain("text: 'Maintenance And Troubleshooting'");
    expect(config).toMatch(/text: 'Advanced Configuration',\n\s+collapsed: true/);
    expect(config).toMatch(/text: 'Reference',\n\s+collapsed: true/);
    expect(config).not.toContain('Performance Report (2026-07-10)');

    expect(gettingStarted).toContain('Path 1: Install Lightweight Panel');
    expect(gettingStarted).toContain('Path 2: Install Full Mode');
    expect(gettingStarted).not.toMatch(/^services:/m);

    expect(dashboard).not.toContain('hourly rollup');
    expect(troubleshooting.indexOf('## Check In This Order')).toBeLessThan(
      troubleshooting.indexOf('Advanced diagnostics')
    );

    expect(releases).not.toContain('docs/release-notes');
    expect(releases).not.toContain('GitHub Actions');
  });
});
