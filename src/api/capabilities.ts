import { discoverLights } from './discovery';
import { nativeMapKeys } from './nativeToolMap';
import type { PrinterConfig, PrinterStatus, ToolInfo, Webcam } from './types';

/**
 * What a particular printer can actually do, worked out from the Klipper
 * objects it reports. Live detection wins over the library, so a modded
 * printer (added light, removed chamber) is shown correctly.
 */
export interface Capabilities {
  /** More than one toolhead: show tool selection and the print remap step. */
  multiTool: boolean;
  toolCount: number;
  /** klipper-toolchanger (physical tool swaps) vs. several independent extruders. */
  toolchanger: boolean;
  chamberHeater: boolean;
  chamberSensor: boolean;
  /** A light is configured, or one was found. */
  light: boolean;
  camera: boolean;
  /** A heated bed is present. */
  heatedBed: boolean;
  /** Any part-cooling fan. */
  partFan: boolean;
  filamentSensor: boolean;
  /** Macros exist that the Control screen can list. */
  macros: boolean;
  /** The printer keeps its own slicer-tool -> toolhead table (box_modify_tN saved variables). */
  nativeToolMap: boolean;
  /** Input shaper / resonance testing is configured. */
  inputShaper: boolean;
  /** Bed mesh / probing is configured. */
  bedMesh: boolean;
}

export interface CapabilityInput {
  objectList: string[];
  status: PrinterStatus;
  tools: ToolInfo[];
  webcams: Webcam[];
  config?: Pick<PrinterConfig, 'light'>;
}

const has = (list: string[], re: RegExp) => list.some((o) => re.test(o));

export function deriveCapabilities(i: CapabilityInput): Capabilities {
  const { objectList: o } = i;
  const toolCount = i.tools.length;
  const chamberHeater = has(o, /^heater_generic\s+chamber/i);
  const chamberSensor = chamberHeater || has(o, /^temperature_(sensor|fan)\s+chamber/i);
  return {
    multiTool: toolCount > 1,
    toolCount,
    toolchanger: o.includes('toolchanger') || has(o, /^tool\s+/i),
    chamberHeater,
    chamberSensor,
    light: Boolean(i.config?.light) || discoverLights(o).length > 0,
    camera: i.webcams.some((w) => w.enabled !== false),
    heatedBed: o.includes('heater_bed'),
    partFan: o.includes('fan') || has(o, /^fan_generic\s+.*(part|cooling)/i),
    filamentSensor: has(o, /^filament_(switch|motion)_sensor\s+/),
    macros: has(o, /^gcode_macro\s+[^_]/),
    nativeToolMap: nativeMapKeys(i.status).length > 0,
    inputShaper: o.includes('input_shaper') || o.includes('resonance_tester'),
    bedMesh: o.includes('bed_mesh'),
  };
}

/** What to show before the printer has connected: everything that is cheap and harmless. */
export const UNKNOWN_CAPABILITIES: Capabilities = {
  multiTool: false,
  toolCount: 0,
  toolchanger: false,
  chamberHeater: false,
  chamberSensor: false,
  light: false,
  camera: false,
  heatedBed: true,
  partFan: true,
  filamentSensor: false,
  macros: false,
  nativeToolMap: false,
  inputShaper: false,
  bedMesh: false,
};

export type DashboardTile = 'print' | 'light' | 'tools' | 'bed' | 'camera';

/** Which dashboard tiles make sense for this printer. */
export function visibleTiles(cap: Capabilities, order: DashboardTile[]): DashboardTile[] {
  return order.filter((t) => {
    switch (t) {
      case 'light':
        return cap.light;
      case 'camera':
        return cap.camera;
      case 'bed':
        return cap.heatedBed || cap.chamberSensor;
      default:
        return true;
    }
  });
}
