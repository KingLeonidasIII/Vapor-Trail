import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { addPilot, newMatch, snapshot, tick, type Match, type Pilot } from '../shared/match';

const root = resolve('dist');
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
};

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/health') return void res.end('ok');
    const file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root + sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'X-Game': '1', 'Cache-Control': 'no-cache', 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});
server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');

// Rooms live in memory only. A restart clears them and clients rejoin.
interface Room { match: Match; open: boolean; clients: Map<WebSocket, Pilot>; nextId: number }
const rooms = new Map<string, Room>();
const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join('');

function joinRoom(ws: WebSocket, wanted: string) {
  let code = wanted;
  if (wanted === 'QUICK')
    code = [...rooms].find(([, r]) => r.open && r.clients.size < 8)?.[0] ?? newCode();
  else if (!/^[A-Z]{4}$/.test(code)) code = newCode();
  let room = rooms.get(code);
  if (!room) rooms.set(code, room = { match: newMatch(), open: wanted === 'QUICK', clients: new Map(), nextId: 1 });
  if (room.clients.size >= 8) return void ws.close(4000, 'Room full');
  const pilot = addPilot(room.match, room.nextId++);
  room.clients.set(ws, pilot);
  ws.send(JSON.stringify({ t: 'hi', id: pilot.id, code }));
  ws.on('close', () => {
    room.clients.delete(ws); room.match.pilots.delete(pilot.id);
    if (!room.clients.size) rooms.delete(code);
  });
}

new WebSocketServer({ server, path: '/ws', maxPayload: 512 }).on('connection', ws => {
  let pilot: Pilot | undefined, joined = false;
  ws.on('error', () => ws.terminate());
  ws.on('message', data => {
    try {
      const msg = JSON.parse(String(data));
      if (msg.t === 'join' && !joined) {
        joined = true;
        joinRoom(ws, String(msg.code).toUpperCase());
        for (const r of rooms.values()) pilot ??= r.clients.get(ws);
      } else if (msg.t === 'in' && pilot && pilot.queue.length < 10) {
        const [pitch, roll, throttle, bits] = (msg.c as unknown[]).map(n => Number(n) || 0);
        const lim = (n: number, min: number) => Math.max(min, Math.min(1, n));
        pilot.queue.push({ s: Number(msg.s) || 0, c: {
          pitch: lim(pitch, -1), roll: lim(roll, -1), throttle: lim(throttle, 0),
          fire: !!(bits & 1), missile: !!(bits & 2), flare: !!(bits & 4) } });
      }
    } catch { ws.close(); }
  });
});

let ticks = 0;
setInterval(() => {
  ticks++;
  for (const room of rooms.values()) {
    tick(room.match);
    if (ticks % 2) continue; // send 15 snapshots a second
    for (const [ws, p] of room.clients)
      if (ws.bufferedAmount < 65536) ws.send(JSON.stringify(snapshot(room.match, p)));
  }
}, 1000 / 30);
