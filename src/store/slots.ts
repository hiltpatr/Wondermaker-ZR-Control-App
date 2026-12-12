import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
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

/**
 * What is loaded in each toolhead. Stored on the printer itself (Moonraker's database) so every phone
 * sees the same labels, with a local copy as fallback when the printer is unreachable.
 */
export function useSlots(conn: PrinterConnection | undefined, id: string, toolCount: number) {
  const count = Math.max(toolCount, 1);
  const [slots, setSlots] = useState<SlotConfig[]>(() => defaultSlots(count));

  useEffect(() => {
    let alive = true;
    (async () => {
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
      if (alive) setSlots(normalise(saved, count));
    })();
    return () => {
      alive = false;
    };
  }, [conn, conn?.client, id, count]);

  const save = useCallback(
    async (next: SlotConfig[]) => {
      setSlots(next);
      await AsyncStorage.setItem(`slots.${id}`, JSON.stringify(next));
      try {
        await conn?.client?.dbSet(NS, 'slots', next);
      } catch {
        /* local copy is enough */
      }
    },
    [conn, id],
  );

  return { slots, save };
}

export function slotLabel(s: SlotConfig | undefined, fallbackIndex: number): string {
  if (!s) return `T${fallbackIndex}`;
  const bits = [s.name, s.material].filter(Boolean).join(' · ');
  return bits || `T${fallbackIndex}`;
}
