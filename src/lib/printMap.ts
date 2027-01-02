import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolMap } from '../api/gcodeRemap';
import type { MoonrakerClient } from '../api/moonraker';
import { nativeToolMapScript } from '../api/nativeToolMap';

/**
 * The toolhead mapping the app applied when it started a print. The printer resets its own table when a
 * print pauses and restores it from backup values on resume; if that restore doesn't bring our mapping
 * back, the app writes it again right after the resume macro has finished.
 */
export interface PrintMapEntry {
  file: string;
  map: ToolMap;
  keys: number[];
}

const mem = new Map<string, PrintMapEntry>();
const key = (id: string) => `printmap.${id}`;

export async function rememberPrintMap(id: string, entry: PrintMapEntry) {
  mem.set(id, entry);
  try {
    await AsyncStorage.setItem(key(id), JSON.stringify(entry));
  } catch {
    /* memory copy still works until the app restarts */
  }
}

export async function recallPrintMap(id: string): Promise<PrintMapEntry | null> {
  const m = mem.get(id);
  if (m) return m;
  try {
    const raw = await AsyncStorage.getItem(key(id));
    if (raw) {
      const e = JSON.parse(raw) as PrintMapEntry;
      if (e && typeof e.file === 'string' && e.map && Array.isArray(e.keys)) {
        mem.set(id, e);
        return e;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function clearPrintMap(id: string) {
  if (!mem.has(id)) {
    const had = await recallPrintMap(id);
    if (!had) return;
  }
  mem.delete(id);
  try {
    await AsyncStorage.removeItem(key(id));
  } catch {
    /* ignore */
  }
}

/**
 * Resume a paused print. The printer's own RESUME macro restores its table and reheats the tool using that
 * table, so it is left to run untouched (writing our mapping first made it heat the wrong tool). Once it has
 * finished, our mapping is written again so later tool changes use it.
 */
export async function resumePrint(client: MoonrakerClient, id: string, filename: string): Promise<{ reapplied: boolean }> {
  const e = await recallPrintMap(id);
  await client.printResume();
  if (e && e.file === filename && e.keys.length) {
    await client.gcode(nativeToolMapScript(e.map, e.keys), 30000);
    return { reapplied: true };
  }
  return { reapplied: false };
}
