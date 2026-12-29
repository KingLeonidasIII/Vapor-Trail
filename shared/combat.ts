// Pure combat rules (no graphics), so the server can reuse them.
import { newJet, step, type Controls, type Jet } from './flight';

export interface Input extends Controls { fire: boolean; missile: boolean; flare: boolean }
export interface V { x: number; y: number; z: number }
export interface Fighter {
  jet: Jet; prev: Jet; hp: number; gun: number; rack: number; flareWait: number;
  missiles: number; flares: number; lock: number;
}
export interface Shot extends V { v: V; life: number; mine: boolean; target?: Fighter | Shot }

export const add = (a: V, b: V, s = 1): V => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const len = (a: V) => Math.hypot(a.x, a.y, a.z) || 1;
export const unit = (a: V) => add({ x: 0, y: 0, z: 0 }, a, 1 / len(a));
export const forward = (j: Jet): V => ({
  x: -Math.sin(j.heading) * Math.cos(j.pitch), y: Math.sin(j.pitch),
  z: -Math.cos(j.heading) * Math.cos(j.pitch),
});
// How far away b is, and how closely a's nose points at it (1 = dead ahead).
export function aim(a: Jet, b: V) {
  const d = add(b, a, -1), f = forward(a), dist = len(d);
  return { dist, dot: (d.x * f.x + d.y * f.y + d.z * f.z) / dist };
}
const fighter = (jet: Jet, hp: number): Fighter =>
  ({ jet, prev: jet, hp, gun: 0, rack: 3, flareWait: 0, missiles: 6, flares: 8, lock: 0 });

export const newWorld = () => ({
  player: fighter(newJet(), 100), enemies: [] as Fighter[],
  bullets: [] as Shot[], missiles: [] as Shot[], flares: [] as Shot[],
  board: '', wave: 0, score: 0, kills: 0, deaths: 0, respawn: 0, pause: 2,
  target: undefined as Fighter | undefined,
});
export type World = ReturnType<typeof newWorld>;

function spawnWave(w: World) {
  w.wave++;
  const p = w.player;
  p.hp = Math.min(100, p.hp + 40); p.missiles = 6; p.flares = 8;
  const count = Math.min(w.wave, 6);
  for (let i = 0; i < count; i++) {
    const a = p.jet.heading + (i - (count - 1) / 2) * 0.35;
    const e = fighter({ ...newJet(), x: p.jet.x - Math.sin(a) * 900,
      z: p.jet.z - Math.cos(a) * 900, y: 200 + i * 40, heading: a + Math.PI }, 60);
    e.rack = 5;
    w.enemies.push(e);
  }
}

function gun(w: World, f: Fighter, mine: boolean, at?: Fighter) {
  let dir = forward(f.jet);
  if (at) { // aim assist: lead the target when nearly on it
    const a = aim(f.jet, at.jet);
    if (a.dot > 0.99 && a.dist < 700)
      dir = unit(add(add(at.jet, forward(at.jet), at.jet.speed * a.dist / 800), f.jet, -1));
  }
  w.bullets.push({ ...add(f.jet, dir, 8), v: add({ x: 0, y: 0, z: 0 }, dir, 800), life: 1, mine });
}
const launch = (w: World, f: Fighter, target: Fighter, mine: boolean) =>
  w.missiles.push({ ...add(f.jet, forward(f.jet), 10), v: forward(f.jet), life: 7, mine, target });

function dropFlare(w: World, f: Fighter) {
  if (f.flares <= 0 || f.flareWait > 0) return;
  f.flares--; f.flareWait = 0.8;
  const flare: Shot = { x: f.jet.x, y: f.jet.y, z: f.jet.z,
    v: { x: 0, y: -30, z: 0 }, life: 3, mine: f === w.player };
  w.flares.push(flare);
  for (const m of w.missiles) if (m.target === f && Math.random() < 0.85) m.target = flare;
}

export function stepWorld(w: World, c: Input, dt: number) {
  const p = w.player, alive = p.hp > 0;
  for (const f of [p, ...w.enemies]) {
    f.prev = f.jet; f.gun -= dt; f.rack -= dt; f.flareWait -= dt;
  }
  if (alive) {
    p.jet = step(p.jet, c, dt);
    // Lock the enemy closest to the nose.
    let best: Fighter | undefined, score = 0.93;
    for (const e of w.enemies) {
      const a = aim(p.jet, e.jet);
      if (a.dist < 1400 && a.dot > score) { best = e; score = a.dot; }
    }
    p.lock = best && best === w.target ? p.lock + dt : 0;
    w.target = best;
    if (c.fire && p.gun <= 0) { p.gun = 0.09; gun(w, p, true, best); }
    if (c.missile && best && p.lock > 0.8 && p.rack <= 0 && p.missiles > 0) {
      p.missiles--; p.rack = 1.2; launch(w, p, best, true);
    }
    if (c.flare) dropFlare(w, p);
  } else if ((w.respawn -= dt) <= 0) {
    Object.assign(p, fighter(newJet(), 100));
  }

  const skill = Math.min(1, 0.4 + w.wave * 0.1);
  for (const e of w.enemies) {
    const a = aim(e.jet, p.jet), d = add(p.jet, e.jet, -1);
    const turn = Math.atan2(-d.x, -d.z) - e.jet.heading;
    const close = a.dist < 180;
    const roll = close ? 1 : Math.max(-1, Math.min(1, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 2));
    const climb = close ? 0.4 : Math.atan2(d.y, Math.hypot(d.x, d.z));
    e.jet = step(e.jet, { roll: roll * skill, throttle: 0.4 + skill * 0.3,
      pitch: Math.max(-1, Math.min(1, (climb - e.jet.pitch) * 3)) * skill }, dt);
    if (alive && a.dot > 0.98 && a.dist < 600 && e.gun <= 0) {
      e.gun = 0.55 - skill * 0.3; gun(w, e, false, p);
    }
    e.lock = alive && a.dot > 0.95 && a.dist < 1100 ? e.lock + dt : 0;
    if (w.wave > 1 && e.lock > 3 - skill && e.rack <= 0 && !w.missiles.some(m => !m.mine)) {
      e.rack = 10; launch(w, e, p, false);
    }
    if (w.wave > 2 && w.missiles.some(m => m.target === e && len(add(e.jet, m, -1)) < 250)) dropFlare(w, e);
  }

  const hit = (s: Shot, range: number, damage: number) => {
    for (const f of s.mine ? w.enemies : [p]) {
      if (f.hp > 0 && len(add(f.jet, s, -1)) < range) {
        f.hp -= damage; s.life = 0;
        if (f === p && p.hp <= 0) { w.deaths++; w.respawn = 3; }
        return;
      }
    }
  };
  for (const b of w.bullets) {
    Object.assign(b, add(b, b.v, dt)); b.life -= dt;
    hit(b, b.mine ? 14 : 8, b.mine ? 8 : 4);
  }
  for (const m of w.missiles) {
    const t = m.target!;
    const pos: V = 'jet' in t ? t.jet : t;
    m.v = unit(add(m.v, add(unit(add(pos, m, -1)), m.v, -1), (m.mine ? 4 : 2) * dt));
    Object.assign(m, add(m, m.v, 420 * dt)); m.life -= dt;
    hit(m, 16, m.mine ? 60 : 35);
    if (!('jet' in t) && len(add(t, m, -1)) < 12) m.life = 0;
  }
  for (const f of w.flares) { Object.assign(f, add(f, f.v, dt)); f.life -= dt; }

  w.bullets = w.bullets.filter(s => s.life > 0);
  w.missiles = w.missiles.filter(s => s.life > 0);
  w.flares = w.flares.filter(s => s.life > 0);
  const before = w.enemies.length;
  w.enemies = w.enemies.filter(e => e.hp > 0);
  w.kills += before - w.enemies.length;
  w.score += (before - w.enemies.length) * 100;
  if (!w.enemies.length && (w.pause -= dt) <= 0) { spawnWave(w); w.pause = 3; }
}
