// Connection, client-side prediction and interpolation.
import { newWorld, type Fighter, type Input, type Shot } from '../../shared/combat';
import { step, type Jet } from '../../shared/flight';
import { cancelWake, whenAwake } from './wake';

export function createNet() {
  const world = newWorld(), others = new Map<number, Fighter>();
  let ws: WebSocket | undefined, id = 0, code = '', seq = 0, got = 0;
  let history: { s: number; c: Input }[] = [], held: Input | undefined;
  const ui = (i: string) => document.getElementById(i)!;
  const toJet = (a: number[]): Jet =>
    ({ x: a[0], y: a[1], z: a[2], heading: a[3], pitch: a[4], bank: a[5], speed: a[6] });
  const t = () => Math.min(1, (performance.now() - got) / 67);
  const net = { online: false, world, t, step: predict };

  function predict(c: Input, dt: number) {
    const p = world.player, second = !!held, use = held ?? { ...c };
    p.prev = p.jet;
    if (p.hp > 0) p.jet = step(p.jet, use, dt);
    if (!second) { held = use; return; }
    held = undefined;
    history.push({ s: ++seq, c: use });
    if (history.length > 90) history.shift();
    if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'in', s: seq, c: [
      +use.pitch.toFixed(2), +use.roll.toFixed(2), +use.throttle.toFixed(2),
      +use.fire | +use.missile << 1 | +use.flare << 2] }));
  }

  function apply(d: any) {
    const p = world.player, mix = t();
    got = performance.now();
    // Start from the server's position, then replay inputs it has not seen yet.
    history = history.filter(h => h.s > d.a);
    let j = toJet(d.me), before = j;
    const run = (c: Input) => { before = j; j = step(j, c, 1 / 60); };
    if (d.st[0] > 0) { for (const h of history) { run(h.c); run(h.c); } if (held) run(held); }
    p.prev = before; p.jet = j;
    [p.hp, p.missiles, p.flares] = d.st;
    p.lock = d.st[4];

    const seen = new Set<number>(), board: string[] = [];
    for (const [pid, ...a] of d.p as number[][]) {
      const [hp, kills, deaths, locking] = a.slice(7);
      board.push(`${pid === id ? 'You' : 'P' + pid} ${kills}/${deaths}`);
      if (pid === id || hp <= 0) continue;
      seen.add(pid);
      const next = toJet(a);
      let e = others.get(pid);
      if (!e) others.set(pid, e = { ...p, jet: next, prev: next });
      const from = e.prev, to = e.jet, now = { ...to };
      for (const k of Object.keys(now) as (keyof Jet)[]) now[k] = from[k] + (to[k] - from[k]) * mix;
      e.prev = now; e.jet = next; e.lock = locking ? 2 : 0; e.hp = hp;
    }
    for (const k of others.keys()) if (!seen.has(k)) others.delete(k);
    world.enemies = [...others.values()];
    world.target = others.get(d.st[3]);
    const shot = (a: number[], target?: Fighter): Shot =>
      ({ x: a[0], y: a[1], z: a[2], v: { x: 0, y: 0, z: 0 }, life: 1, mine: false, target });
    world.bullets = d.b.map((a: number[]) => shot(a));
    world.flares = d.f.map((a: number[]) => shot(a));
    world.missiles = d.m.map((a: number[]) => shot(a, a[3] === id ? p : undefined));
    world.board = `Room ${code}, ${d.p.length}/8 pilots (kills/deaths)\n` +
      board.map((s, i) => s + (i % 4 === 3 ? '\n' : '    ')).join('');
    net.online = true;
  }

  function connect(wanted: string) {
    ws = undefined;
    ui('quick').hidden = ui('room').hidden = true;
    ui('leave').hidden = false;
    ui('leave').textContent = 'Connecting… tap to cancel';
    whenAwake(() => open(wanted));
  }
  function open(wanted: string) {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = socket;
    socket.onopen = () => socket.send(JSON.stringify({ t: 'join', code: wanted }));
    socket.onmessage = e => {
      const d = JSON.parse(e.data);
      if (d.t === 'hi') { id = d.id; code = d.code; history = []; held = undefined; others.clear(); ui('leave').textContent = `Leave room ${code}`; }
      else apply(d);
    };
    socket.onclose = e => {
      if (ws !== socket) return; // we left on purpose
      net.online = false;
      if (e.code === 4000) { leave(); alert('That room is full.'); return; }
      ui('leave').textContent = 'Reconnecting… tap to cancel';
      setTimeout(() => { if (ws === socket) connect(code || wanted); }, 2000);
    };
  }
  function leave() {
    cancelWake();
    const old = ws; ws = undefined; old?.close();
    net.online = false; code = '';
    ui('quick').hidden = ui('room').hidden = false;
    ui('leave').hidden = true;
  }
  ui('quick').addEventListener('pointerup', () => connect('QUICK'));
  ui('room').addEventListener('pointerup', () => {
    const typed = prompt('Enter a 4-letter room code, or leave empty to create a room');
    if (typed !== null) connect(typed.trim());
  });
  ui('leave').addEventListener('pointerup', leave);
  return net;
}
