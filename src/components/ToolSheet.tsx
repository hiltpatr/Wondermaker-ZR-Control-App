import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import type { SlotConfig } from '../api/types';
import { FILAMENTS, filamentHint, findFilament } from '../lib/library';
import { Btn, Chip, Dim, Field, Row, ToggleRow, c } from '../ui/kit';
import { Sheet } from './TempModal';

const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ffffff', '#212121', '#9e9e9e', '#795548', '#00acc1', '#f06292'];
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Edit one toolhead: what filament is in it (material, colour, name, loaded) and its nozzle temperature.
 * Filament info is stored on the printer (Moonraker database) so every phone sees the same labels.
 */
export function ToolSheet({
  visible,
  onClose,
  title,
  slot,
  currentTarget,
  enclosed,
  onSaveSlot,
  onSetTemp,
  palette = COLORS,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  slot: SlotConfig;
  currentTarget: number;
  enclosed?: boolean;
  onSaveSlot: (next: SlotConfig) => void | Promise<void>;
  onSetTemp: (target: number) => void;
  /** Colour swatches to offer; the ZR Ultra S passes the touchscreen's own palette. */
  palette?: string[];
}) {
  const [draft, setDraft] = useState<SlotConfig>(slot);
  const [temp, setTemp] = useState(String(Math.round(currentTarget)));
  const [hex, setHex] = useState(slot.color);

  useEffect(() => {
    if (visible) {
      setDraft(slot);
      setHex(slot.color);
      setTemp(String(Math.round(currentTarget)));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const f = findFilament(draft.material);
  const tempValue = Math.max(0, Math.min(400, parseInt(temp, 10) || 0));
  const presets = f ? [0, f.nozzle[0], Math.round((f.nozzle[0] + f.nozzle[1]) / 2), f.nozzle[1]] : [0, 200, 220, 250];

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Text style={{ color: c.dim, fontSize: 12, fontWeight: '600' }}>Material</Text>
      <Row>
        {FILAMENTS.map((m) => (
          <Chip key={m.material} label={m.material} active={draft.material.trim().toUpperCase() === m.material} onPress={() => setDraft({ ...draft, material: m.material })} />
        ))}
      </Row>
      {f ? <Dim>{filamentHint(f, enclosed)}</Dim> : null}
      <Field label="Material (custom)" value={draft.material} onChangeText={(material) => setDraft({ ...draft, material })} autoCapitalize="characters" />
      <Field label="Name / brand" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="e.g. Prusament Galaxy" autoCapitalize="words" />

      <Text style={{ color: c.dim, fontSize: 12, fontWeight: '600' }}>Colour</Text>
      <Row>
        {palette.map((col) => (
          <Chip
            key={col}
            label={col.toLowerCase() === draft.color.toLowerCase() ? '✓' : ' '}
            color={col}
            active={col.toLowerCase() === draft.color.toLowerCase()}
            onPress={() => {
              setDraft({ ...draft, color: col });
              setHex(col);
            }}
          />
        ))}
      </Row>
      <Field
        label="Colour (hex, e.g. #1e88e5)"
        value={hex}
        autoCapitalize="none"
        onChangeText={(t) => {
          setHex(t);
          if (HEX.test(t.trim())) setDraft({ ...draft, color: t.trim() });
        }}
      />
      <ToggleRow label="Filament loaded" value={draft.loaded} onValueChange={(loaded) => setDraft({ ...draft, loaded })} />
      <Btn
        label="Save filament info"
        kind="primary"
        onPress={async () => {
          await onSaveSlot(draft);
        }}
      />

      <Text style={{ color: c.dim, fontSize: 12, fontWeight: '600', marginTop: 4 }}>Nozzle temperature</Text>
      <Row>
        {presets.map((p) => (
          <Chip key={p} label={p === 0 ? 'Off' : `${p}°`} active={String(p) === temp} onPress={() => setTemp(String(p))} />
        ))}
      </Row>
      <Field label="Target °C" value={temp} onChangeText={setTemp} keyboardType="number-pad" />
      <Row>
        <Btn label="Close" kind="ghost" style={{ flex: 1 }} onPress={onClose} />
        <Btn label={tempValue === 0 ? 'Turn heater off' : `Heat to ${tempValue}°`} style={{ flex: 1 }} onPress={() => onSetTemp(tempValue)} />
      </Row>
    </Sheet>
  );
}
