/**
 * A small built-in library of popular Klipper printers and common filaments.
 *
 * This is original, hand-written data (general public specs and typical
 * material ranges). It deliberately does NOT copy OrcaSlicer's profile files,
 * which are AGPL-3.0. Live detection from Moonraker always overrides it.
 * Values are starting points: check your printer and your spool.
 */

export interface PrinterModel {
  id: string;
  maker: string;
  name: string;
  /** What to expect before the printer has connected. Live objects take over after. */
  toolheads: number;
  toolchanger: boolean;
  enclosed: boolean;
  /** Has an actively heated chamber. */
  chamberHeater: boolean;
  /** Approximate build volume in mm, when it is fixed for the model. */
  bed?: string;
  note?: string;
}

export const PRINTER_MODELS: PrinterModel[] = [
  {
    id: 'wondermaker-zr-ultra-s',
    maker: 'WonderMaker',
    name: 'ZR Ultra S',
    toolheads: 4,
    toolchanger: true,
    enclosed: true,
    chamberHeater: false,
    note: 'Four toolheads. Chamber heater presence is detected live.',
  },
  { id: 'voron-2-4', maker: 'Voron', name: '2.4', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, note: 'Bed size varies: 250, 300 or 350 mm.' },
  { id: 'voron-trident', maker: 'Voron', name: 'Trident', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, note: 'Bed size varies: 250, 300 or 350 mm.' },
  { id: 'voron-0-2', maker: 'Voron', name: '0.2', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, bed: '120 × 120 × 120' },
  { id: 'creality-k1', maker: 'Creality', name: 'K1', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, bed: '220 × 220 × 250' },
  { id: 'creality-k1-max', maker: 'Creality', name: 'K1 Max', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, bed: '300 × 300 × 300' },
  { id: 'creality-ender-3-v3-ke', maker: 'Creality', name: 'Ender-3 V3 KE', toolheads: 1, toolchanger: false, enclosed: false, chamberHeater: false, bed: '220 × 220 × 240' },
  { id: 'sovol-sv08', maker: 'Sovol', name: 'SV08', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: false, bed: '350 × 350 × 345' },
  { id: 'elegoo-neptune-4-pro', maker: 'Elegoo', name: 'Neptune 4 Pro', toolheads: 1, toolchanger: false, enclosed: false, chamberHeater: false, bed: '225 × 225 × 265' },
  { id: 'qidi-plus4', maker: 'QIDI', name: 'Plus4', toolheads: 1, toolchanger: false, enclosed: true, chamberHeater: true, bed: '305 × 305 × 280' },
  { id: 'generic-klipper', maker: 'Generic', name: 'Klipper printer (1 toolhead)', toolheads: 1, toolchanger: false, enclosed: false, chamberHeater: false },
  { id: 'generic-klipper-toolchanger', maker: 'Generic', name: 'Klipper toolchanger', toolheads: 4, toolchanger: true, enclosed: false, chamberHeater: false },
];

export function findModel(id: string | undefined): PrinterModel | undefined {
  return id ? PRINTER_MODELS.find((m) => m.id === id) : undefined;
}

export const modelLabel = (m: PrinterModel) => (m.maker === 'Generic' ? m.name : `${m.maker} ${m.name}`);

export interface FilamentType {
  /** Short code shown on slot labels, e.g. PETG. */
  material: string;
  label: string;
  /** Typical nozzle range, °C. */
  nozzle: [number, number];
  /** Typical bed range, °C. */
  bed: [number, number];
  /** Needs an enclosure (or at least no draughts) to print reliably. */
  enclosure: 'no' | 'helpful' | 'recommended';
  note?: string;
}

export const FILAMENTS: FilamentType[] = [
  { material: 'PLA', label: 'PLA', nozzle: [190, 220], bed: [50, 65], enclosure: 'no' },
  { material: 'PETG', label: 'PETG', nozzle: [230, 250], bed: [70, 85], enclosure: 'no' },
  { material: 'ABS', label: 'ABS', nozzle: [240, 260], bed: [90, 110], enclosure: 'recommended', note: 'Warps without an enclosure; ventilate.' },
  { material: 'ASA', label: 'ASA', nozzle: [240, 260], bed: [90, 110], enclosure: 'recommended', note: 'Warps without an enclosure; ventilate.' },
  { material: 'TPU', label: 'TPU (flexible)', nozzle: [210, 235], bed: [30, 60], enclosure: 'no', note: 'Print slowly; dry filament.' },
  { material: 'PA', label: 'Nylon (PA)', nozzle: [250, 290], bed: [70, 100], enclosure: 'recommended', note: 'Absorbs moisture; dry before printing.' },
  { material: 'PC', label: 'Polycarbonate', nozzle: [260, 300], bed: [100, 120], enclosure: 'recommended', note: 'Needs a high-temp hotend.' },
];

export function findFilament(material: string): FilamentType | undefined {
  const m = material.trim().toUpperCase();
  const exact = FILAMENTS.find((f) => f.material === m);
  if (exact) return exact;
  // Variants such as "PLA Silk" or "PETG Matte" share their base material's range.
  if (m.startsWith('PA') && !m.startsWith('PAT')) return FILAMENTS.find((f) => f.material === 'PA');
  return FILAMENTS.find((f) => m.startsWith(f.material + ' ') || m.startsWith(f.material + '-'));
}

/** One-line hint like "Typical: nozzle 190–220°, bed 50–65°". */
export function filamentHint(f: FilamentType, enclosed: boolean | undefined): string {
  const parts = [`Typical: nozzle ${f.nozzle[0]}–${f.nozzle[1]}°, bed ${f.bed[0]}–${f.bed[1]}°`];
  if (f.enclosure === 'recommended' && enclosed === false) parts.push('enclosure recommended');
  if (f.note) parts.push(f.note);
  return parts.join(' · ') + '. Check your spool.';
}
