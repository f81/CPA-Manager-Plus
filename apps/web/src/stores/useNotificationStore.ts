/**
 * Notification state management
 * Replaces the showNotification method from the original project
 */

import { create } from 'zustand';
import type { ReactNode } from 'react';
import type { Notification, NotificationType } from '@/types';
import { generateId } from '@/utils/helpers';
import { NOTIFICATION_DURATION_MS } from '@/utils/constants';

interface ConfirmationStepOptions {
  title?: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary' | 'secondary';
  width?: number | string;
}

interface ConfirmationOptions extends ConfirmationStepOptions {
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  secondConfirmation?: ConfirmationStepOptions;
}

interface NotificationState {
  notifications: Notification[];
  confirmation: {
    isOpen: boolean;
    isLoading: boolean;
    step: 1 | 2;
    options: ConfirmationOptions | null;
  };
  showNotification: (message: string, type?: NotificationType, duration?: number) => void;
  removeNotification: (id: string) => void;
  clearAll: () => void;
  showConfirmation: (options: ConfirmationOptions) => void;
  hideConfirmation: () => void;
  setConfirmationLoading: (loading: boolean) => void;
  advanceConfirmation: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  confirmation: {
    isOpen: false,
    isLoading: false,
    step: 1,
    options: null,
  },

  showNotification: (message, type = 'info', duration = NOTIFICATION_DURATION_MS) => {
    const id = generateId();
    const notification: Notification = {
      id,
      message,
      type,
      duration,
    };

    set((state) => ({
      notifications: [...state.notifications, notification],
    }));

    // Automatically remove notifications
    if (duration > 0) {
      setTimeout(() => {
        set((state) => ({
          notifications: state.notifications.filter((n) => n.id !== id),
        }));
      }, duration);
    }
  },

  removeNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }));
  },

  clearAll: () => {
    set({ notifications: [] });
  },

  showConfirmation: (options) => {
    const active = get().confirmation;
    if (active.isOpen && active.options) {
      if (active.isLoading) {
        options.onCancel?.();
        return;
      }
      active.options.onCancel?.();
    }
    set({
      confirmation: {
        isOpen: true,
        isLoading: false,
        step: 1,
        options,
      },
    });
  },

  hideConfirmation: () => {
    set((state) => ({
      confirmation: {
        ...state.confirmation,
        isOpen: false,
        isLoading: false,
        step: 1,
        options: null, // Cleanup
      },
    }));
  },

  setConfirmationLoading: (loading) => {
    set((state) => ({
      confirmation: {
        ...state.confirmation,
        isLoading: loading,
      },
    }));
  },

  advanceConfirmation: () => {
    set((state) => ({
      confirmation: {
        ...state.confirmation,
        isLoading: false,
        step: 2,
      },
    }));
  },
}));
