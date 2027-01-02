import type { Endpoint, FileEntry, GcodeMetadata, Webcam } from './types';

export class MoonrakerError extends Error {
  constructor(
    message: string,
    public code?: number,
    public status?: number,
  ) {
    super(message);
    this.name = 'MoonrakerError';
  }
}

export function endpointUrl(ep: Endpoint, scheme: 'http' | 'ws' = 'http'): string {
  const proto = scheme === 'http' ? (ep.https ? 'https' : 'http') : ep.https ? 'wss' : 'ws';
  const defaultPort = ep.https ? 443 : 80;
  const host = ep.host.includes(':') && !ep.host.startsWith('[') ? `[${ep.host}]` : ep.host;
  const port = ep.port && ep.port !== defaultPort ? `:${ep.port}` : '';
  return `${proto}://${host}${port}`;
}

export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Something that can be attached to a multipart upload on both Node and React Native. */
export type UploadSource =
  | { kind: 'blob'; blob: Blob; name: string }
  | { kind: 'uri'; uri: string; name: string; type?: string };

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  json?: unknown;
  form?: FormData;
  timeoutMs?: number;
  as?: 'json' | 'text';
  headers?: Record<string, string>;
}

/** Thin typed wrapper over Moonraker's HTTP API (the same API Fluidd uses). */
/** Pause, resume and cancel run macros (park, reheat, change tool) that can take a minute or more before Moonraker answers. */
const LONG_PRINT_CMD_MS = 180000;

export class MoonrakerClient {
  constructor(
    public readonly baseUrl: string,
    private readonly apiKey?: string,
  ) {}

  async request<T = any>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    opts: RequestOptions = {},
  ): Promise<T> {
    const qs = opts.query
      ? Object.entries(opts.query)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    const url = `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`;
    const headers: Record<string, string> = {};
    if (this.apiKey) headers['X-Api-Key'] = this.apiKey;
    if (opts.headers) Object.assign(headers, opts.headers);
    let body: any;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    } else if (opts.form) {
      body = opts.form;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
    let res: Response;
    try {
      res = await fetch(url, { method, headers, body, signal: ctrl.signal });
    } catch (e: any) {
      // React Native's fetch reports an abort as "Fetch request has been canceled" without the AbortError name.
      if (e?.name === 'AbortError' || ctrl.signal.aborted || /cancell?ed|aborted/i.test(String(e?.message))) throw new MoonrakerError('Request timed out');
      throw new MoonrakerError(e?.message ?? 'Network request failed');
    } finally {
      clearTimeout(timer);
    }

    if (opts.as === 'text') {
      const text = await res.text();
      if (!res.ok) throw new MoonrakerError(`${res.status} ${res.statusText}`, undefined, res.status);
      return text as unknown as T;
    }

    let data: any = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON body */
    }
    if (!res.ok) {
      const msg = data?.error?.message ?? `${res.status} ${res.statusText}`;
      throw new MoonrakerError(msg, data?.error?.code, res.status);
    }
    return (data && 'result' in data ? data.result : data) as T;
  }

  // ---- server ----
  serverInfo(timeoutMs = 5000) {
    return this.request<{
      klippy_state: string;
      klippy_connected: boolean;
      moonraker_version: string;
      api_version_string?: string;
      components: string[];
    }>('GET', '/server/info', { timeoutMs });
  }

  async oneshotToken(): Promise<string> {
    return this.request<string>('GET', '/access/oneshot_token');
  }

  // ---- printer ----
  gcode(script: string, timeoutMs = 600000) {
    return this.request<string>('POST', '/printer/gcode/script', { json: { script }, timeoutMs });
  }
  printStart(filename: string) {
    return this.request('POST', '/printer/print/start', { query: { filename } });
  }
  printPause() {
    return this.request('POST', '/printer/print/pause', { timeoutMs: LONG_PRINT_CMD_MS });
  }
  printResume() {
    return this.request('POST', '/printer/print/resume', { timeoutMs: LONG_PRINT_CMD_MS });
  }
  printCancel() {
    return this.request('POST', '/printer/print/cancel', { timeoutMs: LONG_PRINT_CMD_MS });
  }
  emergencyStop() {
    return this.request('POST', '/printer/emergency_stop');
  }
  restartKlipper() {
    return this.request('POST', '/printer/restart');
  }
  firmwareRestart() {
    return this.request('POST', '/printer/firmware_restart');
  }
  restartMoonraker() {
    return this.request('POST', '/server/restart');
  }

  // ---- files ----
  listFiles(root: 'gcodes' | 'config' = 'gcodes') {
    return this.request<FileEntry[]>('GET', '/server/files/list', { query: { root } });
  }
  async metadata(filename: string): Promise<GcodeMetadata | null> {
    try {
      return await this.request<GcodeMetadata>('GET', '/server/files/metadata', { query: { filename } });
    } catch (e) {
      if (e instanceof MoonrakerError && e.status === 404) return null;
      throw e;
    }
  }
  readFile(root: string, path: string, timeoutMs = 120000) {
    return this.request<string>('GET', `/server/files/${root}/${encodePath(path)}`, {
      as: 'text',
      timeoutMs,
    });
  }
  /** The last `bytes` of a file (slicers put their settings comments at the end). Falls back to slicing if the server sends it all. */
  async readFileTail(root: string, path: string, bytes = 262144, timeoutMs = 60000): Promise<string> {
    const text = await this.request<string>('GET', `/server/files/${root}/${encodePath(path)}`, {
      as: 'text',
      timeoutMs,
      headers: { Range: `bytes=-${bytes}` },
    });
    return text.length > bytes * 2 ? text.slice(-bytes) : text;
  }
  thumbnailUrl(gcodePath: string, relative: string): string {
    const dir = dirname(gcodePath);
    return `${this.baseUrl}/server/files/gcodes/${encodePath(dir ? `${dir}/${relative}` : relative)}`;
  }
  deleteFile(root: string, path: string) {
    return this.request('DELETE', `/server/files/${root}/${encodePath(path)}`);
  }
  copyFile(source: string, dest: string) {
    return this.request('POST', '/server/files/copy', { json: { source, dest } });
  }
  /** Upload a file. `path` is the sub-directory inside the root ('' for the root itself). */
  uploadFile(root: 'gcodes' | 'config', path: string, src: UploadSource, timeoutMs = 600000) {
    const form = new FormData();
    form.append('root', root);
    if (path) form.append('path', path);
    if (src.kind === 'blob') {
      form.append('file', src.blob, src.name);
    } else {
      // React Native's FormData takes {uri, name, type} objects as file parts.
      form.append('file', { uri: src.uri, name: src.name, type: src.type ?? 'application/octet-stream' } as any);
    }
    return this.request<{ item: { path: string; root: string }; print_started?: boolean }>(
      'POST',
      '/server/files/upload',
      { form, timeoutMs },
    );
  }

  // ---- misc ----
  async webcams(): Promise<Webcam[]> {
    try {
      const r = await this.request<{ webcams: Webcam[] }>('GET', '/server/webcams/list');
      return r.webcams.filter((w) => w.enabled);
    } catch {
      return [];
    }
  }
  gcodeStore(count = 100) {
    return this.request<{ gcode_store: { message: string; time: number; type: 'command' | 'response' }[] }>(
      'GET',
      '/server/gcode_store',
      { query: { count } },
    );
  }
  async dbGet<T>(namespace: string, key: string): Promise<T | null> {
    try {
      const r = await this.request<{ value: T }>('GET', '/server/database/item', { query: { namespace, key } });
      return r.value;
    } catch (e) {
      if (e instanceof MoonrakerError && (e.status === 404 || e.status === 400)) return null;
      throw e;
    }
  }
  dbSet(namespace: string, key: string, value: unknown) {
    return this.request('POST', '/server/database/item', { json: { namespace, key, value } });
  }
  /** Resolve a possibly relative webcam URL against this printer. */
  resolveUrl(url: string): string {
    if (/^https?:\/\//i.test(url)) return url;
    return `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  }
}
