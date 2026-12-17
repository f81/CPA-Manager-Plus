import { defineConfig, type DefaultTheme } from 'vitepress';

const nav: DefaultTheme.NavItem[] = [
  { text: 'Home', link: '/' },
  { text: 'Choose A Panel', link: '/guide/choosing-a-panel' },
  { text: 'Lightweight Panel', link: '/deployment/cpa-panel' },
  { text: 'Get Started', link: '/guide/getting-started' },
  { text: 'Live Demo', link: 'https://seakee.github.io/CPA-Manager-Plus/' },
];

const sidebar: DefaultTheme.Sidebar = [
  {
    text: 'Get Started',
    items: [
      { text: 'Docs Home', link: '/' },
      { text: 'Choose A Mode', link: '/guide/choosing-a-panel' },
      { text: 'Quick Start', link: '/guide/getting-started' },
      { text: 'Install Lightweight Panel', link: '/deployment/cpa-panel' },
      { text: 'Install Full Mode', link: '/deployment/installer' },
    ],
  },
  {
    text: 'Daily Use',
    items: [
      { text: 'Dashboard', link: '/manual/dashboard' },
      { text: 'AI Providers', link: '/manual/ai-providers' },
      { text: 'Accounts', link: '/manual/accounts' },
      { text: 'OAuth Login', link: '/manual/oauth' },
      { text: 'Monitoring', link: '/manual/monitoring' },
      { text: 'Usage Analytics', link: '/manual/usage-analytics' },
      { text: 'Account Inspection (Codex / xAI)', link: '/manual/codex-inspection' },
      { text: 'Account Action Queue', link: '/manual/account-actions' },
      { text: 'Plugin Management', link: '/manual/plugins' },
      { text: 'Configuration', link: '/manual/configuration' },
    ],
  },
  {
    text: 'Maintenance And Troubleshooting',
    items: [
      { text: 'Upgrade CPAMP', link: '/operations/update' },
      { text: 'Backup And Restore', link: '/operations/backup' },
      { text: 'Reset Admin Key', link: '/operations/reset-admin-key' },
      {
        text: 'Monitoring Has No Data',
        link: '/troubleshooting/request-monitoring',
      },
      { text: 'Logs', link: '/manual/logs' },
      { text: 'System', link: '/manual/system' },
    ],
  },
  {
    text: 'Advanced Configuration',
    collapsed: true,
    items: [
      { text: 'How CPAMP Works With CPA', link: '/guide/runtime-model' },
      { text: 'Manual Docker Deployment', link: '/deployment/docker' },
      { text: 'Native Packages', link: '/deployment/native' },
      { text: 'Native Background Control', link: '/deployment/native-background-control' },
      { text: 'Reverse Proxy', link: '/deployment/reverse-proxy' },
      { text: 'Manager Server', link: '/operations/manager-server' },
      { text: 'Prepare The CPA Gateway', link: '/gateway/configuration' },
      { text: 'Client Configuration', link: '/gateway/clients' },
      {
        text: 'Configuration And Data Directory',
        link: '/operations/configuration',
      },
      { text: 'Model Prices', link: '/manual/model-prices' },
    ],
  },
  {
    text: 'Reference',
    collapsed: true,
    items: [
      { text: 'FAQ', link: '/reference/faq' },
      { text: 'Capability Matrix', link: '/reference/capability-matrix' },
      { text: 'Providers And Compatibility APIs', link: '/gateway/providers' },
      { text: 'Releases', link: '/reference/releases' },
      { text: 'Migrate From CPA-Manager', link: '/migration/from-cpa-manager' },
    ],
  },
];

const searchTranslations = {
  button: {
    buttonText: 'Search',
    buttonAriaLabel: 'Search docs',
  },
  modal: {
    noResultsText: 'No results found',
    resetButtonTitle: 'Clear search query',
    displayDetails: 'Display detailed list',
    footer: {
      selectText: 'to select',
      navigateText: 'to navigate',
      closeText: 'to close',
    },
  },
};

const editLinkPattern = 'https://github.com/seakee/CPA-Manager-Plus/edit/main/apps/docs/:path';

export default defineConfig({
  lang: 'en-US',
  title: 'CPA Manager Plus Docs',
  description:
    'CPA and CLIProxyAPI management panel documentation for request monitoring, usage analytics, cost, quota, account health, plugins, deployment, and operations.',
  base: '/CPA-Manager-Plus/docs/',
  lastUpdated: true,
  sitemap: {
    hostname: 'https://seakee.github.io/CPA-Manager-Plus/docs/',
  },
  transformPageData(pageData) {
    const siteTitle = 'CPA Manager Plus';
    const title = pageData.title ? `${pageData.title} | ${siteTitle}` : siteTitle;
    const description =
      pageData.description ||
      'CPA / CLIProxyAPI management panel and observability documentation for requests, cost, quota, failures, and account health.';
    const pagePath = pageData.relativePath.replace(/index\.md$/, '').replace(/\.md$/, '.html');
    const canonical = `https://seakee.github.io/CPA-Manager-Plus/docs/${pagePath}`;

    pageData.frontmatter.head ??= [];
    pageData.frontmatter.head.push(
      ['link', { rel: 'canonical', href: canonical }],
      ['meta', { property: 'og:type', content: 'article' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: canonical }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }]
    );
  },
  themeConfig: {
    search: {
      provider: 'local',
      options: {
        translations: searchTranslations,
      },
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/seakee/CPA-Manager-Plus' }],
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright 2026 Seakee.',
    },
    nav,
    sidebar,
    editLink: {
      pattern: editLinkPattern,
      text: 'Edit this page',
    },
    lastUpdated: {
      text: 'Last updated',
    },
    outline: {
      label: 'On this page',
    },
    docFooter: {
      prev: 'Previous page',
      next: 'Next page',
    },
    sidebarMenuLabel: 'Menu',
    returnToTopLabel: 'Return to top',
    langMenuLabel: 'Change language',
    darkModeSwitchLabel: 'Appearance',
    lightModeSwitchTitle: 'Switch to light mode',
    darkModeSwitchTitle: 'Switch to dark mode',
  },
});
