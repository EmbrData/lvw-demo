import * as data from './data.js';
import { h, setText } from './ui.js';

const SCREENS = [['ontology', 'Ontology'], ['twin', 'Twin'], ['pumps', 'Pumps'], ['plan', 'Plan'], ['calls', 'Calls']];
const root = document.getElementById('screen'), tabs = document.getElementById('tabs');
tabs.append(...SCREENS.map(([key, label]) => h('a', { href: '#' + key, 'data-key': key }, label)));

let current = null, turn = 0;
const route = () => { const [key, id] = location.hash.slice(1).split('/'); return { key: SCREENS.some(x => x[0] === key) ? key : 'ontology', id: id || null }; };
// Links look like #twin/M62 or #calls/B71850-S3
export const ctx = { data, machine: data.HERO, now: data.now, go: (key, id) => { location.hash = id ? key + '/' + id : key; } };

async function show() {
  const { key, id } = route(), mine = ++turn;
  if (data.machineById.has(id)) ctx.machine = id;
  if (current && current.key === key && current.open) return current.open(id);
  const mod = await import(`./screens/${key}.js`);
  if (mine !== turn) return;
  if (current) current.destroy();
  root.replaceChildren(); root.className = 'screen-' + key;
  for (const a of tabs.children) a.dataset.key === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  current = { key, ...mod.mount(root, ctx, id) };
  tick();
}
function tick() {
  const t = data.now();
  if (t - data.T0 > 10 * 3600e3) return location.reload(); // the plan is laid out around the moment the page opened
  setText(document.getElementById('clock'), data.fmtDateTime(t));
  setText(document.getElementById('tariff'), data.isOnPeak(t) ? `On-peak, THB ${data.TARIFF.on} a kWh` : `Off-peak, THB ${data.TARIFF.off} a kWh`);
  if (current && current.update) current.update(t);
}
addEventListener('hashchange', show);
setInterval(tick, 1000);
show();
