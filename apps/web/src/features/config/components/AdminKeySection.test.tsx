import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminKeyStatus, ChangeAdminKeyResult } from '@/services/api/usageService';

const mocks = vi.hoisted(() => ({
  getAdminKeyStatus: vi.fn(),
  changeAdminKey: vi.fn(),
  updateManagementKey: vi.fn(),
  showNotification: vi.fn(),
  copyToClipboard: vi.fn(),
  managementKey: 'cpamp_current_secret',
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/utils/clipboard', () => ({
  copyToClipboard: (...args: unknown[]) => mocks.copyToClipboard(...args),
}));

vi.mock('@/stores', () => ({
  useAuthStore: (selector: (state: { managementKey: string; updateManagementKey: typeof mocks.updateManagementKey }) => unknown) =>
    selector({
      managementKey: mocks.managementKey,
      updateManagementKey: mocks.updateManagementKey,
    }),
  useNotificationStore: () => ({
    showNotification: mocks.showNotification,
  }),
}));

vi.mock('@/services/api/usageService', async () => {
  const actual = await vi.importActual<typeof import('@/services/api/usageService')>(
    '@/services/api/usageService'
  );
  return {
    ...actual,
    usageServiceApi: {
      ...actual.usageServiceApi,
      getAdminKeyStatus: (...args: unknown[]) => mocks.getAdminKeyStatus(...args),
      changeAdminKey: (...args: unknown[]) => mocks.changeAdminKey(...args),
    },
  };
});

import { AdminKeySection } from './AdminKeySection';

const flushMicrotasks = async () => {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('AdminKeySection', () => {
  let renderer: ReactTestRenderer | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.managementKey = 'cpamp_current_secret';
    mocks.copyToClipboard.mockResolvedValue(true);
    mocks.getAdminKeyStatus.mockResolvedValue({
      source: 'db',
      managedByEnv: false,
      credentialSource: 'generated',
      createdAtMs: 1700000000000,
    } satisfies AdminKeyStatus);
  });

  afterEach(async () => {
    if (renderer) {
      await act(async () => {
        renderer?.unmount();
      });
      renderer = null;
    }
  });

  it('validates inputs and updates auth store seamlessly on success', async () => {
    mocks.changeAdminKey.mockResolvedValue({
      generated: false,
      status: {
        source: 'db',
        managedByEnv: false,
        credentialSource: 'ui',
        createdAtMs: 1700000000000,
        rotatedAtMs: 1700000100000,
      },
    } satisfies ChangeAdminKeyResult);

    await act(async () => {
      renderer = create(
        <AdminKeySection
          panelHostedByUsageService={true}
          detectedPanelBase="http://127.0.0.1:18317"
        />
      );
    });
    await flushMicrotasks();

    expect(mocks.getAdminKeyStatus).toHaveBeenCalledWith(
      'http://127.0.0.1:18317',
      'cpamp_current_secret'
    );

    const root = renderer!.root;
    const currentInput = root.findByProps({ name: 'cpamp-current-admin-key' });
    const newInput = root.findByProps({ name: 'cpamp-new-admin-key' });
    const confirmInput = root.findByProps({ name: 'cpamp-confirm-admin-key' });
    const form = root.findByType('form');

    // Mismatched confirmation blocks submission
    await act(async () => {
      currentInput.props.onChange({ target: { value: 'cpamp_current_secret' } });
      newInput.props.onChange({ target: { value: 'my-new-password-123' } });
      confirmInput.props.onChange({ target: { value: 'different-password' } });
    });
    await act(async () => {
      await form.props.onSubmit({ preventDefault: () => undefined });
    });
    expect(mocks.changeAdminKey).not.toHaveBeenCalled();

    // Matching valid confirmation submits and updates auth store
    await act(async () => {
      confirmInput.props.onChange({ target: { value: 'my-new-password-123' } });
    });
    await act(async () => {
      await form.props.onSubmit({ preventDefault: () => undefined });
    });
    await flushMicrotasks();

    expect(mocks.changeAdminKey).toHaveBeenCalledWith(
      'http://127.0.0.1:18317',
      {
        currentAdminKey: 'cpamp_current_secret',
        newAdminKey: 'my-new-password-123',
      },
      'cpamp_current_secret'
    );
    expect(mocks.updateManagementKey).toHaveBeenCalledWith('my-new-password-123');
    expect(mocks.showNotification).toHaveBeenCalledWith(
      'config_management.manager.admin_key_change_success',
      'success'
    );
    // One-time saved banner is displayed
    expect(root.findAllByProps({ role: 'status' }).length).toBe(1);
  });

  it('shows env-managed lock notice and hides form when managedByEnv is true', async () => {
    mocks.getAdminKeyStatus.mockResolvedValue({
      source: 'env',
      managedByEnv: true,
      managedBy: 'env',
    } satisfies AdminKeyStatus);

    await act(async () => {
      renderer = create(
        <AdminKeySection
          panelHostedByUsageService={true}
          detectedPanelBase="http://127.0.0.1:18317"
        />
      );
    });
    await flushMicrotasks();

    const root = renderer!.root;
    expect(root.findAllByType('form')).toHaveLength(0);
    const allText = JSON.stringify(renderer!.toJSON());
    expect(allText).toContain('config_management.manager.admin_key_env_managed_hint');
  });
});
