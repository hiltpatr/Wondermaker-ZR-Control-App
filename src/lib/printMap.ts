import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolMap } from '../api/gcodeRemap';
import type { MoonrakerClient } from '../api/moonraker';
import { nativeBackupScript } from '../api/nativeToolMap';

/**
 * The toolhead mapping the app applied when it started a print. The printer resets its own table when a
 * print pauses and restores it from backup values on resume; the app makes sure those backup values hold our mapping.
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
 * Resume a paused print. On the ZR Ultra S, PAUSE sets the live table to identity and RESUME heats the tools with
 * that identity table, then copies the `_backup` values into the live table. So before resuming only the backup is
 * written (with the mapping we set at start); the printer's own RESUME then restores it at the right moment.
 */
export async function resumePrint(client: MoonrakerClient, id: string, filename: string): Promise<{ reapplied: boolean }> {
  const e = await recallPrintMap(id);
  let reapplied = false;
  if (e && e.file === filename && e.keys.length) {
    await client.gcode(nativeBackupScript(e.map, e.keys), 30000);
    reapplied = true;
  }
  await client.printResume();
  return { reapplied };
}
