import * as data from '../data.js';
import { h, s, setText, swatch, rows, callBlock, scale, remPx } from '../ui.js';

const { machines, machineById, timeline, plans, today, HERO, DAY0, STEPS, fmtTime, fmtDate, fmtInt, fmt1, fmtDur } = data;
const MIN = 6e4, HOUR = 60 * MIN, END = DAY0 + 24 * HOUR, TURN = 12 * MIN;
const total = (list, f) => list.reduce((a, x) => a + f(x), 0);
const low = x => x[0].toLowerCase() + x.slice(1);
const baht = x => 'THB ' + fmtInt(Math.round(x / 100) * 100);
const share = x => (x > 0.9999 ? 'All' : Math.floor(x * 1000) % 10 ? fmt1(Math.floor(x * 1000) / 10) + '%' : Math.floor(x * 100) + '%');
const when = ms => (ms >= DAY0 && ms < END ? '' : fmtDate(ms) + ', ') + fmtTime(ms);
const needsClean = (before, after) => before >= 3 && after <= 1;

// ---------- Both plans as bars ----------
// The hand plan runs the same orders on the full recipe minutes, from the same machine start times.
const { embr, hand } = (() => {
  const embr = [], hand = [], byJob = new Map();
  const split = machines.map(m => {
    const blocks = timeline.get(m.id), batches = blocks.filter(b => !b.wash), hero = m.id === HERO;
    const from = hero ? batches.findIndex(b => b.start >= DAY0) : plans[0].bestQ.get(m.id).length;
    const to = hero ? batches.length : from + today.bestQ.get(m.id).length, mine = batches.slice(from, to);
    if (!hero) today.bestQ.get(m.id).forEach((job, i) => byJob.set(job, mine[i]));
    return { m, blocks, from, to, mine, prev: batches[from - 1], queue: hero ? mine : today.manualQ.get(m.id) };
  });
  for (const { m, blocks, from, to, mine, prev, queue } of split) {
    let n = 0;
    for (const b of blocks) {
      const item = { id: b.id, b, m, start: b.start, end: b.end, wash: b.wash, next: n >= to };
      if (!(item.next && b.wash)) embr.push(item);
      if (n < from) hand.push(item);
      if (!b.wash) n++;
    }
    let last = prev;
    queue.forEach((job, i) => {
      const slot = mine[i], before = slot && blocks[blocks.indexOf(slot) - 1];
      const routine = slot && before.wash && !needsClean((mine[i - 1] || prev).shade.depth, slot.shade.depth);
      // Greige and the drying line are ready at the same time whoever makes the plan.
      let t = Math.max(last.end + TURN, slot ? (before.wash ? before.start : slot.start) : 0);
      const dirty = needsClean(last.shade.depth, job.shade.depth);
      if (dirty || routine) { hand.push({ id: `H${m.no}-${i}`, m, start: t, end: t + HOUR, wash: true }); t += HOUR; }
      const b = byJob.get(job) || job;
      last = { id: b.id, b, m, start: t, end: t + job.fixedMin * MIN, shade: job.shade, today: true, after: dirty && last.shade };
      hand.push(last);
    });
  }
  const inDay = x => x.end > DAY0 && x.start < END;
  return { embr: embr.filter(inDay), hand: hand.filter(inDay) };
})();
const byHand = new Map(hand.filter(x => x.today).map(x => [x.id, x]));
const tonnes = list => fmt1(total(list.filter(x => !x.wash && !x.next && x.end <= END), x => x.b.kg) / 1000) + ' t';

// ---------- The decision and the lessons ----------
// Cleans the hand plan needs and Embr's order avoids. Biggest machine first, because its clean costs the most.
const avoided = embr.filter(x => !x.wash && !x.next && byHand.get(x.id)?.after).map(x => { const list = timeline.get(x.m.id); return { ...x, before: list[list.indexOf(x.b) - 1] }; })
  .filter(x => !x.before.wash && x.before.shade !== x.b.shade).sort((a, b) => b.m.kg - a.m.kg || a.start - b.start);
const decisionAt = now => avoided.find(x => x.start > now && x.start < now + 8 * HOUR) || avoided.find(x => x.start > now) || [...avoided].sort((a, b) => b.start - a.start)[0];

// Finished batches where a step ran shorter or longer than planned, and the next batch of that shade that uses it.
function lessonsAt(now) {
  const planned = x => (STEPS[x.key].embr * x.fixed) / STEPS[x.key].fixed, found = [];
  const coming = data.allBatches.filter(b => b.start > now && b.start < now + 20 * HOUR);
  for (const b of data.allBatches) {
    if (b.end <= now - 24 * HOUR || b.end > now) continue;
    const plan = Math.round(total(b.steps, planned)), off = b.embrMin - plan;
    for (const x of b.steps) {
      const d = x.min - planned(x);
      if (Math.abs(off) < 3 || Math.abs(d) < 1.5 || d * off < 0) continue;
      const same = c => c.steps.find(y => y.key === x.key && (y.min - planned(y)) * d > 0 && Math.round(planned(y)) !== y.min);
      const use = coming.find(c => c.shade === b.shade && same(c));
      if (use) found.push({ b, x, d, plan, was: Math.round(planned(x)), use, now: same(use).min });
    }
  }
  found.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const out = [];
  for (const f of found) if (out.length < 3 && !out.some(o => o.b.shade === f.b.shade || o.x.key === f.x.key)) out.push(f);
  return out;
}

// ---------- Colour ----------
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ink = (hex, alpha) => (light(rgb(hex).map(v => v * alpha + 11 * (1 - alpha))) > 0.179 ? '#000' : '#fff');
const DONE = 0.55;

export function mount(root, ctx, id) {
  let mode = 'embr', all, sel, bars = [], ticks = [], minute, panelKey, callKey, frame, nowMark, x = () => 0;
  const plan = plans[1], weekend = ![...Array(24).keys()].some(i => data.isOnPeak(DAY0 + i * HOUR));

  // ---------- Layout ----------
  const lead = h('p', { cls: 'lead' }), pencilled = h('span', {}, h('i', { cls: 'next' }), 'Next plan');
  const pick = (label, options, on) => {
    const buttons = options.map(([key, text]) => h('button', { onclick: () => on(key), 'data-key': String(key) }, text));
    return { el: h('div', { cls: 'pick', role: 'group', 'aria-label': label }, buttons), set: key => buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.key === String(key))) };
  };
  const plansPick = pick('Which plan', [['embr', 'Embr’s plan'], ['hand', 'Planned by hand']], key => { mode = key; draw(true); });
  const sizePick = pick('Which machines', [[false, '300 kg and up'], [true, 'All 78']], key => { all = key; draw(); });
  const svg = s('svg', { role: 'group', 'aria-label': `Plan of the day for ${machines.length} dyeing chambers, ${fmtDate(DAY0)} 06:00 to 06:00. Use the arrow keys to move between batches.`, onkeydown: keys, onclick: e => choose(e.target.closest('.bar')),
    onpointerover: e => show(e.target.closest('.bar')), onpointerleave: () => show(null), onfocusin: e => show(e.target.closest('.bar')), onfocusout: () => show(null) });
  const card = h('div', { cls: 'card tip', hidden: true }), plot = h('div', { cls: 'plot' }, svg, card);
  const cloud = s('svg', { role: 'img' }), tried = h('span', { cls: 'mute' });
  const { manual, best, cleans, onTime } = today;
  const line = (name, a, b) => h('tr', {}, h('td', {}, name), b ? [h('td', { cls: 'num mute' }, a), h('td', { cls: 'num' }, h('b', {}, b))] : h('td', { cls: 'num', colspan: 2 }, a));
  const body = h('div', { cls: 'panel-body' }), panel = h('aside', { cls: 'panel' }, body);
  root.append(
    h('section', { cls: 'centre' },
      h('div', { cls: 'day' },
        h('header', {}, h('h1', {}, `Plan for ${fmtDate(DAY0)}, 06:00 to 06:00`), h('div', { cls: 'picks' }, sizePick.el, plansPick.el)),
        h('div', { cls: 'under' }, lead, h('div', { cls: 'legend mute' }, h('span', {}, h('i', { cls: 'clean' }), 'Machine clean'), pencilled)),
        h('div', { cls: 'gantt' }, plot)),
      h('div', { cls: 'lower' },
        h('section', { cls: 'search' }, h('header', {}, h('h2', {}, 'Plans tried overnight'), tried, h('button', { cls: 'btn dark', onclick: replay }, 'Search again')), h('div', { cls: 'cloud' }, cloud)),
        h('section', {}, h('h2', {}, 'The same orders, two plans'),
          h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Over the day'), h('th', { cls: 'num' }, 'Planned by hand'), h('th', { cls: 'num' }, 'Embr’s plan'))),
            h('tbody', {}, line('Running cost', baht(manual.thb), baht(best.thb)), line('Machine cleans', cleans.manual, cleans.embr), line('Orders on time', share(onTime.manual), share(onTime.embr)),
              weekend ? line('On-peak power', 'Off-peak all day') : line('On-peak power', fmtInt(manual.onKwh) + ' kWh', fmtInt(best.onKwh) + ' kWh'),
              line('Finished by 06:00', tonnes(hand), tonnes(embr))))))),
    panel);

  // ---------- Gantt ----------
  function draw(glide) {
    const W = plot.clientWidth, H = plot.clientHeight, rem = remPx();
    if (!W || !H) return;
    plansPick.set(mode); sizePick.set(all); pencilled.hidden = mode === 'hand';
    setText(lead, mode === 'embr' ? `Embr tried ${fmtInt(plan.scenarios)} plans across recipes, machines, start times and pump speeds. The dye master got this one at 05:30.`
      : 'The same orders by due date, light to dark in each shift, on the full recipe times.');
    const old = new Map(bars.map(b => [b.item.id, b])), left = (all ? 6.1 : 6.6) * rem, top = 2.75 * rem, gap = 0.3 * rem;
    const shown = machines.filter(m => all || m.kg >= 300), groups = [];
    for (const m of shown) {
      const kg = all ? Math.min(m.kg, 1000) : m.kg;
      if (groups.at(-1)?.kg !== kg) groups.push({ kg, list: [] });
      groups.at(-1).list.push(m);
    }
    const rowH = (H - top - gap * groups.length) / shown.length, barH = rowH - (all ? 1.2 : 2), font = Math.min(0.66 * rem, barH * 0.9);
    x = scale(DAY0, END, left, W - 1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const back = s('g'), layer = s('g'), rowOf = new Map();
    back.append(s('defs', {}, s('pattern', { id: 'plan-hatch', width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, s('rect', { width: 4, height: 4, fill: '#232326' }), s('rect', { width: 1.3, height: 4, fill: '#8b8b90' }))));
    ticks = [];
    for (let i = 0; i <= 24; i += 3) {
      const t = DAY0 + i * HOUR, label = s('text', { x: x(t), y: 0.75 * rem, 'text-anchor': i === 0 ? 'start' : i === 24 ? 'end' : 'middle' }, fmtTime(t));
      ticks.push({ label, x: x(t) });
      back.append(s('line', { cls: 'grid', x1: x(t), x2: x(t), y1: top, y2: H }), label);
    }
    for (let a = DAY0; a < END;) {
      let b = a; const on = data.isOnPeak(a);
      while (b < END && data.isOnPeak(b) === on) b += HOUR;
      const w = x(b) - x(a), name = on ? 'On-peak' : weekend ? 'Off-peak all day' : 'Off-peak', long = `${name}, THB ${data.rateAt(a).toFixed(2)}`;
      back.append(s('rect', { cls: on ? 'on' : 'off', x: x(a), y: 1.15 * rem, width: w - 1, height: 1.2 * rem }), s('text', { cls: on ? 'bright' : '', x: x(a) + 0.5 * rem, y: 1.99 * rem }, w > long.length * 0.42 * rem ? long : name));
      if (on) back.append(s('rect', { cls: 'tint', x: x(a), y: top, width: w - 1, height: H - top }));
      a = b;
    }
    let y = top;
    for (const g of groups) {
      const height = rowH * g.list.length, name = all && g.kg === 1000 ? '1,000 kg and up' : fmtInt(g.kg) + ' kg';
      back.append(s('line', { cls: 'rule', x1: 0, x2: W, y1: y, y2: y }), s('text', { cls: 'bright', x: 0, y: y + (height > rem ? 1.02 * rem : gap / 2 + rowH / 2 + 0.24 * rem) }, name));
      if (height > 2.6 * rem) back.append(s('text', { x: 0, y: y + 2.05 * rem }, g.list.length + ' machines'));
      y += gap;
      for (const m of g.list) {
        rowOf.set(m.id, { y: y + (rowH - barH) / 2, i: rowOf.size });
        if (!all) back.append(s('text', { cls: 'no', x: left - 0.5 * rem, y: y + rowH / 2 + font * 0.35, 'text-anchor': 'end', style: { fontSize: font + 'px' } }, m.no));
        y += rowH;
      }
    }
    bars = [];
    for (const item of mode === 'embr' ? embr : hand) {
      const row = rowOf.get(item.m.id);
      if (!row) continue;
      const x0 = x(Math.max(item.start, DAY0)), w = Math.max(2, x(Math.min(item.end, END)) - x0 - 1), box = { x: x0.toFixed(1), y: row.y.toFixed(1), width: w.toFixed(1), height: barH.toFixed(1), rx: Math.min(2, barH / 3) };
      if (item.wash) { layer.append(s('rect', { cls: 'clean', ...box, fill: 'url(#plan-hatch)' })); continue; }
      const { shade, kg, order } = item.b, long = `${shade.name}, ${fmtInt(kg)} kg`, fits = t => t.length * font * 0.55 + 8 < w;
      const text = all ? '' : fits(long) ? long : fits(shade.name) ? shade.name : '';
      const rect = s('rect', { ...box, fill: shade.hex }), label = text && s('text', { x: x0 + 4, y: row.y + barH / 2 + font * 0.36, style: { fontSize: font + 'px' } }, text);
      const el = s('g', { cls: 'bar', role: 'button', tabindex: -1, 'aria-label': `${shade.name}, ${kg} kg, ${order}, ${item.m.name}, ${fmtTime(item.start)} to ${fmtTime(item.end)}` }, rect, label || null);
      const from = glide && old.get(item.id), bar = { item, el, rect, label, x: x0, y: row.y, w, row: row.i };
      layer.append(el); bars.push(bar);
      if (from && !matchMedia('(prefers-reduced-motion:reduce)').matches) el.animate([{ transform: `translate(${from.x - bar.x}px,${from.y - bar.y}px)` }, { transform: 'none' }], { duration: 500, easing: 'ease-in-out' });
    }
    nowMark = s('g', { cls: 'now' }, s('line', { y1: 2.4 * rem, y2: H }), s('text', { y: 0.75 * rem, 'text-anchor': 'middle' }));
    svg.replaceChildren(back, layer, nowMark);
    show(null); mark(); minute = null; update(ctx.now());
  }
  const barOf = el => bars.find(b => b.el === el);
  function mark() {
    for (const b of bars) { const on = b.item.id === sel.id; b.el.classList.toggle('sel', on); b.el.setAttribute('aria-pressed', on); b.el.setAttribute('tabindex', on ? 0 : -1); if (on) b.el.parentNode.append(b.el); }
    if (bars.length && !bars.some(b => b.item.id === sel.id)) bars[0].el.setAttribute('tabindex', 0);
  }
  function choose(el) {
    const bar = barOf(el);
    if (!bar) return;
    sel = bar.item.b; ctx.machine = sel.machine;
    mark(); minute = null; update(ctx.now()); body.scrollTop = 0;
  }
  function keys(e) {
    const from = barOf(document.activeElement);
    if (!from) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(from.el); from.el.focus(); return; }
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const near = bars.filter(b => b.row === from.row + step[0] && (step[0] || (b.x - from.x) * step[1] > 0)).sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
    if (near) near.el.focus();
  }
  function show(el) {
    const bar = el && barOf(el);
    card.hidden = !bar;
    if (!bar) return;
    const { item } = bar, { b } = item, now = ctx.now(), st = now >= b.start && now < b.end && data.stateAt(b.machine, now);
    const last = mode === 'hand' && item.today ? ['Embr’s plan', `${machineById.get(b.machine).name}, ends ${when(b.end)}`]
      : item.next && now < b.start ? ['Step now', 'Pencilled in'] : ['Step now', st ? st.stepName : now < b.start ? 'Starts in ' + fmtDur((b.start - now) / MIN) : 'Finished'];
    card.replaceChildren(h('h2', {}, swatch(b.shade.hex), b.shade.name, h('span', { cls: 'mute' }, item.m.name)),
      rows([['Order', b.order], ['Fabric', `${b.fabric.code}, ${fmtInt(b.kg)} kg`], ['Start', when(item.start)], ['End', when(item.end)], mode === 'hand' && item.today ? null : ['Due', when(b.due)], last].filter(Boolean)));
    const W = plot.clientWidth, H = plot.clientHeight, w = card.offsetWidth, hgt = card.offsetHeight, under = bar.y + 1.1 * remPx();
    card.style.left = Math.max(0, Math.min(W - w, bar.x + bar.w / 2 - w / 2)) + 'px';
    card.style.top = (under + hgt < H ? under : Math.max(0, bar.y - hgt - 0.4 * remPx())) + 'px';
  }

  // ---------- Plans tried ----------
  let points = [], chosen;
  function drawCloud() {
    const box = cloud.parentNode, W = box.clientWidth, H = box.clientHeight, rem = remPx();
    if (!W || !H) return;
    // Routine cleans sit in every plan, so the chart and the table count the same thing.
    const routine = cleans.embr - best.washes, costs = [...today.cloud.map(p => p.thb), manual.thb, best.thb], most = Math.max(cleans.manual, ...today.cloud.map(p => p.washes + routine));
    const lo = Math.min(...costs), hi = Math.max(...costs), step = hi - lo > 32000 ? 20000 : 10000, right = Math.ceil((most + 1) / 10) * 10;
    const px = scale(0, right, 3.6 * rem, W - 0.4 * rem), py = scale(lo, hi, H - 3.9 * rem, 0.5 * rem);
    cloud.setAttribute('viewBox', `0 0 ${W} ${H}`);
    cloud.setAttribute('aria-label', `Cost of the day in THB against machine cleans for the plans tried. Planned by hand: ${baht(manual.thb)} and ${cleans.manual} cleans. Embr’s plan: ${baht(best.thb)} and ${cleans.embr} cleans.`);
    const grid = [];
    for (let v = Math.floor(lo / step) * step; v < hi + 1000; v += step) if (py(v) < H - 1.9 * rem) grid.push(s('line', { cls: 'grid', x1: px(0), x2: W, y1: py(v), y2: py(v) }), s('text', { x: px(0) - 0.6 * rem, y: py(v) + 0.25 * rem, 'text-anchor': 'end' }, fmtInt(v)));
    for (let v = 10; v <= right; v += 10) if (v === right || px(right) - px(v) > 5 * rem) grid.push(s('text', { x: px(v), y: H - 0.3 * rem, 'text-anchor': v === right ? 'end' : 'middle' }, v === right ? v + ' cleans' : v));
    points = today.cloud.map(p => ({ n: p.n, el: s('circle', { cx: px(p.washes + routine).toFixed(1), cy: py(p.thb).toFixed(1), r: 0.13 * rem }) }));
    const mark = (cls, n, thb, dx, ...lines) => s('g', { cls }, s('circle', { cx: px(n), cy: py(thb), r: 0.32 * rem }), lines.map((text, i) => s('text', { x: dx < 0 ? px(n) + dx * rem : Math.min(px(n) + dx * rem, W - Math.max(...lines.map(l => l.length)) * 0.39 * rem), y: py(thb) + (0.25 + (dx > 0 ? 0.6 : 0) + i * 1.05) * rem, 'text-anchor': dx < 0 ? 'end' : 'start' }, text)));
    const kept = plan.jobs.length - best.lateJobs;
    chosen = mark('embr', cleans.embr, best.thb, 0.7, `Embr’s plan, ${baht(best.thb)}`, `Cheapest that keeps ${best.lateJobs ? `${kept} of ${plan.jobs.length} delivery dates` : 'every delivery date'}`);
    cloud.replaceChildren(...grid, ...points.map(p => p.el), mark('hand', cleans.manual, manual.thb, px(cleans.manual) > 17 * rem ? -0.7 : 0.7, `Planned by hand, ${baht(manual.thb)}`), chosen);
    settle();
  }
  function settle() {
    cancelAnimationFrame(frame); frame = 0;
    for (const p of points) p.el.style.visibility = '';
    chosen.style.visibility = '';
    setText(tried, `${fmtInt(plan.scenarios)} plans, running cost in THB`);
  }
  function replay() {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return settle();
    cancelAnimationFrame(frame);
    const from = performance.now();
    chosen.style.visibility = 'hidden';
    const run = t => {
      const n = Math.max(0, (t - from) / 3000) * plan.scenarios;
      if (n >= plan.scenarios) return settle();
      for (const p of points) p.el.style.visibility = p.n <= n ? '' : 'hidden';
      setText(tried, `${fmtInt(Math.max(1, n))} of ${fmtInt(plan.scenarios)} plans`);
      frame = requestAnimationFrame(run);
    };
    run(from);
  }

  // ---------- Right panel ----------
  const lessons = lessonsAt(ctx.now());
  function drawPanel(now) {
    const b = sel, m = machineById.get(b.machine), i = b.steps.findIndex(x => now < x.end), done = i < 0, live = now >= b.start && !done, other = byHand.get(b.id), over = b.deltaE > data.SHADE_LIMIT;
    const least = data.shadeError(data.stepProgress(b.steps[0], b.steps[0].min));
    body.replaceChildren(h('div', { cls: 'kicker' }, 'Batch'), h('h1', {}, swatch(b.shade.hex), b.shade.name),
      h('p', { cls: 'lead' }, done ? `Finished at ${when(b.end)}, ${fmtDur(b.fixedMin - b.embrMin)} inside the recipe time` : live ? `${STEPS[b.steps[i].key].name} until ${fmtTime(b.steps[i].end)}` : `Starts at ${when(b.start)}`),
      rows([['Order', `${b.order}, ${b.buyer}`], ['Fabric', `${b.fabric.code}, ${b.fabric.content}`], ['Weight', `${fmtInt(b.kg)} kg at ${b.fabric.gsm} gsm`],
        ['Machine', `${m.name}, fills ${Math.round((b.kg / m.kg) * 100)}% of ${fmtInt(m.kg)} kg`], ['Runs', `${when(b.start)} to ${when(b.end)}, due ${when(b.due)}`],
        other && ['By hand', `${other.m.name}, ${when(other.start)} to ${when(other.end)}`],
        ['Colour difference', done ? `ΔE ${b.deltaE.toFixed(2)}, limit ${fmt1(data.SHADE_LIMIT)}` : `ΔE ${least.toFixed(2)} expected`, done && over ? 'orange' : null]].filter(Boolean)),
      h('table', { cls: 'steps' }, h('thead', {}, h('tr', {}, h('th', {}, 'Step'), ['Recipe', 'Planned', 'Pump'].map(t => h('th', { cls: 'num' }, t)))),
        h('tbody', {}, b.steps.map((x, k) => h('tr', { cls: live && k === i ? 'live' : null }, h('td', {}, STEPS[x.key].name), h('td', { cls: 'num mute' }, x.fixed + ' min'), h('td', { cls: 'num' }, x.min + ' min'), h('td', { cls: 'num' }, x.hz + ' Hz'))),
          h('tr', { cls: 'sum' }, h('td', {}, 'Whole batch'), h('td', { cls: 'num' }, b.fixedMin + ' min'), h('td', { cls: 'num' }, b.embrMin + ' min'), h('td')))),
      h('h2', { cls: 'learned' }, 'Yesterday made today better'),
      h('table', { cls: 'steps' }, h('thead', {}, h('tr', {}, h('th', {}, 'Finished batch'), h('th', { cls: 'num' }, 'Planned'), h('th', { cls: 'num' }, 'Actual'))),
        h('tbody', {}, lessons.map(l => [h('tr', { cls: 'pair' }, h('td', {}, `${l.b.shade.name}, ${machineById.get(l.b.machine).name}`), h('td', { cls: 'num mute' }, l.plan + ' min'), h('td', { cls: 'num' }, l.b.embrMin + ' min')),
          h('tr', {}, h('td', { cls: 'mute', colspan: 3 }, `${STEPS[l.x.key].short}: ${l.x.min} min, not ${l.was}. The ${fmtTime(l.use.start)} ${low(l.use.shade.name)} gets ${l.now} min.`))]))));
  }
  function drawCall(d, now) {
    const old = d && byHand.get(d.id), evidence = ['See the evidence', () => ctx.go('calls', 'PLAN0'), 'solid'];
    const block = d ? callBlock({ title: `${d.start > now ? 'Start' : 'Started'} the ${fmtTime(d.start)} ${low(d.b.shade.name)} after the ${low(d.before.shade.name)} on ${d.m.name}. No clean needed.`,
      text: `By hand it follows ${low(old.after.name)}, after a 60 min clean.`,
      buttons: [evidence, ['Open machine', () => ctx.go('twin', d.m.id)]] })
      : callBlock({ title: `Run the ${fmtDate(DAY0)} plan.`, text: `It costs ${baht(manual.thb - best.thb)} less over the day.`, buttons: [evidence, ['Open machine', () => ctx.go('twin', sel.machine)]] });
    panel.querySelector('.call')?.remove(); panel.append(block);
  }

  function update(ms) {
    if (!nowMark || minute === Math.floor(ms / MIN)) return;
    minute = Math.floor(ms / MIN);
    const at = x(ms), rem = remPx(), inside = ms >= DAY0 && ms < END;
    nowMark.style.display = inside ? '' : 'none';
    nowMark.setAttribute('transform', `translate(${at.toFixed(1)} 0)`);
    const edge = at > plot.clientWidth - 2.3 * rem ? 'end' : at < 2.3 * rem + x(DAY0) ? 'start' : 'middle';
    nowMark.lastChild.setAttribute('text-anchor', edge); setText(nowMark.lastChild, 'Now ' + fmtTime(ms));
    const middle = at + (edge === 'end' ? -2 : edge === 'start' ? 2 : 0) * rem;
    for (const t of ticks) t.label.style.visibility = inside && Math.abs(t.x - middle) < 4.4 * rem ? 'hidden' : '';
    for (const b of bars) {
      const done = b.item.end <= ms && b.item.id !== sel.id;
      b.rect.style.opacity = done ? DONE : ''; b.el.classList.toggle('next', Boolean(b.item.next) && b.item.start > ms);
      if (b.label) b.label.style.fill = ink(b.item.b.shade.hex, done ? DONE : 1);
    }
    const key = sel.id + sel.steps.findIndex(s => ms < s.end) + (ms >= sel.start), d = decisionAt(ms), dKey = d ? d.id + (d.start > ms) : 'plan';
    if (key !== panelKey) { panelKey = key; drawPanel(ms); }
    if (dKey !== callKey) { callKey = dKey; drawCall(d, ms); }
  }
  function open(next) {
    const m = machineById.get(next) || machineById.get(ctx.machine);
    ctx.machine = m.id; sel = data.stateAt(m.id, ctx.now()).batch; all = all || m.kg < 300; panelKey = null;
    draw();
  }

  const watch = new ResizeObserver(() => { draw(); drawCloud(); });
  watch.observe(plot); watch.observe(cloud.parentNode);
  open(id);
  return { update, open, destroy() { watch.disconnect(); cancelAnimationFrame(frame); } };
}
