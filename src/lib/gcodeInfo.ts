import type { ToolMap } from '../api/gcodeRemap';
import type { GcodeMetadata, SlotConfig } from '../api/types';

/** What a sliced file says about its filaments, read from the slicer's settings comments near the end of the file. */
export interface TailInfo {
  colors: (string | undefined)[];
  types: string[];
  /** Filament used per slicer tool (units vary by slicer); empty when the file doesn't say. */
  usage: number[];
}

const HEX = /^#[0-9a-f]{6}$/i;

function list(line: string, sep: RegExp): string[] {
  return line
    .split(sep)
    .map((x) => x.trim().replace(/^"+|"+$/g, ''))
    .filter((x, i, a) => !(x === '' && i === a.length - 1));
}

/** Parse the tail of a G-code file (Orca, Bambu, Prusa and SuperSlicer style comments). */
export function parseGcodeTail(text: string): TailInfo {
  const colors: (string | undefined)[] = [];
  const colorLine = text.match(/^;\s*filament_colou?r\s*=\s*(.*)$/im);
  if (colorLine) for (const c of list(colorLine[1], /[;,]/)) colors.push(HEX.test(c) ? c.toLowerCase() : undefined);
  const typeLine = text.match(/^;\s*filament_type\s*=\s*(.*)$/im);
  const types = typeLine ? list(typeLine[1], /[;,]/) : [];
  const usageLine = text.match(/^;\s*filament used \[(?:g|mm|cm3)\]\s*=\s*(.*)$/im);
  const usage = usageLine ? list(usageLine[1], /,/).map((n) => parseFloat(n)).map((n) => (Number.isFinite(n) ? n : 0)) : [];
  return { colors, types, usage };
}

export interface FileTool {
  /** Slicer tool number (0-based). */
  index: number;
  color?: string;
  type?: string;
}

/** Moonraker/slicer metadata is loosely typed: accept arrays, "a;b" strings, numbers or nothing. */
function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => (x == null ? '' : String(x).trim()));
  if (typeof v === 'string') return v.split(/[;,]/).map((x) => x.trim().replace(/^"+|"+$/g, ''));
  return [];
}
function asTools(v: unknown): number[] {
  return asList(v)
    .map((x) => parseInt(x, 10))
    .filter((n) => Number.isInteger(n) && n >= 0 && n < 64);
}
const asColor = (c: string) => (HEX.test(c) ? c.toLowerCase() : undefined);

/** The colours/tools a print actually uses. Falls back to Moonraker's metadata, then to a single tool. Never throws. */
export function fileTools(meta: GcodeMetadata | null | undefined, tail: TailInfo | null | undefined): FileTool[] {
  try {
    const m: any = meta ?? {};
    const metaColors = asList(m.filament_colors).length ? asList(m.filament_colors) : asList(m.extruder_colors);
    const colors = tail?.colors?.length ? tail.colors : metaColors.map(asColor);
    const types = tail?.types?.length ? tail.types : asList(m.filament_type).filter(Boolean);
    let used: number[] = [];
    if (tail?.usage?.length && tail.usage.some((u) => u > 0)) {
      used = tail.usage.map((u, i) => (u > 0 ? i : -1)).filter((i) => i >= 0);
    } else if (asTools(m.referenced_tools).length) {
      used = [...new Set(asTools(m.referenced_tools))].sort((a, b) => a - b);
    } else if (colors.length > 1) {
      used = colors.map((_, i) => i);
    } else {
      used = [0];
    }
    return used.map((index) => ({ index, color: colors[index], type: types[index] || (types.length === 1 ? types[0] : undefined) }));
  } catch {
    return [{ index: 0 }];
  }
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function colorDistance(a: string, b: string): number {
  if (!HEX.test(a) || !HEX.test(b)) return 200;
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

/** "PLA Silk" and "PLA" are the same family; "PETG" is not "PLA". */
export function sameFamily(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return true; // unknown: don't penalise
  const fam = (m: string) => m.trim().toUpperCase().split(/[\s\-_]/)[0];
  return fam(a) === fam(b);
}

/**
 * Suggest which toolhead prints each file colour: closest colour among loaded filament of the same material
 * family, each toolhead used once. Tools that can't be matched take the lowest free toolhead.
 */
export function autoMatch(tools: FileTool[], slots: SlotConfig[], toolheads: number[]): ToolMap {
  const pairs: { u: number; t: number; cost: number }[] = [];
  for (const u of tools) {
    for (const t of toolheads) {
      const slot = slots.find((s) => s.index === t);
      if (slot && slot.loaded === false) continue;
      let cost = u.color && slot ? colorDistance(u.color, slot.color) : 150 + Math.abs(u.index - t);
      if (slot && !sameFamily(u.type, slot.material)) cost += 1000;
      pairs.push({ u: u.index, t, cost });
    }
  }
  pairs.sort((a, b) => a.cost - b.cost);
  const map: ToolMap = {};
  const taken = new Set<number>();
  for (const p of pairs) {
    if (p.u in map || taken.has(p.t)) continue;
    map[p.u] = p.t;
    taken.add(p.t);
  }
  const free = toolheads.filter((t) => !taken.has(t));
  for (const u of tools) if (!(u.index in map)) map[u.index] = free.shift() ?? toolheads[0] ?? u.index;
  return map;
}
