import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useReducer } from 'react';
import type { PrinterConnection } from '../api/connection';
import type { SlotConfig } from '../api/types';

const NS = 'zr_control';
const DEFAULT_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00'];

export function defaultSlots(count: number): SlotConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    name: '',
    material: 'PLA',
    color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
    loaded: true,
  }));
}

function normalise(saved: SlotConfig[] | null, count: number): SlotConfig[] {
  const base = defaultSlots(count);
  if (!saved) return base;
  return base.map((b) => ({ ...b, ...(saved.find((s) => s.index === b.index) ?? {}) }));
}

// One shared copy per printer, so the Dashboard, Settings and the filament editor always agree.
const cache = new Map<string, SlotConfig[]>();
const listeners = new Map<string, Set<() => void>>();
/** Printers with a save in flight: a concurrent refresh must not overwrite the newer value with a stale read. */
const saving = new Set<string>();

function subscribe(id: string, fn: () => void) {
  let set = listeners.get(id);
  if (!set) listeners.set(id, (set = new Set()));
  set.add(fn);
  return () => {
    set!.delete(fn);
  };
}

function publish(id: string, slots: SlotConfig[]) {
  cache.set(id, slots);
  listeners.get(id)?.forEach((fn) => fn());
}

/**
 * What is loaded in each toolhead. Stored on the printer itself (Moonraker's database) so every phone
 * sees the same labels, with a local copy as fallback when the printer is unreachable.
 * All screens share one copy per printer; `refresh` re-reads it from the printer.
 */
export function useSlots(conn: PrinterConnection | undefined, id: string, toolCount: number) {
  const count = Math.max(toolCount, 1);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribe(id, rerender), [id]);

  const refresh = useCallback(async () => {
    let saved: SlotConfig[] | null = null;
    try {
      saved = (await conn?.client?.dbGet<SlotConfig[]>(NS, 'slots')) ?? null;
    } catch {
      /* fall back to local */
    }
    if (!saved) {
      const local = await AsyncStorage.getItem(`slots.${id}`);
      saved = local ? JSON.parse(local) : null;
    }
    if (saving.has(id)) return;
    publish(id, saved ?? []);
  }, [conn, id]);

  useEffect(() => {
    void refresh();
  }, [refresh, conn?.client]);

  const save = useCallback(
    async (next: SlotConfig[]) => {
      publish(id, next);
      saving.add(id);
      try {
        await AsyncStorage.setItem(`slots.${id}`, JSON.stringify(next));
        try {
          await conn?.client?.dbSet(NS, 'slots', next);
        } catch {
          /* local copy is enough */
        }
      } finally {
        saving.delete(id);
      }
    },
    [conn, id],
  );

  const cached = cache.get(id);
  const slots = normalise(cached && cached.length ? cached : null, count);
  return { slots, save, refresh };
}

export function slotLabel(s: SlotConfig | undefined, fallbackIndex: number): string {
  if (!s) return `T${fallbackIndex}`;
  const bits = [s.name, s.material].filter(Boolean).join(' · ');
  return bits || `T${fallbackIndex}`;
}
