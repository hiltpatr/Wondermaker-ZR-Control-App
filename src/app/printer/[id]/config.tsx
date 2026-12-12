import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import type { FileEntry } from '../../../api/types';
import { errorMessage, fmtBytes } from '../../../lib/format';
import { saveConfigText } from '../../../lib/startPrint';
import { confirm, usePrinter, useRun } from '../../../store/PrinterContext';
import { Btn, Card, Dim, Field, Row, Screen, Txt, c } from '../../../ui/kit';

const EDITABLE = /\.(cfg|conf|json|txt|md)$/i;

export default function ConfigEditor() {
  const { conn, snap } = usePrinter();
  const { run, busy } = useRun();
  const [files, setFiles] = useState<FileEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [original, setOriginal] = useState('');

  const load = useCallback(async () => {
    if (!conn?.client) return;
    try {
      const list = await conn.client.listFiles('config');
      setFiles(list.filter((f) => EDITABLE.test(f.path) && !f.path.startsWith('.')).sort((a, b) => a.path.localeCompare(b.path)));
      setErr(null);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [conn, conn?.client]);

  useEffect(() => {
    void load();
  }, [load, snap.phase]);

  const openFile = (path: string) =>
    run('Open file', async () => {
      const t = await conn!.client!.readFile('config', path);
      setOriginal(t);
      setText(t);
      setOpen(path);
    });

  const save = async (restart: 'none' | 'klipper' | 'moonraker') => {
    const client = conn!.client!;
    const printing = snap.status['print_stats']?.state === 'printing';
    if (restart !== 'none' && printing) throw new Error('A print is running. Save without restarting, and restart after the print.');
    // Timestamped backup next to the original, so a bad edit is recoverable from Fluidd.
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    try {
      await client.copyFile(`config/${open}`, `config/${open}.app-backup-${stamp}`);
    } catch {
      /* file may be new; continue */
    }
    await saveConfigText(client, open!, text);
    setOriginal(text);
    if (restart === 'klipper') await client.restartKlipper();
    if (restart === 'moonraker') await client.restartMoonraker();
  };

  if (open) {
    const dirty = text !== original;
    const isMoonraker = /moonraker\.conf$/i.test(open);
    return (
      <Screen>
        <Card title={open} right={dirty ? <Dim>unsaved</Dim> : undefined}>
          <Field label="" value={text} onChangeText={setText} multiline style={{ fontFamily: 'monospace', fontSize: 12, minHeight: 420 }} />
          <Dim>A backup copy (.app-backup-…) is saved next to the file before every save.</Dim>
          <Row>
            <Btn label="Close" kind="ghost" style={{ flex: 1 }} onPress={() => (dirty ? confirm('Discard changes?', 'Your edits will be lost.', 'Discard', () => setOpen(null), true) : setOpen(null))} />
            <Btn label="Save" style={{ flex: 1 }} disabled={!dirty} busy={busy === 'Save'} onPress={() => run('Save', () => save('none'))} />
          </Row>
          <Btn
            label={isMoonraker ? 'Save & restart Moonraker' : 'Save & restart Klipper'}
            kind="primary"
            busy={busy === 'Save & restart'}
            onPress={() =>
              confirm('Save and restart?', 'The printer firmware will reload with the new configuration.', 'Save & restart', () =>
                run('Save & restart', () => save(isMoonraker ? 'moonraker' : 'klipper')),
              )
            }
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={() => void load()}>
      <Dim>Edit the printer's Klipper and Moonraker configuration, the same files you see in Fluidd's Configuration tab. Changes to a vendor-tuned printer.cfg can stop the printer working, so edit carefully.</Dim>
      {err ? <Dim>{err}</Dim> : null}
      {files === null && !err ? <ActivityIndicator color={c.accent} /> : null}
      {files?.map((f) => (
        <Pressable key={f.path} onPress={() => openFile(f.path)}>
          <Card style={{ paddingVertical: 12 }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <Txt numberOfLines={1} style={{ flex: 1 }}>{f.path}</Txt>
              <Dim>{fmtBytes(f.size)}</Dim>
            </Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
