import { AppState } from 'react-native';
import type { PrinterConnection } from '../api/connection';
import { detectEvent, type WatchState } from '../api/printEvents';
import type { PrintState } from '../api/types';
import { showPrintEvent, showWatching, stopWatching } from '../lib/notifications';
import { getNotifySettings, loadNotifySettings, subscribeNotifySettings } from './notifySettings';

interface Watch {
  unsub: () => void;
  prev?: WatchState;
  lastEventAt: number;
  name: string;
  progress: number;
  active: boolean;
}

const watchers = new Map<string, Watch>();
let serviceRunning = false;
let serviceStarting = false;
let lastServiceText = '';
let started = false;
let onServiceStopped: (() => void) | null = null;

/** Lets the connection store close its sockets when the service ends while the app is in the background. */
export function setServiceStoppedHandler(fn: () => void) {
  onServiceStopped = fn;
}

/** True while the foreground service is keeping the app (and its printer connections) alive in the background. */
export const keepAliveActive = () => serviceRunning;

function serviceText(): string {
  const act = [...watchers.values()].filter((w) => w.active);
  if (act.length === 0) return '';
  return act
    .map((w) => `${w.name} ${Math.floor((w.progress * 100) / 5) * 5}%`)
    .join(' · ');
}

/** Start, update or stop the keep-alive service to match the settings and what the printers are doing. */
async function syncService() {
  const text = serviceText();
  const want = getNotifySettings().keepAlive && text !== '';
  if (!want) {
    if (serviceRunning || serviceStarting) {
      serviceRunning = false;
      lastServiceText = '';
      await stopWatching();
      if (AppState.currentState !== 'active') onServiceStopped?.();
    }
    return;
  }
  if (text === lastServiceText && serviceRunning) return;
  // Android only lets a foreground service start while the app is visible; once running it may update from the background.
  if (!serviceRunning && AppState.currentState !== 'active') return;
  if (serviceStarting) return;
  serviceStarting = true;
  try {
    if (await showWatching(text)) {
      serviceRunning = true;
      lastServiceText = text;
    }
  } finally {
    serviceStarting = false;
  }
}

function onSnapshot(id: string, conn: PrinterConnection) {
  const w = watchers.get(id);
  if (!w) return;
  const snap = conn.getSnapshot();
  // Ignore updates while disconnected or before the first status arrives, so stale data never looks like a change.
  if (snap.phase !== 'connected') return;
  const ps = snap.status['print_stats'];
  if (!ps || typeof ps.state !== 'string') return;
  const next: WatchState = { print: ps.state as PrintState, klippy: snap.klippyState };
  w.name = conn.printerConfig.name;
  w.progress = Number(snap.status['virtual_sdcard']?.progress) || 0;
  const wasActive = w.active;
  w.active = next.print === 'printing' || next.print === 'paused';

  const ev = detectEvent(w.prev, next, {
    name: w.name,
    filename: ps.filename || undefined,
    message: ps.message || undefined,
    klippyMessage: snap.klippyMessage,
  });
  w.prev = next;

  const s = getNotifySettings();
  // While the app is on screen the person can already see the change; alerts are for when it is not.
  if (ev && s.enabled && s.events[ev.kind] && AppState.currentState !== 'active' && Date.now() - w.lastEventAt > 5000) {
    w.lastEventAt = Date.now();
    void showPrintEvent(ev, id);
  }
  if (w.active !== wasActive || w.active) void syncService();
}

/** Watch one printer connection for print events. Safe to call repeatedly for the same printer. */
export function attachNotifier(id: string, conn: PrinterConnection) {
  if (!started) {
    started = true;
    void loadNotifySettings().then(() => void syncService());
    subscribeNotifySettings(() => void syncService());
    AppState.addEventListener('change', (st) => {
      if (st === 'active') void syncService();
    });
  }
  if (watchers.has(id)) return;
  const w: Watch = { unsub: () => {}, lastEventAt: 0, name: conn.printerConfig.name, progress: 0, active: false };
  watchers.set(id, w);
  w.unsub = conn.subscribe(() => onSnapshot(id, conn));
  onSnapshot(id, conn);
}

export function detachNotifier(id: string) {
  const w = watchers.get(id);
  if (!w) return;
  w.unsub();
  watchers.delete(id);
  void syncService();
}
