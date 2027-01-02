import { Link, router, Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { lightIsOn } from '../api/discovery';
import { printInfo } from '../api/selectors';
import type { PrinterConfig } from '../api/types';
import { fmtDuration, fmtTemp, stateLabel } from '../lib/format';
import { useRun } from '../store/PrinterContext';
import { movePrinter, startConnection, useConnection, usePrinters } from '../store/printers';
import { Bar, Btn, Card, Dim, Pill, Row, Screen, Txt, c } from '../ui/kit';

function PrinterCard({ config, editing, isFirst, isLast }: { config: PrinterConfig; editing?: boolean; isFirst?: boolean; isLast?: boolean }) {
  const { conn, snap } = useConnection(config.id);
  const { run, busy } = useRun();
  const info = printInfo(snap);
  const online = snap.phase === 'connected';
  const ready = online && snap.klippyState === 'ready';
  const active = snap.tools.find((t) => t.index === snap.activeTool);
  const nozzle = active ? snap.status[active.extruder] : snap.status['extruder'];
  const bed = snap.status['heater_bed'];
  const light = config.light;
  const lightOn = lightIsOn(light, snap.status);

  const tone = !online ? 'bad' : !ready ? 'warn' : info.state === 'printing' ? 'accent' : info.state === 'error' ? 'bad' : 'good';
  const label = snap.phase === 'connecting' ? 'Connecting…' : !online ? 'Offline' : !ready ? stateLabel(snap.klippyState) : stateLabel(info.state);

  return (
    <Pressable onPress={() => !editing && router.push(`/printer/${config.id}`)}>
      <Card
        title={config.name}
        right={
          editing ? (
            <Row>
              <Btn small label="▲" disabled={isFirst} onPress={() => void movePrinter(config.id, -1)} />
              <Btn small label="▼" disabled={isLast} onPress={() => void movePrinter(config.id, 1)} />
            </Row>
          ) : (
            <Pill label={label} tone={tone} />
          )
        }
      >
        {ready && info.state === 'printing' || ready && info.state === 'paused' ? (
          <>
            <Txt numberOfLines={1}>{info.filename}</Txt>
            <Bar value={info.progress} />
            <Dim>{Math.round(info.progress * 100)}% · {fmtDuration(info.remaining)} left</Dim>
          </>
        ) : null}
        {ready ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Dim>Nozzle {fmtTemp(nozzle?.temperature)}{nozzle?.target ? ` → ${nozzle.target}°` : ''}</Dim>
            <Dim>Bed {fmtTemp(bed?.temperature)}{bed?.target ? ` → ${bed.target}°` : ''}</Dim>
            {snap.via ? <Dim>{snap.via === 'remote' ? 'via remote' : 'LAN'}</Dim> : null}
          </Row>
        ) : !online ? (
          <Dim>{snap.error ?? 'Not connected'}</Dim>
        ) : (
          <Dim>{snap.klippyMessage ?? 'Klipper is not ready.'}</Dim>
        )}
        {ready && light && !editing ? (
          <Btn
            small
            busy={busy === 'Light'}
            label={lightOn ? 'Chamber light: ON' : 'Chamber light: OFF'}
            onPress={() => run('Light', () => conn!.gcode(lightOn ? light.offGcode : light.onGcode))}
          />
        ) : null}
      </Card>
    </Pressable>
  );
}

export default function Home() {
  const { loaded, printers } = usePrinters();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    printers.forEach((p) => void startConnection(p.id));
  }, [printers]);

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: () =>
            printers.length > 1 ? (
              <Pressable onPress={() => setEditing((e) => !e)} hitSlop={10}>
                <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>{editing ? 'Done' : 'Reorder'}</Text>
              </Pressable>
            ) : null,
        }}
      />
      {!loaded ? null : printers.length === 0 ? (
        <Card title="Welcome">
          <Txt>Add your first printer to get started. You'll need its IP address (the same one you use to open Fluidd).</Txt>
          <Btn label="Add a printer" kind="primary" onPress={() => router.push('/add-printer')} />
        </Card>
      ) : (
        <>
          {editing ? <Dim>Use the arrows to change the order. Tap Done when finished.</Dim> : null}
          {printers.map((p, i) => (
            <PrinterCard key={p.id} config={p} editing={editing} isFirst={i === 0} isLast={i === printers.length - 1} />
          ))}
          {!editing ? <Btn label="+ Add another printer" onPress={() => router.push('/add-printer')} /> : null}
        </>
      )}
 <View style={{ alignItems: 'center', marginTop: 8, gap: 10 }}>
        <Link href="/notifications" style={{ color: c.accent }}>
          <Text>Notifications</Text>
        </Link>
        <Link href="/remote-access" style={{ color: c.accent }}>
          <Text>How do I connect when I'm away from home?</Text>
        </Link>
      </View>
    </Screen>
  );
}
