// Small DOM helpers and the pieces every screen shares.
const NS = 'http://www.w3.org/2000/svg';
function make(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}
export const h = (tag, props, ...kids) => make(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => make(document.createElementNS(NS, tag), props, kids);
// Write text only when it changed, so a one-second refresh never disturbs a selection or a screen reader.
export const setText = (el, text) => { if (el.textContent !== String(text)) el.textContent = text; };

export const dot = tone => h('span', { cls: 'dot ' + tone });
export const swatch = hex => h('span', { cls: 'swatch', style: { background: hex } });
export const rows = list => h('div', { cls: 'rows' }, list.map(([k, v, tone]) => h('div', {}, h('span', {}, k), h('span', { cls: tone ? tone : '' }, tone ? h('b', {}, v) : v))));
export const reasons = list => h('ul', { cls: 'reasons' }, list.map(([tone, text]) => h('li', {}, dot(tone), h('span', {}, text))));

// "Embr's call" at the foot of the right panel. buttons: [[label, onclick, 'main'|'line']]
export function callBlock({ title, text, buttons = [] }) {
  return h('section', { cls: 'call', 'aria-label': 'Embr’s call' }, h('div', { cls: 'kicker' }, 'Embr’s call'), h('h1', {}, title), h('p', {}, text),
    buttons.length ? h('div', { cls: 'buttons' }, buttons.map(([label, on, kind = 'line']) => h('button', { cls: kind, onclick: on }, label))) : null);
}

export const scale = (d0, d1, r0, r1) => v => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
export const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
export const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
