import type { LightConfig, PrinterStatus, ToolInfo } from './types';

const num = (s: string) => parseInt(s.replace(/\D/g, '') || '0', 10);

/** Find the toolheads. Prefers klipper-toolchanger's objects, falls back to extruder, extruder1, ... */
export function deriveTools(objectList: string[], status: PrinterStatus): ToolInfo[] {
  const tc = status['toolchanger'];
  const toolObjects = objectList.filter((o) => /^tool\s+/i.test(o));
  const extruders = objectList
    .filter((o) => /^extruder\d*$/.test(o))
    .sort((a, b) => num(a) - num(b));

  const numbers: number[] | undefined = Array.isArray(tc?.tool_numbers) ? tc.tool_numbers : undefined;
  if (numbers && numbers.length) {
    return numbers
      .slice()
      .sort((a, b) => a - b)
      .map((n) => {
        const obj = toolObjects.find((o) => num(o) === n);
        const ex = obj ? status[obj]?.extruder : undefined;
        return { index: n, extruder: typeof ex === 'string' ? ex : n === 0 ? 'extruder' : `extruder${n}` };
      });
  }
  return extruders.map((name) => ({ index: num(name), extruder: name }));
}

export function deriveActiveTool(tools: ToolInfo[], status: PrinterStatus): number {
  const n = status['toolchanger']?.tool_number;
  if (typeof n === 'number' && n >= 0) return n;
  const active = status['toolhead']?.extruder;
  const t = tools.find((x) => x.extruder === active);
  return t ? t.index : -1;
}

export interface LightCandidate extends LightConfig {
  key: string;
}

const LIGHTISH = /light|lamp|led|chamber|case|cabinet/i;

/** Everything that looks like it could drive the chamber light, most likely first. */
export function discoverLights(objectList: string[]): LightCandidate[] {
  const out: LightCandidate[] = [];
  for (const obj of objectList) {
    const m = obj.match(/^(output_pin|led|neopixel|dotstar)\s+(.+)$/);
    if (m) {
      const [, kind, name] = m;
      if (name.startsWith('_')) continue;
      if (kind === 'output_pin') {
        out.push({
          key: obj,
          label: name,
          stateObject: obj,
          onGcode: `SET_PIN PIN=${name} VALUE=1`,
          offGcode: `SET_PIN PIN=${name} VALUE=0`,
        });
      } else {
        out.push({
          key: obj,
          label: name,
          stateObject: obj,
          onGcode: `SET_LED LED=${name} RED=1 GREEN=1 BLUE=1 WHITE=1 TRANSMIT=1`,
          offGcode: `SET_LED LED=${name} RED=0 GREEN=0 BLUE=0 WHITE=0 TRANSMIT=1`,
        });
      }
    }
  }
  // Macro pairs such as LIGHT_ON / LIGHT_OFF
  const macros = objectList.filter((o) => o.startsWith('gcode_macro ')).map((o) => o.slice(12));
  for (const on of macros.filter((m) => /(light|lamp|led).*(on)$|^(on).*(light|lamp|led)/i.test(m))) {
    const off = macros.find((m) => m.toUpperCase() === on.toUpperCase().replace(/ON$/, 'OFF'));
    if (off) {
      out.push({ key: `macro ${on}`, label: `${on} / ${off}`, onGcode: on, offGcode: off });
    }
  }
  const score = (c: LightCandidate) =>
    (/light|lamp/i.test(c.label) ? 3 : 0) + (/chamber|case|cabinet/i.test(c.label) ? 2 : 0) + (LIGHTISH.test(c.label) ? 1 : 0);
  return out.sort((a, b) => score(b) - score(a));
}

/** Pick a sensible default only when the match is convincing. */
export function guessLight(objectList: string[]): LightConfig | undefined {
  const [best] = discoverLights(objectList);
  if (!best) return undefined;
  if (!/light|lamp/i.test(best.label)) return undefined;
  const { key: _key, ...cfg } = best;
  return cfg;
}

/** Is the light currently on, according to Klipper? undefined if unknowable. */
export function lightIsOn(light: LightConfig | undefined, status: PrinterStatus): boolean | undefined {
  const so = light?.stateObject;
  if (!so) return undefined;
  const s = status[so];
  if (!s) return undefined;
  if (so.startsWith('output_pin')) return typeof s.value === 'number' ? s.value > 0 : undefined;
  if (Array.isArray(s.color_data)) {
    return s.color_data.some((px: number[]) => Array.isArray(px) && px.some((c) => c > 0));
  }
  return undefined;
}

export function listMacros(objectList: string[]): string[] {
  return objectList
    .filter((o) => o.startsWith('gcode_macro '))
    .map((o) => o.slice('gcode_macro '.length))
    .filter((n) => !n.startsWith('_'))
    .sort((a, b) => a.localeCompare(b));
}

/** Names of Klipper objects we want live updates for. */
export function buildSubscription(objectList: string[], extra: string[] = []): Record<string, null> {
  const want: Record<string, null> = {};
  const exact = new Set([
    'heater_bed', 'fan', 'print_stats', 'display_status', 'virtual_sdcard', 'toolhead', 'gcode_move',
    'idle_timeout', 'webhooks', 'pause_resume', 'toolchanger', 'save_variables',
  ]);
  const prefixes = [
    'heater_generic ', 'temperature_sensor ', 'temperature_fan ', 'fan_generic ', 'heater_fan ',
    'controller_fan ', 'filament_switch_sensor ', 'filament_motion_sensor ', 'tool ', 'output_pin ',
    'led ', 'neopixel ', 'dotstar ',
  ];
  for (const o of objectList) {
    if (exact.has(o) || /^extruder\d*$/.test(o) || prefixes.some((p) => o.startsWith(p))) want[o] = null;
  }
  for (const e of extra) if (objectList.includes(e)) want[e] = null;
  return want;
}
