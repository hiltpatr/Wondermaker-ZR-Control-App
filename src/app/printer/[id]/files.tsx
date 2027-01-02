import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from 'react-native';
import { isIdentity, type ToolMap } from '../../../api/gcodeRemap';
import { basename } from '../../../api/moonraker';
import { nativeMapKeys } from '../../../api/nativeToolMap';
import { canStartPrint, printInfo } from '../../../api/selectors';
import type { FileEntry, GcodeMetadata, SlotConfig } from '../../../api/types';
import { SafeBoundary } from '../../../components/SafeBoundary';
import { Sheet } from '../../../components/TempModal';
import { errorMessage, fmtBytes, fmtDate, fmtDuration } from '../../../lib/format';
import { autoMatch, fileTools, parseGcodeTail, type FileTool, type TailInfo, sameFamily } from '../../../lib/gcodeInfo';
import { rememberPrintMap } from '../../../lib/printMap';
import { REMAP_DIR, startPrint, uploadPicked } from '../../../lib/startPrint';
import { confirm, useCapabilities, usePrinter, useRun } from '../../../store/PrinterContext';
import { slotLabel, useSlots } from '../../../store/slots';
import { Btn, Card, Chip, Dim, Row, Screen, Txt, c } from '../../../ui/kit';
import { Alert } from 'react-native';
import { router } from 'expo-router';

function useMetadata(file: string) {
  const { conn } = usePrinter();
  const [meta, setMeta] = useState<GcodeMetadata | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    conn?.client?.metadata(file).then((m) => alive && setMeta(m)).catch(() => alive && setMeta(null));
    return () => {
      alive = false;
    };
  }, [conn, conn?.client, file]);
  return meta;
}

/** Colours and materials the sliced file declares, read from the end of the file (cached per file). */
const tailCache = new Map<string, TailInfo | null>();
function useTail(file: string | null) {
  const { conn } = usePrinter();
  const [tail, setTail] = useState<TailInfo | null | undefined>(file ? tailCache.get(file) : null);
  useEffect(() => {
    if (!file) return setTail(null);
    if (tailCache.has(file)) return setTail(tailCache.get(file));
    let alive = true;
    setTail(undefined);
    conn?.client
      ?.readFileTail('gcodes', file)
      .then((t) => {
        const p = parseGcodeTail(t);
        tailCache.set(file, p);
        if (alive) setTail(p);
      })
      .catch(() => alive && setTail(null));
    return () => {
      alive = false;
    };
  }, [conn, conn?.client, file]);
  return tail;
}

function thumbUrl(client: NonNullable<ReturnType<typeof usePrinter>['conn']>['client'], file: string, meta?: GcodeMetadata | null) {
  const t = meta?.thumbnails?.slice().sort((a, b) => b.width - a.width)[0];
  return t && client ? client.thumbnailUrl(file, t.relative_path) : undefined;
}

function FileRow({ file, onPress }: { file: FileEntry; onPress: () => void }) {
  const { conn } = usePrinter();
  const meta = useMetadata(file.path);
  const uri = thumbUrl(conn?.client ?? null, file.path, meta);
  const tools = meta?.referenced_tools;
  return (
    <Pressable onPress={onPress}>
      <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: c.raised, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {uri ? <Image source={{ uri }} style={{ width: 64, height: 64 }} /> : <Text style={{ fontSize: 26 }}>🧊</Text>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt numberOfLines={2}>{file.path}</Txt>
          <Dim>
            {fmtBytes(file.size)} · {fmtDate(file.modified)}
          </Dim>
          <Dim>
            {meta?.estimated_time ? fmtDuration(meta.estimated_time) : ''}
            {tools && tools.length > 1 ? `  ·  ${tools.length} colours` : ''}
            {meta?.filament_type ? `  ·  ${meta.filament_type}` : ''}
          </Dim>
        </View>
      </Card>
    </Pressable>
  );
}

function StartSheetBody({ file, onClose }: { file: string | null; onClose: () => void }) {
  const { conn, snap, config } = usePrinter();
  const cap = useCapabilities();
  const { slots } = useSlots(conn, config.id, snap.tools.length);
  const meta = useMetadata(file ?? '');
  const tail = useTail(file);
  const [map, setMap] = useState<ToolMap>({});
  const [step, setStep] = useState<string | null>(null);
  const info = printInfo(snap);
  const nativeKeys = nativeMapKeys(snap.status);

  const loading = meta === undefined || tail === undefined;
  const fileToolList: FileTool[] = useMemo(() => fileTools(meta, tail), [meta, tail]);
  const used = useMemo(() => fileToolList.map((t) => t.index), [fileToolList]);
  const toolIdx = snap.tools.map((t) => t.index);

  useEffect(() => {
    // Default: slicer tool N prints on toolhead N when that toolhead exists.
    const m: ToolMap = {};
    used.forEach((u, i) => (m[u] = toolIdx.includes(u) ? u : toolIdx[i % Math.max(toolIdx.length, 1)] ?? u));
    setMap(m);
  }, [file, loading, used.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const slotOf = (i: number): SlotConfig | undefined => slots.find((s) => s.index === i);
  const emptyPicks = used.filter((u) => slotOf(map[u])?.loaded === false);
  const targets = used.map((u) => map[u]);
  const duplicates = new Set(targets).size !== targets.length;
  const toolOf = (u: number) => fileToolList.find((t) => t.index === u);
  const mismatches = used.filter((u) => !sameFamily(toolOf(u)?.type, slotOf(map[u])?.material));
  const canStart = canStartPrint(info.state) && snap.klippyState === 'ready' && !step;

  const go = async () => {
    if (!file || !conn?.client) return;
    try {
      const r = await startPrint(conn.client, file, map, setStep, nativeKeys);
      onClose();
      if (r.nativeMapped) void rememberPrintMap(config.id, { file, map, keys: nativeKeys });
      if (r.nativeMapped) {
        Alert.alert('Print started', 'The printer\'s own toolhead mapping was set for this print (the same table the touchscreen uses). It resets when the print ends or is cancelled.');
      } else if (r.remapped) {
        Alert.alert(
          'Print started',
          r.inserted
            ? `A tool-select line was added to a copy saved in "${REMAP_DIR}". Your original file is unchanged.`
            : `Tool numbers were reassigned in a copy saved in "${REMAP_DIR}" (${r.changedLines} lines). Your original file is unchanged.`,
        );
      }
      router.navigate(`/printer/${config.id}`);
    } catch (e) {
      Alert.alert('Could not start print', errorMessage(e));
    } finally {
      setStep(null);
    }
  };

  return (
    <Sheet visible={!!file} onClose={() => !step && onClose()} title={file ? basename(file) : ''}>
      <Dim>
        {meta?.estimated_time ? `Estimated ${fmtDuration(meta.estimated_time)}` : 'No slicer metadata for this file'}
        {meta?.filament_weight_total ? ` · ${meta.filament_weight_total.toFixed(1)} g` : ''}
      </Dim>
      {!cap.multiTool ? (
        used.length > 1 ? (
          <Text style={{ color: c.warn }}>
            This file uses {used.length} tools but this printer has one toolhead, so everything will print with it.
          </Text>
        ) : null
      ) : (
      <Card title={used.length > 1 ? 'Filament → toolhead' : 'Print with toolhead'} right={loading ? <Dim>Reading colours…</Dim> : used.length > 1 ? <Btn small label="Auto-match" onPress={() => setMap(autoMatch(fileToolList, slots, toolIdx))} /> : undefined}>
        {used.map((u) => (
          <View key={u} style={{ gap: 6 }}>
            <Row>
              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: toolOf(u)?.color ?? c.dim, borderWidth: 1, borderColor: c.dim }} />
              <Txt>
                {used.length > 1 ? `Colour ${u + 1}` : 'Whole print'}
                {toolOf(u)?.type ? ` · ${toolOf(u)!.type}` : ''}
              </Txt>
            </Row>
            <Row>
              {snap.tools.map((t) => {
                const sl = slotOf(t.index);
                return (
                  <Chip
                    key={t.index}
                    label={`T${t.index}${sl?.loaded === false ? ' (empty)' : sl && (sl.name || sl.material) ? ` · ${slotLabel(sl, t.index)}` : ''}`}
                    color={sl?.loaded === false ? undefined : sl?.color}
                    active={map[u] === t.index}
                    onPress={() => setMap((m) => ({ ...m, [u]: t.index }))}
                  />
                );
              })}
            </Row>
          </View>
        ))}
      </Card>
      )}
      {emptyPicks.length > 0 ? <Text style={{ color: c.warn }}>A selected toolhead is marked empty. Load filament or choose another.</Text> : null}
      {mismatches.length > 0 ? (
        <Text style={{ color: c.warn }}>
          {mismatches.map((u) => `Colour ${u + 1} is ${toolOf(u)?.type} but T${map[u]} holds ${slotOf(map[u])?.material}`).join('. ')}.
        </Text>
      ) : null}
      {duplicates && used.length > 1 ? <Text style={{ color: c.warn }}>Two colours are assigned to the same toolhead.</Text> : null}
      {!isIdentity(map) && nativeKeys.length === 0 ? <Dim>A modified copy of this file will be created with the new tool numbers; the original stays untouched.</Dim> : null}
      {!canStartPrint(info.state) ? <Text style={{ color: c.warn }}>The printer is busy ({info.state}).</Text> : null}
      <Row>
        <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} disabled={!!step} onPress={onClose} />
        <Btn
          label={step ?? 'Start print'}
          kind="primary"
          style={{ flex: 2 }}
          disabled={!canStart}
          busy={!!step}
          onPress={() =>
            emptyPicks.length
              ? confirm('Toolhead marked empty', 'Start anyway?', 'Start', go)
              : go()
          }
        />
      </Row>
      {step ? <ActivityIndicator color={c.accent} /> : null}
    </Sheet>
  );
}

function StartSheet(props: { file: string | null; onClose: () => void }) {
  // Keyed by file so an error for one file doesn't stick to the next.
  return (
    <SafeBoundary key={props.file ?? ''} what="The print sheet">
      <StartSheetBody {...props} />
    </SafeBoundary>
  );
}

export default function Files() {
  const { conn, snap, config } = usePrinter();
  const { run, busy } = useRun();
  const [files, setFiles] = useState<FileEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!conn?.client) return;
    try {
      const list = await conn.client.listFiles('gcodes');
      setFiles(list.filter((f) => /\.(gcode|gco|g)$/i.test(f.path)).sort((a, b) => b.modified - a.modified));
      setErr(null);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [conn, conn?.client]);

  useEffect(() => {
    void load();
    return conn?.onFilesChanged(() => void load());
  }, [load, conn, snap.phase]);

  const upload = () =>
    run('Upload', async () => {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (r.canceled || !r.assets?.[0] || !conn?.client) return;
      const a = r.assets[0];
      if (!/\.(gcode|gco|g)$/i.test(a.name)) throw new Error('Choose a .gcode file.');
      await uploadPicked(conn.client, a.uri, a.name);
      await load();
    });

  return (
    <Screen scroll={false}>
      <Row style={{ marginBottom: 8 }}>
        <Btn label="Upload G-code from phone" style={{ flex: 1 }} busy={busy === 'Upload'} onPress={upload} />
        <Btn label="Refresh" kind="ghost" onPress={() => void load()} />
      </Row>
      {err ? <Dim>{err}</Dim> : null}
      {files === null && !err ? <ActivityIndicator color={c.accent} /> : null}
      <FlatList
        data={files ?? []}
        keyExtractor={(f) => f.path}
        contentContainerStyle={{ gap: 10, paddingBottom: 40 }}
        ListEmptyComponent={files ? <Dim>No G-code files on this printer yet. Upload one, or send it from your slicer.</Dim> : undefined}
        renderItem={({ item }) => <FileRow file={item} onPress={() => setSelected(item.path)} />}
      />
      <StartSheet file={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}
