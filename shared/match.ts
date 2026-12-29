// Server-side rules for player-versus-player.
import { newJet, step, type Jet } from './flight';
import { add, aim, forward, len, unit, type Input, type V } from './combat';

export interface Pilot {
  id: number; jet: Jet; hp: number; kills: number; deaths: number;
  input: Input; queue: { s: number; c: Input }[]; seq: number; credit: number; idle: number;
  gun: number; rack: number; flareWait: number; missiles: number; flares: number;
  lock: number; target: number; respawn: number;
}
export interface Shot extends V { v: V; life: number; by: number; target?: number; flare?: Shot }
export const newMatch = () => ({ pilots: new Map<number, Pilot>(),
  bullets: [] as Shot[], missiles: [] as Shot[], flares: [] as Shot[] });
export type Match = ReturnType<typeof newMatch>;

function spawn(p: Pilot) {
  const a = p.id * 2.4;
  p.jet = { ...newJet(), x: Math.sin(a) * 700, z: Math.cos(a) * 700, heading: a };
  Object.assign(p, { hp: 100, missiles: 6, flares: 8, lock: 0, respawn: 0 });
}
export function addPilot(m: Match, id: number) {
  const p = { id, kills: 0, deaths: 0, queue: [], seq: 0, credit: 0, idle: 0, gun: 0, rack: 0,
    flareWait: 0, target: 0, input: { pitch: 0, roll: 0, throttle: 0.5, fire: false, missile: false, flare: false } } as unknown as Pilot;
  spawn(p); m.pilots.set(id, p);
  return p;
}

// Called 30 times a second. Each input covers two 1/60 s flight steps.
export function tick(m: Match) {
  const dt = 1 / 30;
  for (const p of m.pilots.values()) {
    p.gun -= dt; p.rack -= dt; p.flareWait -= dt;
    p.credit = Math.min(5, p.credit + 1); // limits speed cheating
    const fly = () => { if (p.hp > 0) p.jet = step(step(p.jet, p.input, 1 / 60), p.input, 1 / 60); };
    p.idle = p.queue.length ? 0 : p.idle + 1;
    while (p.queue.length && p.credit >= 1) {
      const next = p.queue.shift()!;
      p.input = next.c; p.seq = next.s; p.credit--; fly();
    }
    if (p.idle > 15) fly();
    if (p.hp <= 0) { if ((p.respawn -= dt) <= 0) spawn(p); continue; }

    let best: Pilot | undefined, score = 0.93;
    for (const e of m.pilots.values()) {
      if (e === p || e.hp <= 0) continue;
      const a = aim(p.jet, e.jet);
      if (a.dist < 1400 && a.dot > score) { best = e; score = a.dot; }
    }
    p.lock = best && best.id === p.target ? p.lock + dt : 0;
    p.target = best?.id ?? 0;
    const c = p.input;
    if (c.fire && p.gun <= 0) {
      p.gun = 0.09;
      let dir = forward(p.jet);
      if (best) {
        const a = aim(p.jet, best.jet);
        if (a.dot > 0.99 && a.dist < 700)
          dir = unit(add(add(best.jet, forward(best.jet), best.jet.speed * a.dist / 800), p.jet, -1));
      }
      m.bullets.push({ ...add(p.jet, dir, 8), v: add({ x: 0, y: 0, z: 0 }, dir, 800), life: 1, by: p.id });
    }
    if (c.missile && best && p.lock > 0.8 && p.rack <= 0 && p.missiles > 0) {
      p.missiles--; p.rack = 1.2;
      m.missiles.push({ ...add(p.jet, forward(p.jet), 10), v: forward(p.jet), life: 7, by: p.id, target: best.id });
    }
    if (c.flare && p.flares > 0 && p.flareWait <= 0) {
      p.flares--; p.flareWait = 0.8;
      const f: Shot = { x: p.jet.x, y: p.jet.y, z: p.jet.z, v: { x: 0, y: -30, z: 0 }, life: 3, by: p.id };
      m.flares.push(f);
      for (const s of m.missiles) if (s.target === p.id && Math.random() < 0.85) { s.target = 0; s.flare = f; }
    }
  }

  const hit = (s: Shot, range: number, damage: number) => {
    for (const p of m.pilots.values()) {
      if (p.id === s.by || p.hp <= 0 || len(add(p.jet, s, -1)) >= range) continue;
      p.hp -= damage; s.life = 0;
      if (p.hp <= 0) {
        p.deaths++; p.respawn = 3;
        const killer = m.pilots.get(s.by); if (killer) killer.kills++;
      }
      return;
    }
  };
  for (let n = 0; n < 2; n++) {
    const h = dt / 2;
    for (const b of m.bullets) if (b.life > 0) { Object.assign(b, add(b, b.v, h)); b.life -= h; hit(b, 14, 8); }
    for (const s of m.missiles) if (s.life > 0) {
      const to: V | undefined = s.flare ?? m.pilots.get(s.target!)?.jet;
      if (to) s.v = unit(add(s.v, add(unit(add(to, s, -1)), s.v, -1), 3 * h));
      Object.assign(s, add(s, s.v, 420 * h)); s.life -= h;
      hit(s, 16, 50);
    }
    for (const f of m.flares) { Object.assign(f, add(f, f.v, h)); f.life -= h; }
  }
  m.bullets = m.bullets.filter(s => s.life > 0);
  m.missiles = m.missiles.filter(s => s.life > 0);
  m.flares = m.flares.filter(s => s.life > 0);
}

const r = (n: number) => Math.round(n * 100) / 100;
const xyz = (s: V) => [Math.round(s.x), Math.round(s.y), Math.round(s.z)];
const jet = (j: Jet) => [j.x, j.y, j.z, j.heading, j.pitch, j.bank, j.speed].map(r);

export function snapshot(m: Match, me: Pilot) {
  const all = [...m.pilots.values()];
  return {
    t: 's', a: me.seq,
    me: jet(me.jet), st: [me.hp, me.missiles, me.flares, me.target, r(me.lock)],
    p: all.map(p => [p.id, ...jet(p.jet), p.hp, p.kills, p.deaths, p.target === me.id && p.lock > 1 ? 1 : 0]),
    b: m.bullets.map(xyz), f: m.flares.map(xyz),
    m: m.missiles.map(s => [...xyz(s), s.target ?? 0]),
  };
}
