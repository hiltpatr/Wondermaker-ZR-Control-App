import type { KlippyState, PrintState } from './types';

/** What the notifier remembers about a printer between status updates. */
export interface WatchState {
  print: PrintState;
  klippy: KlippyState;
}

export type PrintEventKind = 'complete' | 'paused' | 'error' | 'cancelled';

export interface PrintEvent {
  kind: PrintEventKind;
  title: string;
  body: string;
}

export interface EventContext {
  name: string;
  filename?: string;
  /** print_stats.message: Klipper's reason for a pause or error. */
  message?: string;
  klippyMessage?: string;
}

const isActive = (s: PrintState | undefined) => s === 'printing' || s === 'paused';

/**
 * Decide whether the change from `prev` to `next` deserves a notification. Only changes that happen while a
 * print is running count, and the first status after connecting never notifies.
 */
export function detectEvent(prev: WatchState | undefined, next: WatchState, ctx: EventContext): PrintEvent | null {
  if (!prev) return null;
  const file = ctx.filename ? ctx.filename.split('/').pop() : undefined;
  const reason = ctx.message?.trim();

  if (prev.print !== next.print) {
    if (next.print === 'complete' && isActive(prev.print)) {
      return { kind: 'complete', title: `${ctx.name}: print complete`, body: file ?? 'The print finished.' };
    }
    if (next.print === 'paused' && prev.print === 'printing') {
      return { kind: 'paused', title: `${ctx.name}: print paused`, body: reason || (file ? `${file} was paused.` : 'The print was paused.') };
    }
    if (next.print === 'error' && isActive(prev.print)) {
      return { kind: 'error', title: `${ctx.name}: print failed`, body: reason || ctx.klippyMessage || 'Klipper reported an error.' };
    }
    if (next.print === 'cancelled' && isActive(prev.print)) {
      return { kind: 'cancelled', title: `${ctx.name}: print cancelled`, body: reason || file || 'The print was cancelled.' };
    }
  }
  // Klipper shut down mid-print without the print state catching up.
  if (isActive(prev.print) && isActive(next.print) && prev.klippy === 'ready' && (next.klippy === 'shutdown' || next.klippy === 'error')) {
    return { kind: 'error', title: `${ctx.name}: printer stopped`, body: ctx.klippyMessage || 'Klipper shut down during the print.' };
  }
  return null;
}
