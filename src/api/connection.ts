import { MoonrakerClient, endpointUrl } from './moonraker';
import { buildSubscription, deriveActiveTool, deriveTools } from './discovery';
import type { ConnectionSnapshot, Endpoint, KlippyState, PrinterConfig } from './types';

export interface ConnectionOptions {
  WebSocketImpl?: typeof WebSocket;
  heartbeatMs?: number;
  localTimeoutMs?: number;
  remoteTimeoutMs?: number;
}

interface Pending {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const INITIAL: ConnectionSnapshot = {
  phase: 'idle',
  klippyState: 'unknown',
  status: {},
  objectList: [],
  tools: [],
  activeTool: -1,
  webcams: [],
  lastUpdate: 0,
};

/**
 * One live connection to one printer: HTTP client + Moonraker websocket with automatic
 * reconnect, LAN-first/remote-fallback routing, and a merged, subscribable status snapshot.
 */
export class PrinterConnection {
  client: MoonrakerClient | null = null;
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<() => void>();
  private gcodeListeners = new Set<(line: string) => void>();
  private fileListeners = new Set<() => void>();
  private snap: ConnectionSnapshot = INITIAL;
  private stopped = true;
  private generation = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private backoff = 1000;

  constructor(
    private config: PrinterConfig,
    private apiKey: string | undefined,
    private opts: ConnectionOptions = {},
  ) {}

  // ---- subscription (useSyncExternalStore friendly) ----
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.snap;
  onGcodeResponse(fn: (line: string) => void) {
    this.gcodeListeners.add(fn);
    return () => {
      this.gcodeListeners.delete(fn);
    };
  }
  onFilesChanged(fn: () => void) {
    this.fileListeners.add(fn);
    return () => {
      this.fileListeners.delete(fn);
    };
  }
  get printerConfig() {
    return this.config;
  }

  private patch(p: Partial<ConnectionSnapshot>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((l) => l());
  }

  // ---- lifecycle ----
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.backoff = 1000;
    void this.connect(++this.generation);
  }

  stop() {
    this.stopped = true;
    this.generation++;
    this.teardown();
    this.patch({ phase: 'idle' });
  }

  /** Drop and re-establish the connection (e.g. after settings changed or on pull-to-refresh). */
  reconnect() {
    this.teardown();
    this.stopped = false;
    this.backoff = 1000;
    void this.connect(++this.generation);
  }

  /** Apply edited settings without losing the connection when possible. */
  updateConfig(config: PrinterConfig, apiKey: string | undefined) {
    const routeChanged =
      JSON.stringify([config.local, config.remote, config.mode]) !==
        JSON.stringify([this.config.local, this.config.remote, this.config.mode]) || apiKey !== this.apiKey;
    this.config = config;
    this.apiKey = apiKey;
    if (routeChanged) this.reconnect();
    else if (this.snap.phase === 'connected') void this.refresh().catch(() => {});
  }

  private teardown() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.reconnectTimer = this.heartbeatTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
    this.pending.forEach((p) => {
      clearTimeout(p.timer);
      p.reject(new Error('Connection closed'));
    });
    this.pending.clear();
  }

  private candidates(): { ep: Endpoint; via: 'local' | 'remote'; timeout: number }[] {
    const local = { ep: this.config.local, via: 'local' as const, timeout: this.opts.localTimeoutMs ?? 3000 };
    const remote = this.config.remote
      ? { ep: this.config.remote, via: 'remote' as const, timeout: this.opts.remoteTimeoutMs ?? 8000 }
      : undefined;
    switch (this.config.mode) {
      case 'local':
        return [local];
      case 'remote':
        return remote ? [remote] : [];
      default:
        return remote ? [local, remote] : [local];
    }
  }

  private async connect(gen: number) {
    this.patch({ phase: 'connecting', error: undefined });
    let lastErr = 'No address configured';
    for (const c of this.candidates()) {
      if (gen !== this.generation) return;
      if (!c.ep.host) continue;
      const client = new MoonrakerClient(endpointUrl(c.ep, 'http'), this.apiKey);
      try {
        await client.serverInfo(c.timeout);
      } catch (e: any) {
        lastErr = `${c.via === 'remote' ? 'Remote' : 'Local'} address unreachable (${e?.message ?? e})`;
        continue;
      }
      if (gen !== this.generation) return;
      try {
        this.client = client;
        await this.openSocket(gen, c.ep, client);
        if (gen !== this.generation) return;
        this.patch({ via: c.via });
        this.backoff = 1000;
        return;
      } catch (e: any) {
        lastErr = `Connected over HTTP but not websocket (${e?.message ?? e})`;
        this.teardown();
      }
    }
    if (gen !== this.generation) return;
    this.patch({ phase: 'error', error: lastErr });
    this.scheduleReconnect(gen);
  }

  private scheduleReconnect(gen: number) {
    if (this.stopped || gen !== this.generation) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.stopped || gen !== this.generation) return;
      this.teardown();
      void this.connect(++this.generation);
    }, this.backoff);
    this.backoff = Math.min(Math.round(this.backoff * 1.7), 15000);
  }

  private async openSocket(gen: number, ep: Endpoint, client: MoonrakerClient) {
    const WS = this.opts.WebSocketImpl ?? WebSocket;
    const token = this.apiKey ? await client.oneshotToken() : undefined;
    const url = `${endpointUrl(ep, 'ws')}/websocket${token ? `?token=${encodeURIComponent(token)}` : ''}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WS(url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('timed out')), 8000);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('socket error'));
      };
      ws.onclose = () => {
        clearTimeout(timer);
        reject(new Error('socket closed'));
      };
    });
    if (gen !== this.generation || !this.ws) return;

    const ws = this.ws;
    ws.onmessage = (ev: { data: any }) => this.onMessage(String(ev.data));
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws || this.stopped || gen !== this.generation) return;
      this.teardown();
      this.patch({ phase: 'connecting', error: 'Connection lost, reconnecting…' });
      this.scheduleReconnect(gen);
    };

    this.rpc('server.connection.identify', {
      client_name: 'ZR Control',
      version: '1.0.0',
      type: 'mobile',
      url: 'https://github.com/',
    }).catch(() => {});
    await this.refresh();

    const hb = this.opts.heartbeatMs ?? 10000;
    this.heartbeatTimer = setInterval(() => {
      this.rpc('server.info', undefined, 5000).catch(() => {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      });
    }, hb);
  }

  // ---- JSON-RPC ----
  rpc<T = any>(method: string, params?: unknown, timeoutMs = 15000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const ws = this.ws;
      if (!ws || ws.readyState !== 1) return reject(new Error('Not connected'));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
    });
  }

  private onMessage(raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message ?? 'RPC error'));
      else p.resolve(msg.result);
      return;
    }
    switch (msg.method) {
      case 'notify_status_update':
        if (msg.params?.[0]) this.mergeStatus(msg.params[0]);
        break;
      case 'notify_klippy_ready':
        void this.refresh().catch(() => {});
        break;
      case 'notify_klippy_shutdown':
        this.patch({ klippyState: 'shutdown' });
        break;
      case 'notify_klippy_disconnected':
        this.patch({ klippyState: 'disconnected' });
        break;
      case 'notify_gcode_response':
        if (typeof msg.params?.[0] === 'string') this.gcodeListeners.forEach((l) => l(msg.params[0]));
        break;
      case 'notify_filelist_changed':
        this.fileListeners.forEach((l) => l());
        break;
    }
  }

  private mergeStatus(delta: Record<string, any>) {
    const status = { ...this.snap.status };
    for (const k of Object.keys(delta)) status[k] = { ...status[k], ...delta[k] };
    const tools = deriveTools(this.snap.objectList, status);
    this.patch({ status, tools, activeTool: deriveActiveTool(tools, status), lastUpdate: Date.now() });
  }

  private async refresh() {
    const info = await this.rpc('server.info');
    const ks = (info.klippy_state ?? 'unknown') as KlippyState;
    if (ks !== 'ready') {
      this.patch({ phase: 'connected', klippyState: ks, klippyMessage: info.klippy_message ?? undefined });
      return;
    }
    const list = await this.rpc('printer.objects.list');
    const objectList: string[] = list.objects ?? [];
    const extra = this.config.light?.stateObject ? [this.config.light.stateObject] : [];
    const sub = await this.rpc('printer.objects.subscribe', { objects: buildSubscription(objectList, extra) });
    const status = sub.status ?? {};
    const tools = deriveTools(objectList, status);
    this.patch({
      phase: 'connected',
      error: undefined,
      klippyState: 'ready',
      klippyMessage: undefined,
      objectList,
      status,
      tools,
      activeTool: deriveActiveTool(tools, status),
      lastUpdate: Date.now(),
    });
    if (this.snap.webcams.length === 0 && this.client) {
      this.client.webcams().then((webcams) => this.patch({ webcams }));
    }
  }

  // ---- commands ----
  private need(): MoonrakerClient {
    if (!this.client) throw new Error('Not connected');
    return this.client;
  }
  gcode(script: string) {
    return this.need().gcode(script);
  }
}
