import type { ConnectionSnapshot, PrintState } from './types';

export interface PrintInfo {
  state: PrintState;
  filename: string;
  progress: number; // 0..1
  elapsed: number; // seconds of actual printing
  remaining?: number; // seconds, estimated from progress
  layer?: number;
  totalLayers?: number;
  message?: string;
}

export function printInfo(snap: ConnectionSnapshot): PrintInfo {
  const ps = snap.status['print_stats'] ?? {};
  const progress = snap.status['virtual_sdcard']?.progress ?? 0;
  const elapsed: number = ps.print_duration ?? 0;
  const remaining = progress > 0.02 && ps.state === 'printing' ? (elapsed / progress) * (1 - progress) : undefined;
  return {
    state: (ps.state ?? 'standby') as PrintState,
    filename: ps.filename ?? '',
    progress,
    elapsed,
    remaining,
    layer: ps.info?.current_layer ?? undefined,
    totalLayers: ps.info?.total_layer ?? undefined,
    message: ps.message || undefined,
  };
}

export const canStartPrint = (s: PrintState) => s === 'standby' || s === 'complete' || s === 'cancelled' || s === 'error';

export interface HeaterReading {
  name: string;
  temp: number;
  target: number;
}

export function heater(snap: ConnectionSnapshot, name: string): HeaterReading | undefined {
  const h = snap.status[name];
  if (!h || typeof h.temperature !== 'number') return undefined;
  return { name, temp: h.temperature, target: h.target ?? 0 };
}

/** Chamber temperature from a heater or sensor named *chamber*, if the printer has one. */
export function chamber(snap: ConnectionSnapshot): (HeaterReading & { controllable: boolean }) | undefined {
  const names = Object.keys(snap.status);
  const hg = names.find((n) => /^heater_generic\s+.*chamber/i.test(n));
  if (hg) {
    const h = heater(snap, hg);
    if (h) return { ...h, name: hg.replace(/^heater_generic\s+/, ''), controllable: true };
  }
  const ts = names.find((n) => /^temperature_(sensor|fan)\s+.*chamber/i.test(n));
  if (ts) {
    const h = heater(snap, ts);
    if (h) return { ...h, target: h.target ?? 0, controllable: ts.startsWith('temperature_fan') };
  }
  return undefined;
}
