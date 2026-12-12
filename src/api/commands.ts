import type { LightConfig, PrinterStatus } from './types';

/** Pure G-code builders so they can be unit-tested without a printer. */

const safeName = (s: string) => s.replace(/[^\w .\-]/g, '');

export function setHeater(heater: string, target: number): string {
  const t = Math.max(0, Math.min(400, Math.round(target)));
  // Klipper heater names with spaces (heater_generic chamber) are passed by their short name.
  const name = heater.replace(/^heater_generic\s+/, '');
  return `SET_HEATER_TEMPERATURE HEATER=${safeName(name)} TARGET=${t}`;
}

export function selectTool(index: number): string {
  return `T${Math.max(0, Math.floor(index))}`;
}

export type Axis = 'X' | 'Y' | 'Z';

export function jog(axis: Axis, distance: number, feedMmMin: number, status: PrinterStatus): string {
  const absolute = status['gcode_move']?.absolute_coordinates !== false;
  return ['G91', `G1 ${axis}${distance} F${Math.round(feedMmMin)}`, absolute ? 'G90' : 'G91'].join('\n');
}

export function home(axes?: Axis[]): string {
  return axes && axes.length ? `G28 ${axes.join(' ')}` : 'G28';
}

export function partFan(percent: number): string {
  const v = Math.max(0, Math.min(100, percent));
  return v === 0 ? 'M107' : `M106 S${Math.round((v / 100) * 255)}`;
}

export const speedFactor = (pct: number) => `M220 S${Math.round(Math.max(10, Math.min(300, pct)))}`;
export const flowFactor = (pct: number) => `M221 S${Math.round(Math.max(10, Math.min(300, pct)))}`;

export function lightGcode(light: LightConfig, on: boolean): string {
  return on ? light.onGcode : light.offGcode;
}
