import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { PrintEventKind } from '../api/printEvents';

export interface NotifySettings {
  /** Master switch for print alerts (turned on only after the system permission is granted). */
  enabled: boolean;
  events: Record<PrintEventKind, boolean>;
  /** Keep the connection alive in the background while a print runs (Android foreground service). */
  keepAlive: boolean;
}

export const DEFAULT_NOTIFY: NotifySettings = {
  enabled: false,
  events: { complete: true, paused: true, error: true, cancelled: true },
  keepAlive: false,
};

const KEY = 'notify.settings.v1';
let current: NotifySettings = DEFAULT_NOTIFY;
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const getNotifySettings = () => current;

export function loadNotifySettings(): Promise<void> {
  loaded ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<NotifySettings>;
        current = { ...DEFAULT_NOTIFY, ...p, events: { ...DEFAULT_NOTIFY.events, ...(p.events ?? {}) } };
        listeners.forEach((l) => l());
      }
    } catch {
      /* keep defaults */
    }
  })();
  return loaded;
}

export async function updateNotifySettings(patch: Partial<NotifySettings>) {
  current = { ...current, ...patch, events: { ...current.events, ...(patch.events ?? {}) } };
  listeners.forEach((l) => l());
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* in-memory copy still applies */
  }
}

export function subscribeNotifySettings(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useNotifySettings(): NotifySettings {
  return useSyncExternalStore(subscribeNotifySettings, getNotifySettings);
}
