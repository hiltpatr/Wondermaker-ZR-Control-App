import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { PrinterConnection } from '../api/connection';
import type { ConnectionSnapshot, PrinterConfig } from '../api/types';
import { moveItem } from '../lib/order';
import { attachNotifier, detachNotifier, keepAliveActive, setServiceStoppedHandler } from './notifier';

const KEY = 'printers.v1';
const keyName = (id: string) => `apikey.${id}`;

interface StoreState {
  loaded: boolean;
  printers: PrinterConfig[];
}

let state: StoreState = { loaded: false, printers: [] };
const listeners = new Set<() => void>();
const connections = new Map<string, PrinterConnection>();
const wanted = new Set<string>();

function setState(next: Partial<StoreState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

async function persist() {
  await AsyncStorage.setItem(KEY, JSON.stringify(state.printers));
}

export async function initStore() {
  if (state.loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    setState({ loaded: true, printers: raw ? (JSON.parse(raw) as PrinterConfig[]) : [] });
  } catch {
    setState({ loaded: true });
  }
}

export function usePrinters() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => state,
  );
}

export function newId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export async function getApiKey(id: string): Promise<string | undefined> {
  try {
    return (await SecureStore.getItemAsync(keyName(id))) ?? undefined;
  } catch {
    return undefined;
  }
}

async function saveApiKey(id: string, key: string | undefined) {
  if (key) await SecureStore.setItemAsync(keyName(id), key);
  else await SecureStore.deleteItemAsync(keyName(id));
}

export async function savePrinter(cfg: PrinterConfig, apiKey: string | undefined) {
  const exists = state.printers.some((p) => p.id === cfg.id);
  const printers = exists ? state.printers.map((p) => (p.id === cfg.id ? cfg : p)) : [...state.printers, cfg];
  setState({ printers });
  await persist();
  await saveApiKey(cfg.id, apiKey);
  connections.get(cfg.id)?.updateConfig(cfg, apiKey);
}

/** Move a printer up (-1) or down (+1) in the home screen list; the order is saved. */
export async function movePrinter(id: string, delta: number) {
  const printers = moveItem(state.printers, id, delta);
  if (printers === state.printers) return;
  setState({ printers });
  await persist();
}

/** Save the Dashboard tile order for one printer without disturbing its live connection. */
export async function setDashboardOrder(id: string, dashboardOrder: string[]) {
  setState({ printers: state.printers.map((p) => (p.id === id ? { ...p, dashboardOrder } : p)) });
  await persist();
}

export async function removePrinter(id: string) {
  connections.get(id)?.stop();
  detachNotifier(id);
  connections.delete(id);
  wanted.delete(id);
  setState({ printers: state.printers.filter((p) => p.id !== id) });
  await persist();
  await saveApiKey(id, undefined);
  await AsyncStorage.removeItem(`slots.${id}`);
}

export async function ensureConnection(id: string): Promise<PrinterConnection | undefined> {
  const existing = connections.get(id);
  if (existing) return existing;
  const cfg = state.printers.find((p) => p.id === id);
  if (!cfg) return undefined;
  const conn = new PrinterConnection(cfg, await getApiKey(id));
  // Another caller may have created it while we awaited the key.
  if (connections.has(id)) return connections.get(id);
  connections.set(id, conn);
  attachNotifier(id, conn);
  return conn;
}

export async function startConnection(id: string) {
  wanted.add(id);
  const c = await ensureConnection(id);
  c?.start();
  return c;
}

// Keep sockets only while the app is in the foreground, unless the keep-alive service is watching a print.
AppState.addEventListener('change', (s) => {
  connections.forEach((c, id) => {
    if (s === 'active') {
      if (wanted.has(id)) c.start();
    } else if (!keepAliveActive()) c.stop();
  });
});

setServiceStoppedHandler(() => connections.forEach((c) => c.stop()));

const EMPTY: ConnectionSnapshot = {
  phase: 'idle',
  klippyState: 'unknown',
  status: {},
  objectList: [],
  tools: [],
  activeTool: -1,
  webcams: [],
  lastUpdate: 0,
};
const noopSub = () => () => {};

export function useConnection(id: string) {
  const [conn, setConn] = useState<PrinterConnection | undefined>(connections.get(id));
  useEffect(() => {
    let alive = true;
    startConnection(id).then((c) => alive && setConn(c));
    return () => {
      alive = false;
    };
  }, [id]);
  const snap = useSyncExternalStore(conn ? conn.subscribe : noopSub, conn ? conn.getSnapshot : () => EMPTY);
  return { conn, snap };
}
