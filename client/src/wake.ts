// Offline copy, plus the "Waking up server…" panel.
if ('serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register('/sw.js').catch(() => {});

async function awake() {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 6000);
  try {
    const res = await fetch('/health', { cache: 'no-store', signal: stop.signal });
    return res.ok && (await res.text()) === 'ok';
  } catch { return false; }
  finally { clearTimeout(timer); }
}
awake(); // the first request starts waking a sleeping server

const panel = document.createElement('div');
panel.style.cssText = 'position:fixed;left:50%;top:56%;transform:translateX(-50%);z-index:5;' +
  'background:#123a5cf2;border-radius:14px;padding:18px;text-align:center;width:340px;display:none';
const text = document.createElement('p');
const button = (label: string, run: () => void) => {
  const b = document.createElement('div');
  b.textContent = label;
  b.style.cssText = 'border:2px solid #fff8;border-radius:10px;padding:12px;margin-top:8px';
  b.addEventListener('pointerup', run);
  return b;
};
let retry = () => {}, attempt = 0;
panel.append(text, button('Retry now', () => retry()),
  button('Keep flying against AI', () => { panel.style.display = 'none'; }));
document.body.append(panel);

export function cancelWake() { attempt++; panel.style.display = 'none'; }

export function whenAwake(ready: () => void) {
  cancelWake();
  const mine = attempt, start = Date.now();
  let busy = false, timer = 0;
  // Show the panel only if the server is slow to answer.
  const show = setTimeout(() => { if (mine === attempt) panel.style.display = 'block'; }, 1500);
  const tick = setInterval(() => {
    if (mine !== attempt) clearInterval(tick);
    text.textContent = `Waking up server… ${Math.round((Date.now() - start) / 1000)} s. This can take about a minute.`;
  }, 500);
  text.textContent = 'Waking up server…';
  async function check() {
    if (busy || mine !== attempt) return;
    busy = true; clearTimeout(timer);
    const ok = await awake();
    busy = false;
    if (mine !== attempt) return;
    if (ok) { clearTimeout(show); clearInterval(tick); cancelWake(); ready(); }
    else timer = window.setTimeout(check, 3000);
  }
  retry = check;
  check();
}
