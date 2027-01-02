import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveCapabilities, visibleTiles, type DashboardTile } from '../src/api/capabilities';
import { FILAMENTS, filamentHint, findFilament, findModel, PRINTER_MODELS } from '../src/lib/library';

const base = { status: {}, tools: [], webcams: [] };

test('toolchanger printer with chamber heater, light and camera', () => {
  const cap = deriveCapabilities({
    objectList: ['toolchanger', 'tool T0', 'tool T1', 'heater_bed', 'heater_generic chamber', 'output_pin caselight', 'fan', 'gcode_macro PRINT_START'],
    status: {},
    tools: [{ index: 0, extruder: 'extruder' }, { index: 1, extruder: 'extruder1' }],
    webcams: [{ name: 'c', enabled: true, snapshot_url: '', stream_url: '' }],
  });
  assert.equal(cap.multiTool, true);
  assert.equal(cap.toolchanger, true);
  assert.equal(cap.chamberHeater, true);
  assert.equal(cap.light, true);
  assert.equal(cap.camera, true);
  assert.equal(cap.macros, true);
});

test('plain single-extruder printer hides multi-tool, chamber, light, camera', () => {
  const cap = deriveCapabilities({ ...base, objectList: ['extruder', 'heater_bed', 'fan'], tools: [{ index: 0, extruder: 'extruder' }] });
  assert.equal(cap.multiTool, false);
  assert.equal(cap.toolchanger, false);
  assert.equal(cap.chamberHeater, false);
  assert.equal(cap.light, false);
  assert.equal(cap.camera, false);
  const tiles: DashboardTile[] = ['print', 'light', 'tools', 'bed', 'camera'];
  assert.deepEqual(visibleTiles(cap, tiles), ['print', 'tools', 'bed']);
});

test('a configured light counts even when nothing is discovered; disabled webcams do not', () => {
  const cap = deriveCapabilities({
    ...base,
    objectList: ['extruder'],
    webcams: [{ name: 'c', enabled: false, snapshot_url: '', stream_url: '' }],
    config: { light: { label: 'L', onGcode: 'A', offGcode: 'B' } },
  });
  assert.equal(cap.light, true);
  assert.equal(cap.camera, false);
});

test('library: unique ids, sane data, lookups', () => {
  const ids = PRINTER_MODELS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of PRINTER_MODELS) assert.ok(m.toolheads >= 1 && (!m.toolchanger || m.toolheads > 1), m.id);
  assert.equal(findModel('wondermaker-zr-ultra-s')?.toolheads, 4);
  for (const f of FILAMENTS) assert.ok(f.nozzle[0] < f.nozzle[1] && f.bed[0] < f.bed[1], f.material);
  assert.equal(findFilament('petg')?.material, 'PETG');
  assert.equal(findFilament('PA12-CF')?.material, 'PA');
  assert.match(filamentHint(findFilament('ABS')!, false), /enclosure recommended/);
});

import { currentNativeMap, nativeMapKeys, nativeToolMapScript } from '../src/api/nativeToolMap';

test('native tool map: detected from save_variables, script writes live and backup values', () => {
  const status = { save_variables: { variables: { box_modify_t0: 0, box_modify_t1: 1, box_modify_t2: 2, box_modify_t3: 3, other: 5 } } };
  assert.deepEqual(nativeMapKeys(status), [0, 1, 2, 3]);
  assert.deepEqual(currentNativeMap(status), { 0: 0, 1: 1, 2: 2, 3: 3 });
  const script = nativeToolMapScript({ 0: 2, 1: 3 }, [0, 1, 2, 3]).split('\n');
  assert.equal(script.length, 8);
  assert.ok(script.includes('SAVE_VARIABLE VARIABLE=box_modify_t0 VALUE=2'));
  assert.ok(script.includes('SAVE_VARIABLE VARIABLE=box_modify_t0_backup VALUE=2'));
  // Unmapped slicer tools keep their own number so stale entries are cleared.
  assert.ok(script.includes('SAVE_VARIABLE VARIABLE=box_modify_t2 VALUE=2'));
  assert.deepEqual(nativeMapKeys({}), []);
  assert.throws(() => nativeToolMapScript({ 0: -1 }, [0]));
  assert.equal(deriveCapabilities({ objectList: ['extruder'], status, tools: [], webcams: [] }).nativeToolMap, true);
});

import { discoverLights, guessLight } from '../src/api/discovery';

test('ZR Ultra S: CHAMBER_LIGHT_ON/OFF macro pair is found and auto-selected; status LEDs are not mistaken for it', () => {
  const objects = [
    'gcode_macro T0', 'gcode_macro _RGB_LOAD', 'gcode_macro _RGB_UNLOAD', 'gcode_macro _RGB_CURRENT', 'gcode_macro _RGB_CLOSE',
    'gcode_macro LOAD_FILAMENT', 'gcode_macro UNLOAD_FILAMENT', 'gcode_macro CHAMBER_LIGHT_ON', 'gcode_macro CHAMBER_LIGHT_OFF',
    'output_pin LEVELING', 'output_pin GANTRY', 'neopixel T0_RGB', 'neopixel T1_RGB',
  ];
  const guess = guessLight(objects);
  assert.equal(guess?.onGcode, 'CHAMBER_LIGHT_ON');
  assert.equal(guess?.offGcode, 'CHAMBER_LIGHT_OFF');
  const macroPairs = discoverLights(objects).filter((l) => l.key.startsWith('macro '));
  assert.deepEqual(macroPairs.map((l) => l.onGcode), ['CHAMBER_LIGHT_ON']);
});

import { applyScreenSlots, parseScreenSlots, ZRU_COLORS, ZRU_MATERIALS } from '../src/lib/zruScreen';
import { defaultSlots } from '../src/store/slots';

const INI = `[printer]
model=2

[slot]
color0=7
material0=0
color1=11
material1=1
color2=12
material2=3
color3=4
material3=0
load_len0=100
load_spd0=5
load_temp0=220

[nozzle]
type0=0
`;

test('ZR screen settings: parse tmt1.ini and import colours and materials', () => {
  const screen = parseScreenSlots(INI);
  assert.equal(screen.length, 4);
  assert.deepEqual(screen[0], { index: 0, color: 7, material: 0, loadTemp: 220, loadLen: 100, loadSpeed: 5 });
  const { slots, changed } = applyScreenSlots(defaultSlots(4), screen);
  assert.equal(slots[1].color, '#fe5000'); // the orange picked on the touchscreen
  assert.equal(slots[1].material, 'PLA Silk');
  assert.equal(slots[2].material, 'PETG');
  assert.equal(changed, 4);
  assert.equal(applyScreenSlots(slots, screen).changed, 0);
  assert.equal(ZRU_MATERIALS.length, 16);
  assert.equal(ZRU_COLORS.length, 21);
  assert.ok(ZRU_COLORS.every((c, i) => c.index === i && /^#[0-9a-f]{6}$/.test(c.hex)));
  assert.equal(findFilament('PLA Silk')?.material, 'PLA');
  assert.equal(findFilament('PETG Matte')?.material, 'PETG');
  assert.equal(findFilament('PET'), undefined);
});

import { importScreenSlots } from '../src/lib/zruScreen';

test('importScreenSlots reads tmt1.ini from the config root and summarises it', async () => {
  const calls: string[] = [];
  const client = { readFile: async (root: string, path: string) => (calls.push(`${root}/${path}`), INI) };
  const r = await importScreenSlots(client, defaultSlots(4));
  assert.deepEqual(calls, ['config/tmt1.ini']);
  assert.equal(r.changed, 4);
  assert.match(r.summary, /T1 Orange PLA Silk/);
  await assert.rejects(importScreenSlots({ readFile: async () => '[printer]\nmodel=2\n' }, defaultSlots(4)), /no filament section/);
});

import { autoMatch, fileTools, parseGcodeTail, sameFamily } from '../src/lib/gcodeInfo';

const ORCA_TAIL = `; filament used [mm] = 1200.5, 0.00, 880.2, 0.00
; filament used [g] = 3.58, 0.00, 2.62, 0.00
; CONFIG_BLOCK_START
; filament_colour = #FF0000;#00FF00;#0000FF;#FFFFFF
; filament_type = PLA;PLA;PETG;PLA
; CONFIG_BLOCK_END
`;

test('G-code tail: colours, types and which tools are really used', () => {
  const tail = parseGcodeTail(ORCA_TAIL);
  assert.deepEqual(tail.colors, ['#ff0000', '#00ff00', '#0000ff', '#ffffff']);
  assert.deepEqual(tail.types, ['PLA', 'PLA', 'PETG', 'PLA']);
  const tools = fileTools(null, tail);
  assert.deepEqual(tools.map((t) => t.index), [0, 2]); // tools 1 and 3 are defined but unused
  assert.equal(tools[1].color, '#0000ff');
  assert.equal(tools[1].type, 'PETG');
});

test('fileTools falls back to Moonraker metadata, then to one tool', () => {
  assert.deepEqual(fileTools({ referenced_tools: [0, 1], filament_colors: ['#112233', '#445566'] }, null).map((t) => t.color), ['#112233', '#445566']);
  assert.deepEqual(fileTools({ filament_colors: ['#112233', '#445566'] }, null).map((t) => t.index), [0, 1]);
  assert.deepEqual(fileTools(null, null).map((t) => t.index), [0]);
  assert.deepEqual(fileTools(null, parseGcodeTail('; filament_colour = #ff0000\n')).map((t) => t.index), [0]);
});

test('autoMatch pairs file colours with the closest loaded filament of the same family', () => {
  const slots = defaultSlots(4).map((s, i) => ({ ...s, color: ['#0000ff', '#ff0000', '#00ff00', '#ffffff'][i], material: i === 2 ? 'PETG' : 'PLA Silk' }));
  const tools = fileTools(null, parseGcodeTail(ORCA_TAIL)); // red PLA and blue PETG
  const map = autoMatch(tools, slots, [0, 1, 2, 3]);
  assert.equal(map[0], 1); // red PLA -> the red PLA head (T1)
  assert.equal(map[2], 2); // blue PETG -> only PETG head, even though a blue PLA exists
  assert.ok(sameFamily('PLA Silk', 'PLA') && !sameFamily('PETG', 'PLA'));
});

test('fileTools never throws on oddly typed Moonraker metadata', () => {
  const odd: any[] = [
    { filament_colors: '#ff0000;#00ff00' },
    { filament_colors: [null, '#fff'] },
    { filament_type: ['PLA', 'PETG'] },
    { filament_type: 5 },
    { referenced_tools: '0,1' },
    { referenced_tools: [0, null, 'x'] },
    { extruder_colors: 'x' },
  ];
  for (const m of odd) assert.ok(fileTools(m, undefined).length >= 1);
  assert.deepEqual(fileTools({ referenced_tools: '0,2' } as any, null).map((t) => t.index), [0, 2]);
  assert.deepEqual(fileTools({ filament_type: ['PLA', 'PETG'], referenced_tools: [0, 1] } as any, null).map((t) => t.type), ['PLA', 'PETG']);
});

import { nativeBackupScript } from '../src/api/nativeToolMap';
test('nativeBackupScript writes only the _backup variables', () => {
  const script = nativeBackupScript({ 0: 2, 1: 0 }, [0, 1, 2, 3]);
  assert.equal(script.split('\n').length, 4);
  assert.ok(script.split('\n').every((l) => /^SAVE_VARIABLE VARIABLE=box_modify_t\d_backup VALUE=\d+$/.test(l)));
  assert.match(script, /box_modify_t0_backup VALUE=2/);
  assert.match(script, /box_modify_t2_backup VALUE=2/); // unmapped tools keep their own number
});

import { detectEvent, type WatchState } from '../src/api/printEvents';

const ws = (print: WatchState['print'], klippy: WatchState['klippy'] = 'ready'): WatchState => ({ print, klippy });
const ctx = { name: 'ZR', filename: 'gcodes/benchy.gcode', message: '' };

test('print events: complete, pause, error and cancel are detected, everything else is quiet', () => {
  assert.equal(detectEvent(ws('printing'), ws('complete'), ctx)?.kind, 'complete');
  assert.equal(detectEvent(ws('printing'), ws('complete'), ctx)?.body, 'benchy.gcode');
  assert.equal(detectEvent(ws('printing'), ws('paused'), { ...ctx, message: 'Filament runout' })?.body, 'Filament runout');
  assert.equal(detectEvent(ws('printing'), ws('error'), { ...ctx, message: 'Heater failed' })?.kind, 'error');
  assert.equal(detectEvent(ws('paused'), ws('cancelled'), ctx)?.kind, 'cancelled');
  assert.equal(detectEvent(ws('printing'), ws('cancelled'), ctx)?.kind, 'cancelled');
  // No notification for: first status after connecting, resuming, idle transitions, repeats.
  assert.equal(detectEvent(undefined, ws('complete'), ctx), null);
  assert.equal(detectEvent(ws('paused'), ws('printing'), ctx), null);
  assert.equal(detectEvent(ws('standby'), ws('complete'), ctx), null);
  assert.equal(detectEvent(ws('complete'), ws('standby'), ctx), null);
  assert.equal(detectEvent(ws('printing'), ws('printing'), ctx), null);
});

test('print events: Klipper shutdown during a print is reported once', () => {
  const ev = detectEvent(ws('printing'), ws('printing', 'shutdown'), { ...ctx, klippyMessage: 'MCU shutdown' });
  assert.equal(ev?.kind, 'error');
  assert.equal(ev?.body, 'MCU shutdown');
  assert.equal(detectEvent(ws('printing', 'shutdown'), ws('printing', 'shutdown'), ctx), null);
  assert.equal(detectEvent(ws('standby'), ws('standby', 'shutdown'), ctx), null);
});
