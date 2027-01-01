import * as FileSystem from 'expo-file-system/legacy';
import type { MoonrakerClient } from '../api/moonraker';
import { basename, dirname } from '../api/moonraker';
import { isIdentity, remapGcode, type ToolMap } from '../api/gcodeRemap';
import { nativeToolMapScript } from '../api/nativeToolMap';

export const REMAP_DIR = 'app_remapped';

export interface StartResult {
  startedFile: string;
  remapped: boolean;
  changedLines: number;
  inserted: boolean;
  /** The printer's own mapping table was set (no file copy made). */
  nativeMapped?: boolean;
}

/**
 * Start a print, optionally routing slicer tools to different physical toolheads.
 * When the mapping isn't the identity we rewrite the tool commands in a copy of the file
 * (the original is never touched), upload that copy, and start it.
 */
export async function startPrint(
  client: MoonrakerClient,
  file: string,
  map: ToolMap,
  onStep: (s: string) => void = () => {},
  /** Slicer tools the printer's own mapping table covers (see nativeToolMap.ts). Empty/undefined = rewrite G-code instead. */
  nativeKeys: number[] = [],
): Promise<StartResult> {
  if (nativeKeys.length > 0) {
    onStep('Setting toolhead mapping…');
    await client.gcode(nativeToolMapScript(map, nativeKeys));
    onStep('Starting print…');
    await client.printStart(file);
    return { startedFile: file, remapped: false, changedLines: 0, inserted: false, nativeMapped: !isIdentity(map) };
  }
  if (isIdentity(map)) {
    onStep('Starting print…');
    await client.printStart(file);
    return { startedFile: file, remapped: false, changedLines: 0, inserted: false };
  }

  onStep('Downloading G-code…');
  const text = await client.readFile('gcodes', file);

  onStep('Assigning toolheads…');
  const result = remapGcode(text, map);

  const tag = Object.keys(map)
    .sort()
    .map((k) => `${k}to${map[Number(k)]}`)
    .join('_');
  const base = basename(file).replace(/\.(gcode|gco|g)$/i, '');
  const name = `${base}__${tag}.gcode`;

  onStep('Uploading modified copy…');
  const cacheUri = `${FileSystem.cacheDirectory}${Date.now()}-${name.replace(/[^\w.\-]/g, '_')}`;
  await FileSystem.writeAsStringAsync(cacheUri, result.text);
  try {
    await client.uploadFile('gcodes', REMAP_DIR, { kind: 'uri', uri: cacheUri, name, type: 'text/plain' });
  } finally {
    FileSystem.deleteAsync(cacheUri, { idempotent: true }).catch(() => {});
  }

  onStep('Starting print…');
  const startedFile = `${REMAP_DIR}/${name}`;
  await client.printStart(startedFile);
  return { startedFile, remapped: true, changedLines: result.changedLines, inserted: result.inserted };
}

export async function uploadPicked(client: MoonrakerClient, uri: string, name: string, dir = '') {
  return client.uploadFile('gcodes', dir || dirname(name), { kind: 'uri', uri, name: basename(name), type: 'application/octet-stream' });
}

/** Save edited config text via a temp file (multipart upload needs a file part). */
export async function saveConfigText(client: MoonrakerClient, path: string, text: string) {
  const cacheUri = `${FileSystem.cacheDirectory}${Date.now()}-${basename(path).replace(/[^\w.\-]/g, '_')}`;
  await FileSystem.writeAsStringAsync(cacheUri, text);
  try {
    await client.uploadFile('config', dirname(path), { kind: 'uri', uri: cacheUri, name: basename(path), type: 'text/plain' });
  } finally {
    FileSystem.deleteAsync(cacheUri, { idempotent: true }).catch(() => {});
  }
}
