import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockMoonraker } from './mockMoonraker';
import { PrinterConnection } from '../src/api/connection';
import { MoonrakerClient, MoonrakerError } from '../src/api/moonraker';
import { discoverLights, guessLight, lightIsOn, listMacros } from '../src/api/discovery';
import { remapGcode, isIdentity } from '../src/api/gcodeRemap';
import { jog, partFan, setHeater } from '../src/api/commands';
import { moveItem, moveKey, normalizeOrder } from '../src/lib/order';
import { clampState, doubleTapStep, IDENTITY, MAX_ZOOM, panStep, pinchStep, project } from '../src/lib/zoomMath';
import { mjpegHtml } from '../src/components/mjpegHtml';
import type { PrinterConfig } from '../src/api/types';

const cfg = (port: number, extra: Partial<PrinterConfig> = {}): PrinterConfig => ({
  id: 't',
  name: 'Test',
  local: { host: '127.0.0.1', port, https: false },
  mode: 'auto',
  ...extra,
});

const until = async (fn: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out waiting for condition');
    await new Promise((r) => setTimeout(r, 20));
  }
};

test('connects, discovers 4 tools and the light, merges live updates', async () => {
  const mock = await new MockMoonraker().start();
  const conn = new PrinterConnection(cfg(mock.port), undefined, { heartbeatMs: 60000 });
  conn.start();
  await until(() => conn.getSnapshot().phase === 'connected' && conn.getSnapshot().klippyState === 'ready');
  const s = conn.getSnapshot();
  assert.equal(s.via, 'local');
  assert.deepEqual(s.tools.map((t) => [t.index, t.extruder]), [[0, 'extruder'], [1, 'extruder1'], [2, 'extruder2'], [3, 'extruder3']]);
  assert.equal(s.activeTool, 0);

  const light = guessLight(s.objectList)!;
  assert.equal(light.onGcode, 'SET_PIN PIN=caselight VALUE=1');
  assert.equal(lightIsOn(light, s.status), false);

  mock.push({ 'output_pin caselight': { value: 1 }, extruder1: { temperature: 200.5 }, toolchanger: { tool_number: 1 } });
  await until(() => lightIsOn(light, conn.getSnapshot().status) === true);
  assert.equal(conn.getSnapshot().status.extruder1.temperature, 200.5);
  assert.equal(conn.getSnapshot().status.extruder1.target, 0, 'untouched fields survive a partial update');
  assert.equal(conn.getSnapshot().activeTool, 1);

  await conn.gcode('SET_PIN PIN=caselight VALUE=0');
  assert.deepEqual(mock.gcodes, ['SET_PIN PIN=caselight VALUE=0']);
  conn.stop();
  await mock.stop();
});

test('auto mode falls back from a dead LAN address to the remote one', async () => {
  const mock = await new MockMoonraker().start();
  const conn = new PrinterConnection(
    cfg(1, { remote: { host: '127.0.0.1', port: mock.port, https: false } }),
    undefined,
    { localTimeoutMs: 500, heartbeatMs: 60000 },
  );
  conn.start();
  await until(() => conn.getSnapshot().phase === 'connected');
  assert.equal(conn.getSnapshot().via, 'remote');
  conn.stop();
  await mock.stop();
});

test('API key: oneshot token is used for the websocket, bad key reports an error', async () => {
  const mock = await new MockMoonraker({ apiKey: 'secret' }).start();
  const good = new PrinterConnection(cfg(mock.port), 'secret', { heartbeatMs: 60000 });
  good.start();
  await until(() => good.getSnapshot().phase === 'connected');
  good.stop();

  const bad = new PrinterConnection(cfg(mock.port), 'wrong', { heartbeatMs: 60000 });
  bad.start();
  await until(() => bad.getSnapshot().phase === 'error');
  assert.match(bad.getSnapshot().error ?? '', /unreachable/i);
  bad.stop();
  await mock.stop();
});

test('reconnects automatically after the socket drops', async () => {
  const mock = await new MockMoonraker().start();
  const conn = new PrinterConnection(cfg(mock.port), undefined, { heartbeatMs: 60000 });
  conn.start();
  await until(() => conn.getSnapshot().phase === 'connected');
  mock.dropSockets();
  await until(() => conn.getSnapshot().phase !== 'connected');
  await until(() => conn.getSnapshot().phase === 'connected' && mock.sockets.size === 1, 6000);
  conn.stop();
  await mock.stop();
});

test('file operations: upload, list, read, copy; metadata 404 -> null; database', async () => {
  const mock = await new MockMoonraker().start();
  const api = new MoonrakerClient(`http://127.0.0.1:${mock.port}`);

  await api.uploadFile('config', '', { kind: 'blob', blob: new Blob(['[printer]\nkinematics: corexy\n']), name: 'printer.cfg' });
  await api.uploadFile('gcodes', 'app_remapped', { kind: 'blob', blob: new Blob(['T1\nG1 X1']), name: 'a b.gcode' });
  assert.deepEqual((await api.listFiles('config')).map((f) => f.path), ['printer.cfg']);
  assert.equal(await api.readFile('config', 'printer.cfg'), '[printer]\nkinematics: corexy\n');
  assert.equal(await api.readFile('gcodes', 'app_remapped/a b.gcode'), 'T1\nG1 X1');

  await api.copyFile('config/printer.cfg', 'config/printer.cfg.bak');
  assert.ok(mock.files.has('config/printer.cfg.bak'));

  assert.equal(await api.metadata('missing.gcode'), null);
  assert.deepEqual((await api.metadata('multi.gcode'))?.referenced_tools, [0, 1]);

  assert.equal(await api.dbGet('zr_control', 'slots'), null);
  await api.dbSet('zr_control', 'slots', [{ index: 0 }]);
  assert.deepEqual(await api.dbGet('zr_control', 'slots'), [{ index: 0 }]);

  await assert.rejects(api.readFile('config', 'nope.cfg'), MoonrakerError);
  await mock.stop();
});

test('discovery: lights, macros, hidden macros excluded', () => {
  const objs = ['output_pin caselight', 'output_pin beeper', 'led status_led', 'gcode_macro LIGHT_ON', 'gcode_macro LIGHT_OFF', 'gcode_macro _X', 'gcode_macro START_PRINT'];
  const lights = discoverLights(objs);
  assert.equal(lights[0].label, 'caselight');
  assert.ok(lights.some((l) => l.onGcode === 'LIGHT_ON' && l.offGcode === 'LIGHT_OFF'));
  assert.equal(guessLight(['output_pin beeper']), undefined, 'does not guess a beeper as the light');
  assert.deepEqual(listMacros(objs), ['LIGHT_OFF', 'LIGHT_ON', 'START_PRINT']);
  assert.equal(lightIsOn({ label: 'x', onGcode: '', offGcode: '', stateObject: 'led status_led' }, { 'led status_led': { color_data: [[0, 0, 0, 0.5]] } }), true);
});

test('remap: swap, bare T lines, M104/M109, params, comments untouched', () => {
  const src = ['START_PRINT INITIAL_TOOL=0 REFERENCED_TOOLS=0,1', 'T0 ; first', 'M109 S210 T0', 'G1 X1 ; T0 in comment', 'T1', 'M104 S200 T1', 'G1 X2', ''].join('\n');
  const r = remapGcode(src, { 0: 1, 1: 0 });
  assert.equal(r.text, ['START_PRINT INITIAL_TOOL=1 REFERENCED_TOOLS=1,0', 'T1 ; first', 'M109 S210 T1', 'G1 X1 ; T0 in comment', 'T0', 'M104 S200 T0', 'G1 X2', ''].join('\n'));
  assert.equal(r.inserted, false);
  assert.ok(isIdentity({ 0: 0, 1: 1 }));
  assert.ok(!isIdentity({ 0: 2 }));
});

test('remap: single-tool file without tool commands gets a T line after the start macro; CRLF kept', () => {
  const r = remapGcode('G28\r\nPRINT_START\r\nG1 X1\r\n', { 0: 3 });
  assert.equal(r.text, 'G28\r\nPRINT_START\r\nT3 ; added by ZR Control\r\nG1 X1\r\n');
  assert.equal(r.inserted, true);
  assert.equal(remapGcode('G1 X1', { 0: 0 }).changedLines, 0);
});

test('command builders', () => {
  assert.equal(setHeater('extruder2', 215.4), 'SET_HEATER_TEMPERATURE HEATER=extruder2 TARGET=215');
  assert.equal(setHeater('heater_generic chamber', 45), 'SET_HEATER_TEMPERATURE HEATER=chamber TARGET=45');
  assert.equal(partFan(50), 'M106 S128');
  assert.equal(partFan(0), 'M107');
  assert.equal(jog('X', -10, 6000, {}), 'G91\nG1 X-10 F6000\nG90');
  assert.equal(jog('Z', 1, 600, { gcode_move: { absolute_coordinates: false } }), 'G91\nG1 Z1 F600\nG91');
});

test('moveItem reorders, clamps at the ends and ignores unknown ids', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(moveItem(list, 'b', -1).map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(list, 'b', 1).map((x) => x.id), ['a', 'c', 'b']);
  assert.equal(moveItem(list, 'a', -1), list, 'already first: same array back');
  assert.equal(moveItem(list, 'c', 1), list);
  assert.equal(moveItem(list, 'zzz', 1), list);
  assert.deepEqual(list.map((x) => x.id), ['a', 'b', 'c'], 'input is never mutated');
});

test('camera page: escapes the URL, applies flips and rotation', () => {
  const plain = mjpegHtml('http://10.0.0.5/webcam/?action=stream&x="1"');
  assert.ok(plain.includes('src="http://10.0.0.5/webcam/?action=stream&amp;x=&quot;1&quot;"'));
  assert.ok(plain.includes('transform:none'));
  const rotated = mjpegHtml('http://x/s', true, false, 90);
  assert.ok(rotated.includes('scaleX(-1)') && rotated.includes('rotate(90deg)') && rotated.includes('width:100vh'));
});

test('dashboard tile order: normalise saved data and move tiles', () => {
  const defaults = ['print', 'light', 'tools', 'bed', 'camera'];
  assert.deepEqual(normalizeOrder(undefined, defaults), defaults);
  assert.deepEqual(normalizeOrder(['camera', 'tools', 'gone', 'camera'], defaults), ['camera', 'tools', 'print', 'light', 'bed'], 'drops unknown/duplicates, appends new tiles');
  const o = moveKey(defaults, 'camera', -10);
  assert.deepEqual(o, ['camera', 'print', 'light', 'tools', 'bed']);
  assert.deepEqual(moveKey(o, 'tools', -2), ['camera', 'tools', 'print', 'light', 'bed']);
  assert.equal(moveKey(defaults, 'print', -1), defaults);
  assert.equal(moveKey(defaults, 'nope', 1), defaults);
});

test('zoom: pinch keeps the content under the fingers in place, clamps, and never shows empty edges', () => {
  const w = 400, h = 300;
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

  // Spread fingers 100 -> 200 px around (300,100): scale doubles and that content point stays put.
  const m = { x: 300, y: 100 };
  const z1 = pinchStep(IDENTITY, m, m, 100, 200, w, h);
  near(z1.scale, 2);
  const under = project(z1, m, w, h); // content that was at m must still be drawn at m
  near(under.x, 300); near(under.y, 100);

  // Fingers drift while pinching: the point that was under the old midpoint follows the new one.
  const m2 = { x: 250, y: 140 };
  const z2 = pinchStep(z1, m, m2, 200, 260, w, h);
  const contentAtOld = { x: (m.x - w / 2 - z1.tx) / z1.scale + w / 2, y: (m.y - h / 2 - z1.ty) / z1.scale + h / 2 };
  const drawn = project(z2, contentAtOld, w, h);
  near(drawn.x, m2.x); near(drawn.y, m2.y);

  // Limits: can't zoom past MAX_ZOOM or below 1x; translation never exposes the edges.
  assert.equal(pinchStep(IDENTITY, m, m, 10, 10000, w, h).scale, MAX_ZOOM);
  assert.deepEqual(pinchStep(z1, m, m, 200, 10, w, h), IDENTITY);
  const edge = clampState({ scale: 2, tx: 9999, ty: -9999 }, w, h);
  assert.deepEqual([edge.tx, edge.ty], [200, -150]);
  assert.equal(pinchStep(IDENTITY, m, m, 0, 50, w, h), IDENTITY, 'ignores a zero-distance start');
});

test('zoom: one-finger pan only when zoomed; double-tap zooms around the tap and toggles back', () => {
  const w = 400, h = 300;
  assert.equal(panStep(IDENTITY, 50, 50, w, h), IDENTITY);
  const z = { scale: 2, tx: 0, ty: 0 };
  assert.deepEqual(panStep(z, 30, -20, w, h), { scale: 2, tx: 30, ty: -20 });
  assert.equal(panStep(z, 1000, 0, w, h).tx, 200, 'pan is clamped to the picture edge');

  const tap = { x: 350, y: 80 };
  const zoomed = doubleTapStep(IDENTITY, tap, w, h);
  assert.equal(zoomed.scale, 2.5);
  const p = project(zoomed, tap, w, h);
  assert.ok(Math.abs(p.x - tap.x) < 1e-6 && Math.abs(p.y - tap.y) < 1e-6, 'tapped point stays under the finger');
  assert.deepEqual(doubleTapStep(zoomed, tap, w, h), IDENTITY);
});
