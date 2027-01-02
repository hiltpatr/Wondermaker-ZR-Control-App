import notifee, { AndroidImportance, EventType } from 'react-native-notify-kit';
import type { PrintEvent } from '../api/printEvents';

/**
 * Thin, failure-proof wrapper around the notification library. Every call swallows errors (for example a build
 * without the native module) so notifications can never crash the app.
 */
const EVENT_CHANNEL = 'print-events';
const WATCH_CHANNEL = 'print-watch';
const WATCH_ID = 'print-watch';
const SMALL_ICON = 'ic_stat_zr';

let releaseService: (() => void) | null = null;
let channelsReady: Promise<void> | null = null;

try {
  // The runner's promise stays pending for as long as the foreground service should live.
  notifee.registerForegroundService(
    () =>
      new Promise<void>((resolve) => {
        releaseService = resolve;
      }),
  );
  notifee.onBackgroundEvent(async () => {});
} catch {
  /* native module unavailable */
}

function ensureChannels() {
  channelsReady ??= notifee
    .createChannels([
      { id: EVENT_CHANNEL, name: 'Print alerts', importance: AndroidImportance.HIGH },
      { id: WATCH_CHANNEL, name: 'Watching prints', description: 'Shown while the app keeps watching a running print.', importance: AndroidImportance.LOW },
    ])
    .catch(() => {
      channelsReady = null;
    });
  return channelsReady;
}

/** Ask for the notification permission (Android 13+). Returns whether notifications are allowed. */
export async function requestNotifyPermission(): Promise<boolean> {
  try {
    const s = await notifee.requestPermission();
    await ensureChannels();
    return s.authorizationStatus >= 1;
  } catch {
    return false;
  }
}

export async function notifyAllowed(): Promise<boolean> {
  try {
    return (await notifee.getNotificationSettings()).authorizationStatus >= 1;
  } catch {
    return false;
  }
}

export async function showPrintEvent(ev: PrintEvent, printerId: string): Promise<boolean> {
  try {
    await ensureChannels();
    await notifee.displayNotification({
      title: ev.title,
      body: ev.body,
      data: { printerId },
      android: { channelId: EVENT_CHANNEL, smallIcon: SMALL_ICON, pressAction: { id: 'default' }, importance: AndroidImportance.HIGH },
    });
    return true;
  } catch {
    return false;
  }
}

export const showTestNotification = () =>
  showPrintEvent({ kind: 'complete', title: 'ZR Control test', body: 'Print alerts are working.' }, '');

/** Start or update the ongoing "watching" notification that keeps the app alive in the background (Android). */
export async function showWatching(text: string): Promise<boolean> {
  try {
    await ensureChannels();
    await notifee.displayNotification({
      id: WATCH_ID,
      title: 'ZR Control is watching your print',
      body: text,
      android: {
        channelId: WATCH_CHANNEL,
        smallIcon: SMALL_ICON,
        asForegroundService: true,
        ongoing: true,
        onlyAlertOnce: true,
        pressAction: { id: 'default' },
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopWatching() {
  try {
    await notifee.stopForegroundService();
  } catch {
    /* not running */
  }
  releaseService?.();
  releaseService = null;
}

/** Call `fn(printerId)` when the user taps a print alert (app open, or the app launched by the tap). */
export function onNotificationTap(fn: (printerId: string) => void): () => void {
  const open = (n?: { data?: Record<string, unknown> }) => {
    const id = n?.data?.printerId;
    if (typeof id === 'string' && id) fn(id);
  };
  try {
    void notifee.getInitialNotification().then((i) => open(i?.notification)).catch(() => {});
    return notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS) open(detail.notification);
    });
  } catch {
    return () => {};
  }
}
