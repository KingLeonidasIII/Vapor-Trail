import type { Input } from '../../shared/combat';

const el = (id: string) => document.getElementById(id)!;
const zone = el('stickZone'), base = el('base'), knob = el('knob');
const bar = el('throttle'), fill = el('fill');
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

const touch = { pitch: 0, roll: 0 };
let throttle = 0.5;
let stickId: number | null = null;
let ox = 0, oy = 0;
const keys = new Set<string>();

function place(e: HTMLElement, x: number, y: number) {
  e.style.left = `${x}px`; e.style.top = `${y}px`;
}
function rest() {
  stickId = null; touch.pitch = touch.roll = 0;
  ox = 120; oy = innerHeight - 130;
  place(base, ox, oy); place(knob, ox, oy);
}

zone.addEventListener('pointerdown', e => {
  if (stickId !== null) return;
  stickId = e.pointerId; zone.setPointerCapture(e.pointerId);
  ox = e.clientX; oy = e.clientY;
  place(base, ox, oy); place(knob, ox, oy);
});
zone.addEventListener('pointermove', e => {
  if (e.pointerId !== stickId) return;
  let x = (e.clientX - ox) / 65, y = (e.clientY - oy) / 65;
  const len = Math.max(1, Math.hypot(x, y));
  x /= len; y /= len;
  touch.roll = x; touch.pitch = y; // pull down to climb
  place(knob, ox + x * 65, oy + y * 65);
});
for (const type of ['pointerup', 'pointercancel'] as const)
  zone.addEventListener(type, e => { if (e.pointerId === stickId) rest(); });

function slide(e: PointerEvent) {
  const r = bar.getBoundingClientRect();
  throttle = Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height));
}
bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); slide(e); });
bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) slide(e); });

// A quick tap stays "pressed" for 100 ms so no frame misses it.
function button(id: string, key: string) {
  const b = el(id), ids = new Set<number>();
  let until = 0;
  b.addEventListener('pointerdown', e => { ids.add(e.pointerId); b.setPointerCapture(e.pointerId); until = performance.now() + 100; });
  for (const type of ['pointerup', 'pointercancel'] as const)
    b.addEventListener(type, e => ids.delete(e.pointerId));
  return () => ids.size > 0 || keys.has(key) || performance.now() < until;
}
const fire = button('fire', 'Space'), missile = button('msl', 'KeyE'), flare = button('flr', 'KeyF');

// Block Safari scrolling, pinching, double-tap zoom and callouts.
for (const type of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu'])
  document.addEventListener(type, e => e.preventDefault(), { passive: false });

addEventListener('keydown', e => { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); rest(); });
addEventListener('resize', rest);
rest();

const axis = (neg: string, pos: string) => Number(keys.has(pos)) - Number(keys.has(neg));

export function readControls(dt: number): Input {
  throttle = Math.max(0, Math.min(1, throttle + axis('KeyS', 'KeyW') * dt * 0.7));
  fill.style.height = `${throttle * 100}%`;
  return {
    pitch: clamp(touch.pitch + axis('ArrowUp', 'ArrowDown')),
    roll: clamp(touch.roll + axis('ArrowLeft', 'ArrowRight')),
    throttle,
    fire: fire(), missile: missile(), flare: flare(),
  };
}
