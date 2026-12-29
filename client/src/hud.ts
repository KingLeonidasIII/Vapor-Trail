// Home screen and cockpit HUD.
import type { World } from '../../shared/combat';

const css = document.createElement('style');
css.textContent = `
#hud { display: none; }
#ui, #home { position: fixed; inset: 0; color: #e8f8ff; }
#ui { pointer-events: none; }
.box { position: absolute; background: #06223899; border: 1px solid #9fe8ff66; border-radius: 8px; padding: 6px 14px; text-align: center; }
#status { top: 12px; left: 50%; transform: translateX(-50%); white-space: pre; font-size: 15px; }
#spd { top: 44%; right: calc(50% + 150px); min-width: 80px; }
#alt { top: 44%; left: calc(50% + 150px); min-width: 80px; }
.box b { display: block; font-size: 30px; font-variant-numeric: tabular-nums; }
.box small { font-size: 12px; opacity: .8; }
#cross { position: absolute; left: 50%; top: 50%; width: 34px; height: 34px; margin: -18px; border: 2px solid #9fe8ffaa; border-radius: 50%; }
#cross::after { content: ''; position: absolute; left: 15px; top: 15px; width: 4px; height: 4px; background: #9fe8ff; }
#ship { bottom: 16px; left: 50%; transform: translateX(-50%); width: 240px; }
#bar { height: 10px; background: #fff2; border-radius: 5px; overflow: hidden; margin: 4px 0; }
#hp { height: 100%; background: #5fe0b0; }
#ammo { font-size: 14px; }
#fps { position: absolute; bottom: 8px; left: 8px; font-size: 11px; opacity: .6; }
#warn { font-size: 26px; color: #ff6b6b; top: 26%; }
#mark { border-width: 3px; border-radius: 6px; width: 46px; height: 46px; }
#radar { background: #062238bb; border: 2px solid #9fe8ff88; }
#knob { background: #9fe8ffcc; }
#fill { background: #4fb8e8aa; }
.btn { background: #06223899; border-color: #9fe8ffaa; }
#fire { background: #b8323299; }
#menu { top: 12px; }
#menu #quick, #menu #room { display: none; }
#home { z-index: 4; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  background: linear-gradient(#06182bf2, #14527ccc); }
#home h1 { margin: 0; font-size: 72px; letter-spacing: .12em; }
#home p { margin: 0 0 12px; font-weight: 400; }
#home div { width: 300px; padding: 16px; text-align: center; border: 2px solid #9fe8ff; border-radius: 12px; background: #0a3252; }
#home div:active { background: #1d6a9c; }
`;
document.head.append(css);

const layer = document.createElement('div');
layer.id = 'ui';
layer.innerHTML = `<div id="status" class="box"></div>
<div id="spd" class="box"><b></b><small>km/h</small></div>
<div id="alt" class="box"><b></b><small>altitude, m</small></div>
<div id="cross"></div>
<div id="ship" class="box"><span></span><div id="bar"><div id="hp"></div></div><div id="ammo"></div></div>
<div id="fps"></div>`;
const home = document.createElement('div');
home.id = 'home';
home.innerHTML = '<h1>DOGFIGHT</h1><p>Take off against AI jets or challenge your friends.</p>';
document.body.append(layer, home);

const el = (id: string) => document.getElementById(id)!;
export const isHome = () => home.style.display !== 'none';

function choice(label: string, run: () => void) {
  const b = document.createElement('div');
  b.textContent = label;
  b.addEventListener('pointerup', () => { home.style.display = 'none'; run(); });
  home.append(b);
}
// The online choices reuse the buttons the network code already listens to.
const press = (id: string) => el(id).dispatchEvent(new PointerEvent('pointerup'));
choice('Fly against AI', () => {});
choice('Quick match', () => press('quick'));
choice('Room code', () => press('room'));

const back = document.createElement('div');
back.textContent = 'Home';
back.addEventListener('pointerup', () => {
  if (!el('leave').hidden) press('leave');
  home.style.display = 'flex';
});
el('menu').prepend(back);

const set = (node: Element, value: string) => { if (node.textContent !== value) node.textContent = value; };

export function drawHud(w: World, info: string) {
  const p = w.player, hp = Math.max(0, p.hp);
  set(el('status'), w.board || `Wave ${w.wave}    Score ${w.score}    Kills ${w.kills}    Deaths ${w.deaths}`);
  set(el('spd').firstElementChild!, `${Math.round(p.jet.speed * 3.6)}`);
  set(el('alt').firstElementChild!, `${Math.round(p.jet.y)}`);
  set(el('ship').firstElementChild!, `Health ${hp}`);
  el('hp').style.width = `${hp}%`;
  el('hp').style.background = hp > 35 ? '#5fe0b0' : '#ff6b6b';
  set(el('ammo'), `Missiles ${p.missiles}    Flares ${p.flares}`);
  set(el('fps'), info.split('   ').pop()!);
}
