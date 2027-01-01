import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { errorMessage } from '../../../lib/format';
import { discoverLights } from '../../../api/discovery';
import type { LightConfig, SlotConfig } from '../../../api/types';
import { PrinterForm } from '../../../components/PrinterForm';
import { confirm, useCapabilities, usePrinter } from '../../../store/PrinterContext';
import { applyScreenSlots, parseScreenSlots } from '../../../lib/zruScreen';
import { FILAMENTS, filamentHint, findFilament, findModel } from '../../../lib/library';
import { getApiKey, removePrinter, savePrinter } from '../../../store/printers';
import { slotLabel, useSlots } from '../../../store/slots';
import { Btn, Card, Chip, Dim, Field, Row, Screen, Txt, c } from '../../../ui/kit';

function LightSettings() {
  const { config, snap, conn } = usePrinter();
  const candidates = discoverLights(snap.objectList);
  const [light, setLight] = useState<LightConfig | undefined>(config.light);
  const [saved, setSaved] = useState(false);

  const persist = async (next: LightConfig | undefined) => {
    setLight(next);
    await savePrinter({ ...config, light: next }, await getApiKey(config.id));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <Card title="Chamber light" right={saved ? <Dim>saved ✓</Dim> : undefined}>
      <Dim>
        Pick the control your printer uses for the chamber light. These were found on the printer; if none look right, enter the G-code manually below.
      </Dim>
      <Row>
        {candidates.map((cand) => (
          <Chip
            key={cand.key}
            label={cand.label}
            active={light?.onGcode === cand.onGcode}
            onPress={() => {
              const { key: _k, ...cfg } = cand;
              void persist(cfg);
            }}
          />
        ))}
        {candidates.length === 0 ? <Dim>{snap.klippyState === 'ready' ? 'Nothing light-like found.' : 'Connect to the printer to scan.'}</Dim> : null}
      </Row>
      <Field label="Name shown in the app" value={light?.label ?? ''} onChangeText={(label) => setLight({ ...(light ?? { onGcode: '', offGcode: '' }), label })} placeholder="Chamber light" />
      <Field label="G-code to turn ON" value={light?.onGcode ?? ''} onChangeText={(onGcode) => setLight({ ...(light ?? { label: 'Chamber light', offGcode: '' }), onGcode })} autoCapitalize="characters" placeholder="SET_PIN PIN=caselight VALUE=1" />
      <Field label="G-code to turn OFF" value={light?.offGcode ?? ''} onChangeText={(offGcode) => setLight({ ...(light ?? { label: 'Chamber light', onGcode: '' }), offGcode })} autoCapitalize="characters" placeholder="SET_PIN PIN=caselight VALUE=0" />
      <Field
        label="Klipper object to read state from (optional)"
        value={light?.stateObject ?? ''}
        onChangeText={(stateObject) => setLight({ ...(light ?? { label: 'Chamber light', onGcode: '', offGcode: '' }), stateObject: stateObject || undefined })}
        placeholder="output_pin caselight"
      />
      <Row>
        <Btn label="Clear" kind="ghost" style={{ flex: 1 }} onPress={() => void persist(undefined)} />
        <Btn label="Save light" kind="primary" style={{ flex: 1 }} disabled={!light?.onGcode || !light?.offGcode} onPress={() => void persist({ ...light!, label: light!.label || 'Chamber light' })} />
      </Row>
      {light?.onGcode ? (
        <Row>
          <Btn label="Test ON" small style={{ flex: 1 }} onPress={() => conn?.gcode(light.onGcode).catch(() => {})} />
          <Btn label="Test OFF" small style={{ flex: 1 }} onPress={() => conn?.gcode(light.offGcode).catch(() => {})} />
        </Row>
      ) : null}
    </Card>
  );
}

function SlotSettings() {
  const { config, conn, snap } = usePrinter();
  const cap = useCapabilities();
  const { slots, save } = useSlots(conn, config.id, snap.tools.length || cap.toolCount || 1);
  const enclosed = findModel(config.modelId)?.enclosed;
  const [draft, setDraft] = useState<SlotConfig[]>(slots);
  useEffect(() => setDraft(slots), [slots]);
  const patch = (i: number, p: Partial<SlotConfig>) => setDraft((d) => d.map((s) => (s.index === i ? { ...s, ...p } : s)));
  const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ffffff', '#212121'];

  return (
    <Card title={cap.multiTool ? 'Filament in each toolhead' : 'Loaded filament'}>
      <Dim>The printer can't read what's loaded, so record it here. It's saved on the printer, so all your devices see the same labels.</Dim>
      {draft.map((s) => (
        <View key={s.index} style={{ gap: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt style={{ fontWeight: '700' }}>{cap.multiTool ? `T${s.index}` : 'Hotend'}  <Text style={{ color: c.dim, fontWeight: '400' }}>{slotLabel(s, s.index)}</Text></Txt>
            <Chip label={s.loaded ? 'Loaded' : 'Empty'} active={s.loaded} onPress={() => patch(s.index, { loaded: !s.loaded })} />
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Field label="Name" value={s.name} onChangeText={(name) => patch(s.index, { name })} placeholder="e.g. Prusament Galaxy" autoCapitalize="words" /></View>
            <View style={{ width: 90 }}><Field label="Material" value={s.material} onChangeText={(material) => patch(s.index, { material })} autoCapitalize="characters" /></View>
          </Row>
          <Row>
            {FILAMENTS.map((f) => (
              <Chip key={f.material} label={f.material} active={s.material.trim().toUpperCase() === f.material} onPress={() => patch(s.index, { material: f.material })} />
            ))}
          </Row>
          {findFilament(s.material) ? <Dim>{filamentHint(findFilament(s.material)!, enclosed)}</Dim> : null}
          <Row>
            {COLORS.map((col) => (
              <Chip key={col} label={col === s.color ? '✓' : ' '} color={col} active={col === s.color} onPress={() => patch(s.index, { color: col })} />
            ))}
          </Row>
        </View>
      ))}
      <Btn label="Save filament info" kind="primary" onPress={() => void save(draft)} />
      {cap.nativeToolMap ? (
        <Btn
          label="Import colours & materials from printer screen"
          onPress={async () => {
            try {
              const text = await conn!.client!.readFile('config', 'tmt1.ini');
              const screen = parseScreenSlots(text);
              if (!screen.length) return Alert.alert('Nothing found', 'The printer screen settings file has no filament section.');
              const { slots: next, changed } = applyScreenSlots(draft, screen);
              setDraft(next);
              await save(next);
              Alert.alert('Imported', changed ? `Updated ${changed} toolhead${changed === 1 ? '' : 's'} from the touchscreen.` : 'Already matches the touchscreen.');
            } catch (e) {
              Alert.alert('Could not read the screen settings', errorMessage(e));
            }
          }}
        />
      ) : null}
      {cap.nativeToolMap ? <Dim>One-way: the touchscreen does not pick up changes made here, so edit there too if you want both to match.</Dim> : null}
    </Card>
  );
}

export default function Settings() {
  const { config, snap } = usePrinter();
  const [key, setKey] = useState<string | undefined>();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    getApiKey(config.id).then((k) => {
      setKey(k);
      setReady(true);
    });
  }, [config.id]);

  return (
    <Screen>
      {snap.klippyState === 'ready' ? (
        <>
          <LightSettings />
          <SlotSettings />
        </>
      ) : null}
      {ready ? (
        <PrinterForm
          initial={config}
          initialKey={key}
          submitLabel="Save connection"
          onSubmit={async (cfg, k) => {
            await savePrinter(cfg, k);
          }}
        />
      ) : null}
      <Btn label="How to connect remotely" kind="ghost" onPress={() => router.push('/remote-access')} />
      <Btn
        label="Remove this printer"
        kind="danger"
        onPress={() =>
          confirm('Remove printer?', `${config.name} will be removed from this app. The printer itself is not changed.`, 'Remove', async () => {
            router.replace('/');
            await removePrinter(config.id);
          }, true)
        }
      />
    </Screen>
  );
}
