import type { ToolMap } from './gcodeRemap';
import type { PrinterStatus } from './types';

/**
 * Some printers (the WonderMaker ZR Ultra S firmware, for one) keep their own
 * slicer-tool -> physical-toolhead table in Klipper saved variables:
 * `box_modify_tN` says which toolhead slicer tool N uses, and `box_modify_tN_backup`
 * is the copy the printer restores after a pause. The touchscreen's filament recap
 * writes both. Using the same table means no G-code has to be rewritten.
 */

/** Slicer tool numbers for which the printer has a mapping variable, e.g. [0, 1, 2, 3]. */
export function nativeMapKeys(status: PrinterStatus): number[] {
  const vars = status['save_variables']?.variables;
  if (!vars || typeof vars !== 'object') return [];
  const keys: number[] = [];
  for (const name of Object.keys(vars)) {
    const m = name.match(/^box_modify_t(\d+)$/);
    if (m) keys.push(parseInt(m[1], 10));
  }
  return keys.sort((a, b) => a - b);
}

/** The printer's current table, slicer tool -> toolhead. */
export function currentNativeMap(status: PrinterStatus): ToolMap {
  const vars = status['save_variables']?.variables ?? {};
  const out: ToolMap = {};
  for (const k of nativeMapKeys(status)) {
    const v = Number(vars[`box_modify_t${k}`]);
    out[k] = Number.isFinite(v) ? v : k;
  }
  return out;
}

/**
 * G-code that writes the table (both the live value and its backup). Slicer tools
 * that aren't in `map` keep their own number, so stale entries from an earlier
 * print are cleared.
 */
export function nativeToolMapScript(map: ToolMap, keys: number[]): string {
  const lines: string[] = [];
  for (const k of keys) {
    const target = map[k] ?? k;
    if (!Number.isInteger(target) || target < 0 || target > 99) throw new Error(`Invalid toolhead ${target}`);
    lines.push(`SAVE_VARIABLE VARIABLE=box_modify_t${k} VALUE=${target}`);
    lines.push(`SAVE_VARIABLE VARIABLE=box_modify_t${k}_backup VALUE=${target}`);
  }
  return lines.join('\n');
}

/**
 * G-code that writes only the `_backup` copy. The ZR Ultra S PAUSE macro sets the live table to the identity
 * mapping and RESUME heats the tools with that identity table, then copies the backup values into the live table.
 * So while a print is paused only the backup may be changed; writing the live table then makes RESUME heat the wrong heaters.
 */
export function nativeBackupScript(map: ToolMap, keys: number[]): string {
  const lines: string[] = [];
  for (const k of keys) {
    const target = map[k] ?? k;
    if (!Number.isInteger(target) || target < 0 || target > 99) throw new Error(`Invalid toolhead ${target}`);
    lines.push(`SAVE_VARIABLE VARIABLE=box_modify_t${k}_backup VALUE=${target}`);
  }
  return lines.join('\n');
}
