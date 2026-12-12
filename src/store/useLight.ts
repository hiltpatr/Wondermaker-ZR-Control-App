import * as Haptics from 'expo-haptics';
import { useSyncExternalStore } from 'react';
import { lightIsOn } from '../api/discovery';
import { usePrinter, useRun } from './PrinterContext';

// Remembers the last command per printer for lights whose state Klipper can't report (macro-based),
// so the Dashboard and Control screens always agree.
const lastCommand = new Map<string, boolean>();
const subs = new Set<() => void>();
const notify = () => subs.forEach((s) => s());
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};

export function useLight() {
  const { conn, snap, config } = usePrinter();
  const { run, busy } = useRun();
  const light = config.light;
  const known = lightIsOn(light, snap.status);
  const remembered = useSyncExternalStore(subscribe, () => lastCommand.get(config.id));
  const on = known ?? remembered ?? false;

  const set = async (value: boolean) => {
    if (!light || !conn) return;
    Haptics.selectionAsync().catch(() => {});
    lastCommand.set(config.id, value);
    notify();
    const ok = await run('Light', () => conn.gcode(value ? light.onGcode : light.offGcode));
    if (!ok) {
      lastCommand.set(config.id, !value);
      notify();
    }
  };

  return {
    light,
    on,
    stateKnown: known !== undefined,
    busy: busy === 'Light',
    ready: snap.klippyState === 'ready',
    set,
    toggle: () => set(!on),
  };
}
