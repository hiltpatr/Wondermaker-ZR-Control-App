import type { SlotConfig } from '../api/types';

/**
 * The ZR Ultra S touchscreen keeps its per-toolhead filament info in
 * `tmt1.ini` (config folder), as index numbers into its own lists. These tables
 * were read from the screen's firmware and its colour swatch images on a
 * system image 1.1.21 printer. Indexes 16-20 are special finishes whose names
 * have not been confirmed, so they are labelled generically.
 */
export const ZRU_MATERIALS = [
  'PLA', 'PLA Silk', 'ABS', 'PETG', 'PLA Matte', 'PLA Metal', 'ABS Matte', 'PETG Matte',
  'PVA', 'TPE', 'Marble', 'HIPS', 'TPU', 'PET', 'Wood', 'ASA',
] as const;

export interface ZruColor {
  index: number;
  name: string;
  hex: string;
  /** Multi-colour or special finish, shown as its dominant swatch colour. */
  special?: boolean;
}

export const ZRU_COLORS: ZruColor[] = [
  { index: 0, name: 'White', hex: '#ffffff' },
  { index: 1, name: 'Beige', hex: '#e7ceb5' },
  { index: 2, name: 'Brown', hex: '#714623' },
  { index: 3, name: 'Grey', hex: '#97999b' },
  { index: 4, name: 'Black', hex: '#0c0809' },
  { index: 5, name: 'Teal', hex: '#49c5b1' },
  { index: 6, name: 'Light blue', hex: '#009cde' },
  { index: 7, name: 'Navy', hex: '#03257e' },
  { index: 8, name: 'Green', hex: '#00b140' },
  { index: 9, name: 'Dark green', hex: '#265b31' },
  { index: 10, name: 'Yellow', hex: '#fce300' },
  { index: 11, name: 'Orange', hex: '#fe5000' },
  { index: 12, name: 'Pink', hex: '#f5b6cd' },
  { index: 13, name: 'Magenta', hex: '#e10098' },
  { index: 14, name: 'Red', hex: '#cd001a' },
  { index: 15, name: 'Purple', hex: '#5f249f', },
  { index: 16, name: 'Special 16', hex: '#eee6a0', special: true },
  { index: 17, name: 'Special 17', hex: '#5e321d', special: true },
  { index: 18, name: 'Special 18', hex: '#a2a3a3', special: true },
  { index: 19, name: 'Special 19', hex: '#e99d2e', special: true },
  { index: 20, name: 'Special 20', hex: '#dddddd', special: true },
];

/** Solid colours, offered as the palette in the filament editor on these printers. */
export const ZRU_SOLID_PALETTE = ZRU_COLORS.filter((c) => !c.special).map((c) => c.hex);

export interface ScreenSlot {
  index: number;
  color?: number;
  material?: number;
  loadTemp?: number;
  loadLen?: number;
  loadSpeed?: number;
}

/** Parse the [slot] section of tmt1.ini. Unknown keys are ignored. */
export function parseScreenSlots(ini: string): ScreenSlot[] {
  let inSlot = false;
  const by: Record<number, ScreenSlot> = {};
  for (const raw of ini.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const sec = line.match(/^\[(.+)\]$/);
    if (sec) {
      inSlot = sec[1].trim().toLowerCase() === 'slot';
      continue;
    }
    if (!inSlot) continue;
    const kv = line.match(/^([a-z_]+?)(\d+)\s*=\s*(-?\d+)\s*$/i);
    if (!kv) continue;
    const [, key, idx, val] = kv;
    const i = parseInt(idx, 10);
    const n = parseInt(val, 10);
    const slot = (by[i] ??= { index: i });
    switch (key.toLowerCase()) {
      case 'color': slot.color = n; break;
      case 'material': slot.material = n; break;
      case 'load_temp': slot.loadTemp = n; break;
      case 'load_len': slot.loadLen = n; break;
      case 'load_spd': slot.loadSpeed = n; break;
    }
  }
  return Object.values(by).sort((a, b) => a.index - b.index);
}

/** Apply the screen's colours and materials to the app's slot info. Loaded state and names are kept. */
export function applyScreenSlots(current: SlotConfig[], screen: ScreenSlot[]): { slots: SlotConfig[]; changed: number } {
  let changed = 0;
  const slots = current.map((s) => {
    const sc = screen.find((x) => x.index === s.index);
    if (!sc) return s;
    const next = { ...s };
    const color = sc.color !== undefined ? ZRU_COLORS.find((c) => c.index === sc.color) : undefined;
    if (color && color.hex.toLowerCase() !== s.color.toLowerCase()) next.color = color.hex;
    const mat = sc.material !== undefined ? ZRU_MATERIALS[sc.material] : undefined;
    if (mat && mat !== s.material) next.material = mat;
    if (next.color !== s.color || next.material !== s.material) changed++;
    return next;
  });
  return { slots, changed };
}

/** Read the touchscreen's settings through Moonraker and apply its colours and materials. Read only. */
export async function importScreenSlots(
  client: { readFile(root: string, path: string): Promise<string> },
  current: SlotConfig[],
): Promise<{ slots: SlotConfig[]; changed: number; summary: string }> {
  const text = await client.readFile('config', 'tmt1.ini');
  const screen = parseScreenSlots(text);
  if (!screen.length) throw new Error('The printer screen settings file has no filament section.');
  const { slots, changed } = applyScreenSlots(current, screen);
  const summary = screen
    .filter((sc) => slots.some((s) => s.index === sc.index))
    .map((sc) => {
      const col = ZRU_COLORS.find((c) => c.index === sc.color)?.name ?? `colour ${sc.color}`;
      const mat = sc.material !== undefined ? ZRU_MATERIALS[sc.material] ?? `material ${sc.material}` : '?';
      return `T${sc.index} ${col} ${mat}`;
    })
    .join(', ');
  return { slots, changed, summary };
}
