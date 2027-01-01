import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { flowFactor, home, jog, partFan, speedFactor, type Axis } from '../../../api/commands';
import { listMacros } from '../../../api/discovery';
import { confirm, useCapabilities, usePrinter, useRun } from '../../../store/PrinterContext';
import { useLight } from '../../../store/useLight';
import { Btn, Card, Chip, Dim, Field, Row, Screen, Txt, c } from '../../../ui/kit';

const STEPS = [0.1, 1, 10, 50];

function LightControl() {
  const { light, on, busy, ready, stateKnown, toggle, set } = useLight();
  const cap = useCapabilities();
  if (!light && !cap.light) return null;
  if (!light) {
    return (
      <Card title="Chamber light">
        <Dim>No light configured yet. Open Settings → Chamber light to set one up.</Dim>
      </Card>
    );
  }
  return (
    <Card title="Chamber light" right={<Dim>{stateKnown ? (on ? 'On' : 'Off') : 'State unknown'}</Dim>}>
      <Btn
        label={on ? `${light.label}: ON  (tap to turn off)` : `${light.label}: OFF  (tap to turn on)`}
        kind={on ? 'primary' : 'default'}
        busy={busy}
        disabled={!ready}
        onPress={toggle}
      />
      {!stateKnown ? (
        <Row>
          <Btn label="Turn on" small style={{ flex: 1 }} disabled={!ready || busy} onPress={() => set(true)} />
          <Btn label="Turn off" small style={{ flex: 1 }} disabled={!ready || busy} onPress={() => set(false)} />
        </Row>
      ) : null}
    </Card>
  );
}

function Motion() {
  const { conn, snap } = usePrinter();
  const { run } = useRun();
  const [step, setStep] = useState(10);
  const pos: number[] = snap.status['toolhead']?.position ?? [];
  const homed: string = snap.status['toolhead']?.homed_axes ?? '';
  const go = (axis: Axis, sign: 1 | -1) => run('Move', () => conn!.gcode(jog(axis, sign * step, axis === 'Z' ? 600 : 6000, snap.status)));
  const pad = (label: string, onPress: () => void) => <Btn label={label} onPress={onPress} style={{ flex: 1 }} />;
  return (
    <Card title="Motion" right={<Dim>Homed: {homed.toUpperCase() || 'none'}</Dim>}>
      <Dim>
        X {pos[0]?.toFixed(1) ?? '–'}  Y {pos[1]?.toFixed(1) ?? '–'}  Z {pos[2]?.toFixed(2) ?? '–'}
      </Dim>
      <Row>
        <Btn label="Home all" kind="primary" style={{ flex: 2 }} onPress={() => run('Home', () => conn!.gcode(home()))} />
        <Btn label="X" style={{ flex: 1 }} onPress={() => run('Home X', () => conn!.gcode(home(['X'])))} />
        <Btn label="Y" style={{ flex: 1 }} onPress={() => run('Home Y', () => conn!.gcode(home(['Y'])))} />
        <Btn label="Z" style={{ flex: 1 }} onPress={() => run('Home Z', () => conn!.gcode(home(['Z'])))} />
      </Row>
      <Row>
        {STEPS.map((st) => (
          <Chip key={st} label={`${st} mm`} active={step === st} onPress={() => setStep(st)} />
        ))}
      </Row>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 3, gap: 8 }}>
          <Row style={{ flexWrap: 'nowrap' }}>{pad('Y+', () => go('Y', 1))}</Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            {pad('X−', () => go('X', -1))}
            {pad('X+', () => go('X', 1))}
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>{pad('Y−', () => go('Y', -1))}</Row>
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          {pad('Z+', () => go('Z', 1))}
          {pad('Z−', () => go('Z', -1))}
        </View>
      </View>
      <Btn label="Motors off" kind="ghost" small onPress={() => run('Motors off', () => conn!.gcode('M84'))} />
    </Card>
  );
}

function Tuning() {
  const { conn, snap } = usePrinter();
  const { run } = useRun();
  const cap = useCapabilities();
  const speed = Math.round((snap.status['gcode_move']?.speed_factor ?? 1) * 100);
  const flow = Math.round((snap.status['gcode_move']?.extrude_factor ?? 1) * 100);
  const fan = Math.round((snap.status['fan']?.speed ?? 0) * 100);
  const stepper = (label: string, value: number, set: (v: number) => string) => (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <Txt style={{ width: 70 }}>{label}</Txt>
      <Btn small label="−10" onPress={() => run(label, () => conn!.gcode(set(value - 10)))} />
      <Txt style={{ fontWeight: '700', minWidth: 52, textAlign: 'center' }}>{value}%</Txt>
      <Btn small label="+10" onPress={() => run(label, () => conn!.gcode(set(value + 10)))} />
    </Row>
  );
  return (
    <Card title="Speed, flow & fan">
      {stepper('Speed', speed, speedFactor)}
      {stepper('Flow', flow, flowFactor)}
      {cap.partFan ? (
        <>
          <Dim>Part fan: {fan}%</Dim>
          <Row>
            {[0, 25, 50, 75, 100].map((p) => (
              <Chip key={p} label={p === 0 ? 'Off' : `${p}%`} active={Math.abs(fan - p) < 4} onPress={() => run('Fan', () => conn!.gcode(partFan(p)))} />
            ))}
          </Row>
        </>
      ) : null}
    </Card>
  );
}

function Macros() {
  const { conn, snap } = usePrinter();
  const { run } = useRun();
  const macros = listMacros(snap.objectList);
  if (!macros.length) return null;
  return (
    <Card title={`Macros (${macros.length})`}>
      <Row>
        {macros.map((m) => (
          <Chip
            key={m}
            label={m}
            onPress={() => confirm(`Run ${m}?`, 'This sends the macro to the printer now.', 'Run', () => run(m, () => conn!.gcode(m)))}
          />
        ))}
      </Row>
    </Card>
  );
}

function Console() {
  const { conn } = usePrinter();
  const { run } = useRun();
  const [lines, setLines] = useState<string[]>([]);
  const [cmd, setCmd] = useState('');
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    let alive = true;
    conn?.client?.gcodeStore(60).then((r) => alive && setLines(r.gcode_store.map((g) => g.message))).catch(() => {});
    const off = conn?.onGcodeResponse((l) => setLines((p) => [...p.slice(-199), l]));
    return () => {
      alive = false;
      off?.();
    };
  }, [conn, conn?.client]);

  return (
    <Card title="Console">
      <ScrollView ref={scroller} style={{ height: 180, backgroundColor: '#010409', borderRadius: 8, padding: 8 }} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
        {lines.map((l, i) => (
          <Text key={i} style={{ color: l.startsWith('!!') ? c.bad : '#9fb3c8', fontFamily: 'monospace', fontSize: 11 }}>
            {l}
          </Text>
        ))}
      </ScrollView>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Field label="G-code" value={cmd} onChangeText={setCmd} autoCapitalize="characters" placeholder="M115" />
        </View>
        <Btn
          label="Send"
          kind="primary"
          style={{ marginTop: 18 }}
          onPress={async () => {
            const text = cmd.trim();
            if (!text) return;
            setLines((p) => [...p, `> ${text}`]);
            setCmd('');
            await run('G-code', () => conn!.gcode(text));
          }}
        />
      </Row>
    </Card>
  );
}

export default function Control() {
  const { conn, snap } = usePrinter();
  const { run } = useRun();
  if (snap.klippyState !== 'ready') {
    return (
      <Screen>
        <Dim>Controls are available once Klipper is ready (see Dashboard).</Dim>
      </Screen>
    );
  }
  return (
    <Screen>
      <LightControl />
      <Motion />
      <Tuning />
      <Macros />
      <Console />
      <Card title="Firmware">
        <Row>
          <Btn label="Restart Klipper" style={{ flex: 1 }} onPress={() => confirm('Restart Klipper?', 'Reloads the configuration. Not allowed while printing.', 'Restart', () => run('Restart', () => conn!.client!.restartKlipper()))} />
          <Btn label="Firmware restart" style={{ flex: 1 }} onPress={() => confirm('Firmware restart?', 'Restarts Klipper and the printer MCUs.', 'Restart', () => run('Firmware restart', () => conn!.client!.firmwareRestart()))} />
        </Row>
        <Btn label="EMERGENCY STOP" kind="danger" onPress={() => confirm('Emergency stop?', 'Halts everything immediately. A firmware restart is needed afterwards.', 'STOP', () => run('Emergency stop', () => conn!.client!.emergencyStop()), true)} />
      </Card>
    </Screen>
  );
}
