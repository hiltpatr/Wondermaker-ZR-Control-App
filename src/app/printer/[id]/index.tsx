import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { selectTool, setHeater } from '../../../api/commands';
import { lightIsOn } from '../../../api/discovery';
import { canStartPrint, chamber, heater, printInfo } from '../../../api/selectors';
import { TempModal } from '../../../components/TempModal';
import { fmtDuration, fmtTemp } from '../../../lib/format';
import { confirm, usePrinter, useRun } from '../../../store/PrinterContext';
import { slotLabel, useSlots } from '../../../store/slots';
import { Bar, Btn, Card, Dim, Pill, Row, Screen, ToggleRow, Txt, c } from '../../../ui/kit';

function Webcam() {
  const { conn, snap } = usePrinter();
  const cam = snap.webcams[0];
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!cam) return;
    const t = setInterval(() => setTick((n) => n + 1), 1500);
    return () => clearInterval(t);
  }, [cam]);
  if (!cam || !conn?.client) return null;
  const base = conn.client.resolveUrl(cam.snapshot_url);
  const uri = `${base}${base.includes('?') ? '&' : '?'}t=${tick}`;
  return (
    <Card title={`Camera · ${cam.name}`}>
      <Image
        source={{ uri }}
        style={{
          width: '100%',
          aspectRatio: 16 / 9,
          borderRadius: 8,
          backgroundColor: '#000',
          transform: [{ scaleX: cam.flip_horizontal ? -1 : 1 }, { scaleY: cam.flip_vertical ? -1 : 1 }, { rotate: `${cam.rotation ?? 0}deg` }],
        }}
        resizeMode="contain"
      />
    </Card>
  );
}

function PrintCard() {
  const { conn, snap } = usePrinter();
  const { run, busy } = useRun();
  const info = printInfo(snap);
  const active = info.state === 'printing' || info.state === 'paused';
  return (
    <Card title="Print" right={<Pill label={info.state.toUpperCase()} tone={info.state === 'printing' ? 'accent' : info.state === 'error' ? 'bad' : info.state === 'paused' ? 'warn' : 'dim'} />}>
      {active ? (
        <>
          <Txt numberOfLines={2}>{info.filename}</Txt>
          <Bar value={info.progress} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt style={{ fontWeight: '700' }}>{Math.round(info.progress * 100)}%</Txt>
            <Dim>Elapsed {fmtDuration(info.elapsed)}</Dim>
            <Dim>Left {fmtDuration(info.remaining)}</Dim>
          </Row>
          {info.layer !== undefined && info.totalLayers ? <Dim>Layer {info.layer} / {info.totalLayers}</Dim> : null}
          <Row>
            {info.state === 'printing' ? (
              <Btn label="Pause" busy={busy === 'Pause'} style={{ flex: 1 }} onPress={() => run('Pause', () => conn!.client!.printPause())} />
            ) : (
              <Btn label="Resume" kind="primary" busy={busy === 'Resume'} style={{ flex: 1 }} onPress={() => run('Resume', () => conn!.client!.printResume())} />
            )}
            <Btn
              label="Cancel"
              kind="danger"
              style={{ flex: 1 }}
              onPress={() => confirm('Cancel print?', info.filename, 'Cancel print', () => run('Cancel', () => conn!.client!.printCancel()), true)}
            />
          </Row>
        </>
      ) : (
        <>
          <Dim>{info.state === 'complete' ? `Finished: ${info.filename}` : info.state === 'error' ? info.message ?? 'Print stopped with an error.' : 'Idle'}</Dim>
          <Btn label="Choose a file to print" kind="primary" disabled={!canStartPrint(info.state)} onPress={() => router.navigate(`/printer/${conn?.printerConfig.id}/files`)} />
        </>
      )}
    </Card>
  );
}

function LightCard() {
  const { conn, snap, config } = usePrinter();
  const { run, busy } = useRun();
  const light = config.light;
  const known = lightIsOn(light, snap.status);
  const [optimistic, setOptimistic] = useState(false);
  const on = known ?? optimistic;
  if (!light) {
    return (
      <Card title="Chamber light">
        <Dim>No light configured yet. Open Settings → Chamber light to pick the one your printer exposes.</Dim>
      </Card>
    );
  }
  return (
    <Card title="Chamber light">
      <ToggleRow
        label={light.label}
        sub={known === undefined ? 'State is not reported by this control' : undefined}
        value={on}
        disabled={snap.klippyState !== 'ready' || busy === 'Light'}
        onValueChange={async (v) => {
          Haptics.selectionAsync().catch(() => {});
          setOptimistic(v);
          const ok = await run('Light', () => conn!.gcode(v ? light.onGcode : light.offGcode));
          if (!ok) setOptimistic(!v);
        }}
      />
    </Card>
  );
}

function ToolsCard() {
  const { conn, snap, config } = usePrinter();
  const { run } = useRun();
  const { slots } = useSlots(conn, config.id, snap.tools.length);
  const [editing, setEditing] = useState<{ title: string; heater: string; current: number } | null>(null);

  if (snap.klippyState !== 'ready') return null;
  const printing = printInfo(snap).state === 'printing';

  return (
    <>
      <Card title="Toolheads" right={<Dim>tap = select · hold = set temp</Dim>}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {snap.tools.map((t) => {
            const h = heater(snap, t.extruder);
            const slot = slots.find((s) => s.index === t.index);
            const isActive = snap.activeTool === t.index;
            return (
              <Pressable
                key={t.index}
                style={{
                  width: '48%',
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: isActive ? c.accent : c.border,
                  backgroundColor: c.raised,
                  padding: 10,
                  gap: 4,
                }}
                onPress={() => {
                  if (isActive) return;
                  const go = () => run(`Select T${t.index}`, () => conn!.gcode(selectTool(t.index)));
                  if (printing) confirm('Printing', 'Changing tool mid-print will disturb the print.', 'Change anyway', go, true);
                  else go();
                }}
                onLongPress={() => setEditing({ title: `T${t.index} nozzle`, heater: t.extruder, current: h?.target ?? 0 })}
              >
                <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                  <Row style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: slot?.loaded === false ? 'transparent' : slot?.color ?? c.dim, borderWidth: 1, borderColor: c.dim }} />
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>T{t.index}</Text>
                  </Row>
                  {isActive ? <Pill label="ACTIVE" tone="accent" /> : null}
                </Row>
                <Text style={{ color: c.dim, fontSize: 12 }} numberOfLines={1}>
                  {slot?.loaded === false ? 'Empty' : slotLabel(slot, t.index)}
                </Text>
                <Text style={{ color: c.text, fontSize: 20, fontWeight: '600' }}>
                  {fmtTemp(h?.temp)}
                  {h && h.target > 0 ? <Text style={{ color: c.warn, fontSize: 13 }}>  → {h.target}°</Text> : null}
                </Text>
              </Pressable>
            );
          })}
          {snap.tools.length === 0 ? <Dim>No extruders found.</Dim> : null}
        </View>
      </Card>
      <TempModal
        visible={!!editing}
        title={editing?.title ?? ''}
        current={editing?.current ?? 0}
        onClose={() => setEditing(null)}
        onSubmit={(v) => editing && run('Set temperature', () => conn!.gcode(setHeater(editing.heater, v)))}
      />
    </>
  );
}

function BedCard() {
  const { conn, snap } = usePrinter();
  const { run } = useRun();
  const [editing, setEditing] = useState<{ title: string; heater: string; current: number } | null>(null);
  const bed = heater(snap, 'heater_bed');
  const ch = chamber(snap);
  if (snap.klippyState !== 'ready' || (!bed && !ch)) return null;
  const tile = (title: string, temp: number, target: number, onPress?: () => void) => (
    <Pressable onPress={onPress} style={{ flex: 1, minWidth: '45%', backgroundColor: c.raised, borderRadius: 12, padding: 10, gap: 2 }}>
      <Text style={{ color: c.dim, fontSize: 12 }}>{title}</Text>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '600' }}>
        {fmtTemp(temp)}
        {target > 0 ? <Text style={{ color: c.warn, fontSize: 13 }}>  → {target}°</Text> : null}
      </Text>
    </Pressable>
  );
  return (
    <>
      <Card title="Bed & chamber">
        <Row style={{ flexWrap: 'nowrap' }}>
          {bed ? tile('Bed', bed.temp, bed.target, () => setEditing({ title: 'Bed temperature', heater: 'heater_bed', current: bed.target })) : null}
          {ch ? tile('Chamber', ch.temp, ch.target, ch.controllable ? () => setEditing({ title: 'Chamber temperature', heater: ch.name, current: ch.target }) : undefined) : null}
        </Row>
      </Card>
      <TempModal
        visible={!!editing}
        title={editing?.title ?? ''}
        current={editing?.current ?? 0}
        presets={[0, 40, 60, 80, 100]}
        onClose={() => setEditing(null)}
        onSubmit={(v) => editing && run('Set temperature', () => conn!.gcode(setHeater(editing.heater, v)))}
      />
    </>
  );
}

export default function Dashboard() {
  const { conn, snap } = usePrinter();
  const { run, busy } = useRun();
  const down = snap.phase !== 'connected';

  return (
    <Screen onRefresh={() => conn?.reconnect()} refreshing={snap.phase === 'connecting'}>
      {down ? (
        <Card title={snap.phase === 'connecting' ? 'Connecting…' : 'Printer unreachable'}>
          <Dim>{snap.error ?? 'Trying to reach the printer.'}</Dim>
          <Btn label="Retry now" onPress={() => conn?.reconnect()} />
          <Dim>Away from home? Check the remote address in Settings and your Tailscale connection.</Dim>
        </Card>
      ) : snap.klippyState !== 'ready' ? (
        <Card title={`Klipper: ${snap.klippyState}`}>
          <Dim>{snap.klippyMessage ?? 'The printer firmware is not ready.'}</Dim>
          <Row>
            <Btn label="Restart Klipper" style={{ flex: 1 }} busy={busy === 'Restart'} onPress={() => run('Restart', () => conn!.client!.restartKlipper())} />
            <Btn label="Firmware restart" style={{ flex: 1 }} busy={busy === 'Firmware restart'} onPress={() => run('Firmware restart', () => conn!.client!.firmwareRestart())} />
          </Row>
        </Card>
      ) : null}
      {snap.klippyState === 'ready' ? (
        <>
          <PrintCard />
          <LightCard />
          <ToolsCard />
          <BedCard />
          <Webcam />
        </>
      ) : null}
    </Screen>
  );
}
