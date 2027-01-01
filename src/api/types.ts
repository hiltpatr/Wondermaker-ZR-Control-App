export type ConnectionMode = 'auto' | 'local' | 'remote';

export interface Endpoint {
  host: string;
  port: number;
  https: boolean;
}

/** How to switch the chamber light and how to read its state back. */
export interface LightConfig {
  label: string;
  onGcode: string;
  offGcode: string;
  /** Klipper object to read state from, e.g. "output_pin caselight" or "led chamber". */
  stateObject?: string;
}

export interface PrinterConfig {
  id: string;
  name: string;
  /** LAN address (Fluidd is normally served on port 80, Moonraker itself on 7125). */
  local: Endpoint;
  /** Optional address reachable from outside, e.g. a Tailscale name or IP. */
  remote?: Endpoint;
  mode: ConnectionMode;
  light?: LightConfig;
  /** Order of the Dashboard tiles for this printer (see DASHBOARD_TILES). */
  dashboardOrder?: string[];
  /** Library model picked when the printer was added (see lib/library.ts). Live detection overrides it. */
  modelId?: string;
}

export type PrintState = 'standby' | 'printing' | 'paused' | 'complete' | 'error' | 'cancelled';

export type KlippyState = 'unknown' | 'ready' | 'startup' | 'shutdown' | 'error' | 'disconnected';

export interface ToolInfo {
  index: number;
  extruder: string;
}

export interface FileEntry {
  path: string;
  modified: number;
  size: number;
}

export interface Thumbnail {
  width: number;
  height: number;
  size: number;
  relative_path: string;
}

export interface GcodeMetadata {
  filename?: string;
  size?: number;
  modified?: number;
  slicer?: string;
  estimated_time?: number;
  filament_total?: number;
  filament_weight_total?: number;
  filament_type?: string;
  filament_name?: string;
  filament_colors?: string[];
  extruder_colors?: string[];
  referenced_tools?: number[];
  layer_height?: number;
  object_height?: number;
  thumbnails?: Thumbnail[];
}

export interface Webcam {
  name: string;
  enabled: boolean;
  service?: string;
  snapshot_url: string;
  stream_url: string;
  flip_horizontal?: boolean;
  flip_vertical?: boolean;
  rotation?: number;
}

/** A physical toolhead's loaded filament, as entered by the user. */
export interface SlotConfig {
  index: number;
  name: string;
  material: string;
  color: string;
  loaded: boolean;
}

export type PrinterStatus = Record<string, Record<string, any>>;

export interface ConnectionSnapshot {
  phase: 'idle' | 'connecting' | 'connected' | 'error';
  error?: string;
  via?: 'local' | 'remote';
  klippyState: KlippyState;
  klippyMessage?: string;
  status: PrinterStatus;
  objectList: string[];
  tools: ToolInfo[];
  activeTool: number;
  webcams: Webcam[];
  lastUpdate: number;
}
