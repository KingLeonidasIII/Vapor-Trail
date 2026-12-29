import { height } from './terrain';

// Pure flight model, so the server can reuse it in stage 3.
export interface Controls { pitch: number; roll: number; throttle: number }
export interface Jet {
  x: number; y: number; z: number;
  heading: number; pitch: number; bank: number; speed: number;
}

export const newJet = (): Jet =>
  ({ x: 0, y: 250, z: 0, heading: 0, pitch: 0, bank: 0, speed: 140 });

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function step(j: Jet, c: Controls, dt: number): Jet {
  const n = { ...j };
  // Controls turn mushy when slow, and hard manoeuvres cost speed.
  const grip = clamp((n.speed - 40) / 110, 0.4, 1);
  n.bank += (c.roll * 1.35 - n.bank) * Math.min(1, 3.5 * dt);
  n.pitch += c.pitch * 1.3 * grip * dt;
  if (Math.abs(c.pitch) < 0.05) n.pitch *= 1 - 0.4 * dt; // gentle auto-level
  n.pitch = clamp(n.pitch, -1.25, 1.25);
  n.heading -= Math.sin(n.bank) * 1.15 * grip * dt;

  const target = 70 + c.throttle * 180;
  const drag = Math.abs(Math.sin(n.bank)) * 10 + Math.abs(c.pitch) * 12;
  n.speed += ((target - n.speed) * 0.5 - Math.sin(n.pitch) * 30 - drag) * dt;

  const flat = Math.cos(n.pitch) * n.speed * dt;
  n.x -= Math.sin(n.heading) * flat;
  n.z -= Math.cos(n.heading) * flat;
  n.y += Math.sin(n.pitch) * n.speed * dt;

  const floor = height(n.x, n.z) + 8;
  if (n.y < floor) { n.y = floor; n.pitch = Math.max(n.pitch, 0.35); }
  if (n.y > 1500) n.pitch = Math.min(n.pitch, -0.1);

  if (Math.hypot(n.x, n.z) > 3000) { // steer back into the arena
    const d = Math.atan2(n.x, n.z) - n.heading;
    n.heading += clamp(Math.atan2(Math.sin(d), Math.cos(d)), -1, 1) * 1.5 * dt;
  }
  return n;
}
