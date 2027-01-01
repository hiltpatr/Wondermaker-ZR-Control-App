import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { endpointUrl, MoonrakerClient } from '../api/moonraker';
import type { ConnectionMode, Endpoint, PrinterConfig } from '../api/types';
import { errorMessage } from '../lib/format';
import { findModel, modelLabel, PRINTER_MODELS } from '../lib/library';
import { newId } from '../store/printers';
import { Btn, Card, Chip, Dim, Field, Row, ToggleRow } from '../ui/kit';

const blank: Endpoint = { host: '', port: 80, https: false };

function EndpointFields({
  title,
  value,
  onChange,
  hostHint,
}: {
  title: string;
  value: Endpoint;
  onChange: (e: Endpoint) => void;
  hostHint: string;
}) {
  return (
    <>
      <Field label={`${title} address`} value={value.host} placeholder={hostHint} keyboardType="url" onChangeText={(host) => onChange({ ...value, host: host.trim() })} />
      <Field
        label="Port"
        value={String(value.port || '')}
        keyboardType="number-pad"
        hint="80 for the Fluidd web page (recommended), 7125 to reach Moonraker directly."
        onChangeText={(t) => onChange({ ...value, port: parseInt(t.replace(/\D/g, ''), 10) || 0 })}
      />
      <ToggleRow label="Use HTTPS" value={value.https} onValueChange={(https) => onChange({ ...value, https, port: https && value.port === 80 ? 443 : !https && value.port === 443 ? 80 : value.port })} />
    </>
  );
}

export function PrinterForm({
  initial,
  initialKey,
  submitLabel,
  onSubmit,
}: {
  initial?: PrinterConfig;
  initialKey?: string;
  submitLabel: string;
  onSubmit: (cfg: PrinterConfig, apiKey: string | undefined) => Promise<void> | void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [local, setLocal] = useState<Endpoint>(initial?.local ?? blank);
  const [remote, setRemote] = useState<Endpoint>(initial?.remote ?? blank);
  const [modelId, setModelId] = useState<string | undefined>(initial?.modelId);
  const [mode, setMode] = useState<ConnectionMode>(initial?.mode ?? 'auto');
  const [apiKey, setApiKey] = useState(initialKey ?? '');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  const build = (): PrinterConfig => ({
    ...(initial ?? {}),
    id: initial?.id ?? newId(),
    name: name.trim() || local.host || 'Printer',
    local: { ...local, port: local.port || (local.https ? 443 : 80) },
    remote: remote.host ? { ...remote, port: remote.port || (remote.https ? 443 : 80) } : undefined,
    mode: remote.host ? mode : 'local',
    modelId,
  });

  const test = async () => {
    setTesting(true);
    const lines: string[] = [];
    for (const [label, ep] of [['Local', local], ['Remote', remote]] as const) {
      if (!ep.host) continue;
      try {
        const info = await new MoonrakerClient(endpointUrl(ep), apiKey.trim() || undefined).serverInfo(6000);
        lines.push(`${label}: OK – Moonraker ${info.moonraker_version}, Klipper ${info.klippy_state}`);
      } catch (e) {
        lines.push(`${label}: ${errorMessage(e)}`);
      }
    }
    setTesting(false);
    Alert.alert('Connection test', lines.join('\n') || 'Enter an address first.');
  };

  const submit = async () => {
    if (!local.host && !remote.host) return Alert.alert('Address needed', 'Enter the printer\'s LAN address, a remote address, or both.');
    setSaving(true);
    try {
      await onSubmit(build(), apiKey.trim() || undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Card title="Printer">
        <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="ZR Ultra S" />
        <Text style={{ color: '#8b949e', fontSize: 12, fontWeight: '600' }}>Model (optional)</Text>
        <Row>
          {PRINTER_MODELS.map((m) => (
            <Chip
              key={m.id}
              label={modelLabel(m)}
              active={modelId === m.id}
              onPress={() => {
                const next = modelId === m.id ? undefined : m.id;
                setModelId(next);
                if (next && !name.trim()) setName(modelLabel(m));
              }}
            />
          ))}
        </Row>
        <Dim>
          {findModel(modelId)?.note ?? 'Only used for defaults before the printer connects. The app adapts to what the printer actually reports.'}
        </Dim>
      </Card>
      <Card title="Home network (LAN)">
        <EndpointFields title="LAN" value={local} onChange={setLocal} hostHint="192.168.1.50 or zr-ultra.local" />
      </Card>
      <Card title="Remote access (optional)">
        <Dim>Address that works away from home, e.g. the Tailscale name or 100.x address of your home subnet router.</Dim>
        <EndpointFields title="Remote" value={remote} onChange={setRemote} hostHint="printer.tail1234.ts.net or 100.101.102.103" />
        <Text style={{ color: '#8b949e', fontSize: 12, fontWeight: '600' }}>Connect via</Text>
        <Row>
          {(['auto', 'local', 'remote'] as const).map((m) => (
            <Chip key={m} label={m === 'auto' ? 'Auto (LAN first)' : m === 'local' ? 'LAN only' : 'Remote only'} active={mode === m} onPress={() => setMode(m)} />
          ))}
        </Row>
      </Card>
      <Card title="Authentication">
        <Field
          label="API key (only if Moonraker requires one)"
          value={apiKey}
          onChangeText={setApiKey}
          secureTextEntry
          placeholder="leave empty for trusted networks"
          hint="Stored in the device's secure keystore."
        />
      </Card>
      <Row>
        <Btn label="Test connection" onPress={test} busy={testing} style={{ flex: 1 }} />
        <Btn label={submitLabel} kind="primary" onPress={submit} busy={saving} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}
