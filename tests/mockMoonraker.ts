import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';

export interface MockOptions {
  apiKey?: string;
}

/** A tiny in-memory Moonraker: just enough HTTP + JSON-RPC to exercise the client. */
export class MockMoonraker {
  server: http.Server;
  wss: WebSocketServer;
  port = 0;
  gcodes: string[] = [];
  files = new Map<string, string>();
  sockets = new Set<WsSocket>();
  db: Record<string, any> = {};
  status: Record<string, any> = {
    print_stats: { state: 'standby', filename: '' },
    heater_bed: { temperature: 24, target: 0 },
    extruder: { temperature: 25, target: 0 },
    extruder1: { temperature: 25, target: 0 },
    extruder2: { temperature: 25, target: 0 },
    extruder3: { temperature: 25, target: 0 },
    'output_pin caselight': { value: 0 },
    toolhead: { extruder: 'extruder' },
    toolchanger: { tool_numbers: [0, 1, 2, 3], tool_number: 0 },
    'tool T0': { extruder: 'extruder' },
    'tool T1': { extruder: 'extruder1' },
    'tool T2': { extruder: 'extruder2' },
    'tool T3': { extruder: 'extruder3' },
  };
  objects = [
    ...Object.keys(this.status),
    'gcode_macro LIGHT_ON',
    'gcode_macro LIGHT_OFF',
    'gcode_macro PRINT_START',
    'gcode_macro _HIDDEN',
  ];

  constructor(private opts: MockOptions = {}) {
    this.server = http.createServer((req, res) => void this.handle(req, res));
    this.wss = new WebSocketServer({ noServer: true });
    this.server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname !== '/websocket') return socket.destroy();
      if (this.opts.apiKey && url.searchParams.get('token') !== 'ONESHOT') {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        return socket.destroy();
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onSocket(ws));
    });
  }

  async start(port = 0) {
    await new Promise<void>((r) => this.server.listen(port, '127.0.0.1', r));
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  async stop() {
    this.dropSockets();
    await new Promise<void>((r) => this.server.close(() => r()));
  }

  dropSockets() {
    this.sockets.forEach((s) => s.terminate());
    this.sockets.clear();
  }

  push(delta: Record<string, any>) {
    for (const k of Object.keys(delta)) this.status[k] = { ...this.status[k], ...delta[k] };
    const msg = JSON.stringify({ jsonrpc: '2.0', method: 'notify_status_update', params: [delta, 1] });
    this.sockets.forEach((s) => s.send(msg));
  }

  private onSocket(ws: WsSocket) {
    this.sockets.add(ws);
    ws.on('close', () => this.sockets.delete(ws));
    ws.on('message', (data) => {
      const { id, method } = JSON.parse(String(data));
      const reply = (result: any) => ws.send(JSON.stringify({ jsonrpc: '2.0', result, id }));
      switch (method) {
        case 'server.info':
          return reply({ klippy_state: 'ready', klippy_connected: true });
        case 'printer.objects.list':
          return reply({ objects: this.objects });
        case 'printer.objects.subscribe':
          return reply({ status: this.status, eventtime: 1 });
        default:
          return reply({});
      }
    });
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x');
    const send = (code: number, body: unknown, text = false) => {
      res.writeHead(code, { 'Content-Type': text ? 'text/plain' : 'application/json' });
      res.end(text ? String(body) : JSON.stringify(body));
    };
    if (this.opts.apiKey && req.headers['x-api-key'] !== this.opts.apiKey) {
      return send(401, { error: { code: 401, message: 'Unauthorized' } });
    }
    const p = url.pathname;
    if (p === '/server/info') return send(200, { result: { klippy_state: 'ready', klippy_connected: true, moonraker_version: 'mock', components: [] } });
    if (p === '/access/oneshot_token') return send(200, { result: 'ONESHOT' });
    if (p === '/printer/gcode/script') {
      const body = JSON.parse(await readBody(req));
      this.gcodes.push(body.script);
      return send(200, { result: 'ok' });
    }
    if (p === '/server/files/list') {
      const root = url.searchParams.get('root');
      const list = [...this.files.keys()]
        .filter((k) => k.startsWith(`${root}/`))
        .map((k) => ({ path: k.slice(root!.length + 1), modified: 1, size: this.files.get(k)!.length }));
      return send(200, { result: list });
    }
    if (p === '/server/files/metadata') {
      const f = url.searchParams.get('filename');
      if (f === 'multi.gcode') return send(200, { result: { filename: f, referenced_tools: [0, 1], filament_colors: ['#ff0000', '#00ff00'] } });
      return send(404, { error: { code: 404, message: 'Metadata not available' } });
    }
    if (p === '/server/files/copy') {
      const { source, dest } = JSON.parse(await readBody(req));
      this.files.set(dest, this.files.get(source) ?? '');
      return send(200, { result: { item: { path: dest } } });
    }
    if (p === '/server/files/upload' && req.method === 'POST') {
      const request = new Request('http://x/upload', {
        method: 'POST',
        headers: { 'content-type': String(req.headers['content-type']) },
        body: new Uint8Array(await readBuffer(req)),
      });
      const form: any = await request.formData();
      const root = String(form.get('root'));
      const dir = form.get('path') ? `${form.get('path')}/` : '';
      const file = form.get('file');
      this.files.set(`${root}/${dir}${file.name}`, await file.text());
      return send(201, { result: { item: { path: `${dir}${file.name}`, root } } });
    }
    if (p.startsWith('/server/files/gcodes/') || p.startsWith('/server/files/config/')) {
      const key = decodeURIComponent(p.replace('/server/files/', ''));
      return this.files.has(key) ? send(200, this.files.get(key), true) : send(404, { error: { code: 404, message: 'nope' } });
    }
    if (p === '/server/database/item') {
      if (req.method === 'POST') {
        const { namespace, key, value } = JSON.parse(await readBody(req));
        this.db[`${namespace}/${key}`] = value;
        return send(200, { result: { namespace, key, value } });
      }
      const k = `${url.searchParams.get('namespace')}/${url.searchParams.get('key')}`;
      return k in this.db ? send(200, { result: { value: this.db[k] } }) : send(404, { error: { code: 404, message: 'missing' } });
    }
    if (p === '/server/webcams/list') return send(200, { result: { webcams: [] } });
    return send(404, { error: { code: 404, message: `no route ${p}` } });
  }
}

function readBuffer(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readBody(req: http.IncomingMessage) {
  return (await readBuffer(req)).toString('utf8');
}
