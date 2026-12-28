import { h, s, setText, dot, callBlock, scale, path, remPx } from '../ui.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const FULL = { speed: 340, turn: 2.05 }; // fabric speed and turn time at 50 Hz, as in stateAt
const since = new Map(); // when each machine went back to its operator
const isFull = step => step.hz >= 48; // same line as pumpCall
const lower = x => x[0].toLowerCase() + x.slice(1);

export function mount(root, ctx) {
  const D = ctx.data, { fmtTime, fmt1, fmt2, fmtInt } = D;
  const thb = x => 'THB ' + (x < 20 ? fmt1(x) : fmtInt(x)), kgs = kg => `${fmtInt(kg)} kg`, pct = x => Math.round(x * 100) + '%';
  let id, m, shown = null, wasHanded = false, picked = null, geo = null, law = null, model = null, gone = false, at = D.now();
  root.classList.add('with-side');

  // ---------- Left: every pump ----------
  const sizes = [...new Set(D.machines.map(x => x.kg))];
  const counts = [['blue', 'Slowed by Embr'], ['white', 'Full power for dye'], ['grey', 'Waiting for fabric'], ['orange', 'With the operator']].map(([tone, label]) => {
    const n = h('span', {}); return { n, row: h('div', {}, dot(tone), h('span', {}, label), n) };
  });
  const items = D.machines.map(x => {
    const fill = h('i', {}), hz = h('span', { cls: 'hz' });
    return { m: x, fill, hz, btn: h('button', { tabindex: -1, onclick: () => { ctx.go('pumps', x.id); scrollTo(0, 0); } }, h('span', {}, x.no), h('span', { cls: 'bar' }, fill), hz) };
  });
  const list = h('nav', { cls: 'list', 'aria-label': 'Pumps by machine size', onkeydown: e => {
    const i = items.findIndex(x => x.btn === document.activeElement), last = items.length - 1;
    const to = { ArrowDown: Math.min(last, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: last }[e.key];
    if (to == null || i < 0) return;
    e.preventDefault(); items[i].btn.tabIndex = -1; items[to].btn.tabIndex = 0; items[to].btn.focus();
  } }, sizes.map(kg => h('section', {}, h('h3', {}, kgs(kg)), items.filter(x => x.m.kg === kg).map(x => x.btn))));
  const side = h('aside', { cls: 'side' }, h('h2', {}, `${D.machines.length} main pumps`), h('div', { cls: 'counts' }, counts.map(c => c.row)), list);

  // ---------- Centre ----------
  const title = h('h1', {}), sub = h('p', { cls: 'mute' });
  const key = (cls, text) => h('span', {}, h('i', { cls }), text);
  const readName = h('b', {}), readVals = h('span', {}), readWhy = h('div', { cls: 'mute' });
  const plot = h('div', { cls: 'plot' }), lawPlot = h('div', { cls: 'plot' }), stage = h('div', { cls: 'stage card' }), stageText = h('span', {});
  const figure = label => { const v = h('b', {}), n = h('span', { cls: 'mute' }); return { v, n, el: h('div', {}, h('div', { cls: 'mute' }, label), h('div', {}, v, ' ', n)) }; };
  const power = figure('All pumps now'), saved = figure('Saved in 24 hours'), perKg = figure('Pump energy per kg');
  const paceThb = D.fmtThbM(D.YEAR.paceThb), topThb = D.fmtThbM(D.YEAR.halfSpeedThb);
  const modelBox = h('section', {}, h('h2', {}, 'The pump and its loop'), h('div', { cls: 'keys' }, stageText), stage);
  const centre = h('section', { cls: 'centre' },
    h('div', { cls: 'batch' },
      h('header', {}, h('div', {}, title, sub), h('div', { cls: 'keys' }, key('k-fixed', 'Fixed speed, 50 Hz'), key('k-embr', 'Embr’s speed'), key('k-min', 'Lowest allowed'))),
      h('div', { cls: 'read' }, h('div', {}, readName, readVals), readWhy), plot),
    h('div', { cls: 'pair' },
      h('section', {}, h('h2', {}, 'Pump power falls with the cube of speed'), h('div', { cls: 'keys' }, key('k-main', 'With drive and motor losses'), key('k-ideal', 'Pump law')), lawPlot), modelBox),
    h('div', { cls: 'mill' }, power.el, saved.el, perKg.el,
      h('div', { cls: 'pace' }, h('div', {}, h('span', {}, h('span', { cls: 'mute' }, 'Saving '), h('b', {}, paceThb), h('span', { cls: 'mute' }, ' a year')), h('span', { cls: 'mute' }, `${topThb} ceiling`)),
        h('div', { cls: 'track', role: 'img', 'aria-label': `Savings pace ${paceThb} a year, against a ceiling of ${topThb} with every pump at half speed` }, h('i', { style: { width: (D.YEAR.paceThb / D.YEAR.halfSpeedThb) * 100 + '%' } })))));

  // ---------- Right: this pump ----------
  const pick = h('select', { 'aria-label': 'Choose a machine', onchange: () => ctx.go('pumps', pick.value) },
    sizes.map(kg => h('optgroup', { label: kgs(kg) }, D.machines.filter(x => x.kg === kg).map(x => h('option', { value: x.id }, x.name)))));
  const lead = h('p', { cls: 'lead' }), nowHead = h('th', { cls: 'num' });
  const reads = ['Speed', 'Power', 'Nozzle pressure', 'Water flow', 'Fabric speed', 'One turn of fabric', 'Cost an hour'].map(label => {
    const note = label === 'Nozzle pressure' ? h('small', {}) : null, a = h('td', { cls: 'num' }), b = h('td', { cls: 'num mute' });
    return { a, b, note, row: h('tr', {}, h('td', {}, label, note), a, b) };
  });
  const chain = ['Measure', 'Embr decides', 'Limit check', 'Inverter acts'].map((label, i) => {
    const v = h('span', {}); return { v, row: h('li', {}, h('span', { cls: 'n' }, i + 1), h('span', { cls: 'mute' }, label), v) };
  });
  const evidence = () => {
    const t = D.now();
    ctx.go('calls', D.pumpCall(id, t).callId || D.callsBetween(t - 2 * DAY, t).find(c => c.machine === id)?.id);
  };
  const hand = () => { D.handed.has(id) ? D.handed.delete(id) : D.handed.add(id); update(D.now()); };
  const call = callBlock({ title: '', text: '', buttons: [['See the evidence', evidence, 'solid'], ['Hand back to operator', hand, 'line']] });
  const callTitle = call.querySelector('h1'), callText = call.querySelector('p'), handBtn = call.querySelector('.line');
  const panel = h('aside', { cls: 'panel' }, h('div', { cls: 'panel-body' },
    h('div', { cls: 'kicker' }, 'Main pump'), h('h1', {}, pick), lead,
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Reading'), nowHead, h('th', { cls: 'num' }, 'Fixed speed'))), h('tbody', {}, reads.map(r => r.row))),
    h('h2', {}, 'How a command reaches the pump'), h('ol', { cls: 'steps' }, chain.map(p => p.row)),
    h('p', { cls: 'mute safe' }, 'LVW’s dye master sets the limits. If a sensor or the link fails, the machine returns to its original control.')), call);
  root.append(side, centre, panel);

  // ---------- Batch chart ----------
  // A clean runs straight into the next batch, so the two share one picture.
  const batchOf = st => st.status === 'washing' ? { ...st.next, id: st.block.id, start: st.block.start, steps: [...st.block.steps, ...st.next.steps] } : st.block || st.next;
  const cutAt = () => (D.handed.has(id) ? since.get(id) : Infinity);
  const hzOf = step => (step.end > cutAt() ? 50 : step.hz);
  const current = () => shown.steps.find(z => at < z.end) || shown.steps.at(-1);

  function readStep(step) {
    const hz = hzOf(step), S = D.STEPS[step.key];
    setText(readName, S.name);
    setText(readVals, `${fmtTime(step.start)} to ${fmtTime(step.end)}, ${step.min} min. ${hz} Hz, ${fmt1(D.pumpKw(m, hz))} kW, ${fmt2(D.pressureAt(m, hz))} bar where ${fmt2(D.pressureAt(m, S.minHz))} is needed.`);
    setText(readWhy, S.why);
  }

  function drawBatch() {
    const px = remPx(), W = plot.clientWidth, H = plot.clientHeight;
    if (!W || !H) return;
    const { steps, start: t0, end: t1 } = shown, L = 2.1 * px, R = W - 0.2 * px, x = scale(t0, t1, L, R), wide = z => x(z.end) - x(z.start);
    const tight = steps.some(z => wide(z) < (D.STEPS[z.key].short.length * 0.4 + 0.4) * px);
    const rowsOf = !tight ? 1 : W < 30 * px ? 3 : 2, top = 1.7 * px, names = (0.45 + 0.9 * rowsOf) * px, lanes = H - top - names - 2.95 * px, y1 = top + lanes * 0.66, top2 = y1 + names + 1.6 * px, y2 = H - 1.35 * px;
    const y = scale(20, 50, y1, top), max = D.pressureAt(m, 50) * 1.08, yb = scale(0, max, y2, top2), bar = hz => yb(D.pressureAt(m, hz));
    const cut = Math.max(t0, cutAt()), run = steps.filter(z => z.start < cut).map(z => ({ a: z.start, b: Math.min(z.end, cut), hz: z.hz }));
    const step = f => run.flatMap(g => [[x(g.a), f(g.hz)], [x(g.b), f(g.hz)]]);
    const low = f => path(steps.flatMap(z => { const v = f(D.STEPS[z.key].minHz); return [[x(z.start), v], [x(z.end), v]]; }));
    const back = f => path([...(run.length ? [step(f).at(-1)] : []), [x(cut), f(50)], [x(t1), f(50)]]);
    const series = () => [
      run.length ? [s('path', { d: path([...step(y), [x(run.at(-1).b), y(50)], [L, y(50)]]) + 'Z', cls: 'unused' }), s('path', { d: path(step(y)), cls: 'embr' }), s('path', { d: path(step(bar)), cls: 'embr' })] : null,
      cut < t1 ? [s('path', { d: back(y), cls: 'embr back' }), s('path', { d: back(bar), cls: 'embr back' })] : null,
    ];
    const hour = HOUR * (((R - L) * HOUR) / (t1 - t0) < 3 * px ? 2 : 1), ticks = [];
    for (let t = Math.ceil(t0 / hour) * hour; x(t) < R - 1.1 * px; t += hour) ticks.push({ at: x(t), el: s('text', { x: x(t), y: H - 0.2 * px, 'text-anchor': 'middle' }, fmtTime(t)) });
    const fulls = [];
    for (const z of steps) if (isFull(z) && z.start < cut) fulls.at(-1)?.end === z.start ? (fulls.at(-1).end = z.end) : fulls.push({ start: z.start, end: z.end });
    const clip = s('rect', { x: 0, y: 0, width: 0, height: H }), nowLine = s('path', { cls: 'now' }), nowText = s('text', { y: H - 0.2 * px, cls: 'strong', 'text-anchor': 'middle' });
    const dots = [y, bar].map(f => ({ f, el: s('circle', { r: 0.26 * px, cls: 'dotnow' }) }));
    const labels = steps.filter(z => z.end <= cut && !isFull(z) && wide(z) > 4 * px).map(z => {
      const mid = (x(z.start) + x(z.end)) / 2, long = wide(z) > 7 * px;
      return { at: mid, half: (long ? 3.1 : 1.9) * px, el: s('text', { x: mid, y: (y(50) + y(z.hz)) / 2 + 0.25 * px, 'text-anchor': 'middle', cls: 'soft' }, pct(1 - D.realPower(z.hz)) + (long ? ' less power' : ' less')) };
    });
    const grid = (v, f) => s('line', { x1: L, x2: R, y1: f(v), y2: f(v), cls: 'grid' }), tick = (v, f, text) => s('text', { x: L - 0.5 * px, y: f(v) + 0.25 * px, 'text-anchor': 'end' }, text);
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': `Pump speed and nozzle pressure through the batch on ${m.name}, ${fmtTime(t0)} to ${fmtTime(t1)}. ${steps.map(z => `${D.STEPS[z.key].name} ${hzOf(z)} Hz`).join(', ')}. The fixed speed is 50 Hz.` },
      s('defs', {}, s('clipPath', { id: 'pumps-past' }, clip)),
      fulls.map(f => [s('rect', { x: x(f.start), y: top, width: x(f.end) - x(f.start), height: y2 - top, cls: 'band' }),
        s('text', { x: Math.min((x(f.start) + x(f.end)) / 2, R - 5 * px), y: top - 0.6 * px, 'text-anchor': 'middle', cls: 'strong' }, 'Full power, dye is going in')]),
      s('text', { x: 0, y: top - 0.85 * px }, 'Pump speed, Hz'), s('text', { x: 0, y: top2 - 0.75 * px }, 'Nozzle pressure, bar'),
      [20, 30, 40].map(v => grid(v, y)), [20, 30, 40, 50].map(v => tick(v, y, v)),
      [0.5, 1].filter(v => v <= m.bar).map(v => [grid(v, yb), tick(v, yb, v.toFixed(1))]), grid(0, yb),
      steps.slice(1).flatMap(z => [[top, y1], [top2, y2]].map(([a, b]) => s('line', { x1: x(z.start), x2: x(z.start), y1: a, y2: b, cls: 'grid' }))),
      [y, bar].map(f => [s('path', { d: low(f), cls: 'min' }), s('path', { d: path([[L, f(50)], [R, f(50)]]), cls: 'fixed' })]),
      s('g', { cls: 'ahead' }, series()), s('g', { 'clip-path': 'url(#pumps-past)' }, series()), labels.map(l => l.el),
      steps.map((z, i) => { const end = tight && i === steps.length - 1; return s('text', { x: end ? R : (x(z.start) + x(z.end)) / 2, y: y1 + (1.05 + 0.9 * (i % rowsOf)) * px, 'text-anchor': end ? 'end' : 'middle', cls: 'soft' }, D.STEPS[z.key].short); }),
      ticks.map(t => t.el), nowLine, dots.map(d => d.el), nowText);
    const show = z => () => { picked = z; readStep(z); }, hide = () => { picked = null; readStep(current()); };
    plot.replaceChildren(svg, h('div', { cls: 'hits' }, steps.map(z => h('button', {
      style: { left: x(z.start) + 'px', width: wide(z) + 'px', top: top + 'px', height: y2 - top + 'px' }, onpointerenter: show(z), onpointerleave: hide, onfocus: show(z), onblur: hide, onclick: show(z),
      'aria-label': `${D.STEPS[z.key].name}, ${hzOf(z)} Hz, ${fmt1(D.pumpKw(m, hzOf(z)))} kW, ${fmt2(D.pressureAt(m, hzOf(z)))} bar, ${z.min} minutes. ${D.STEPS[z.key].why}` }))));
    picked = null;
    geo = { px, L, R, x, top, y1, top2, y2, clip, nowLine, nowText, dots, ticks, labels };
  }

  function moveNow(st) {
    if (!geo) return;
    const { px, L, R, x, top, y1, top2, y2, clip, nowLine, nowText, dots, ticks, labels } = geo, live = !!st.block, X = Math.min(R, Math.max(L, x(at)));
    clip.setAttribute('width', live ? X : 0);
    nowLine.setAttribute('d', `M${X} ${top}V${y1}M${X} ${top2}V${y2}`);
    for (const l of labels) l.el.style.display = live && Math.abs(l.at - X) < l.half ? 'none' : '';
    setText(nowText, live ? `Now ${fmtTime(at)}` : `Starts ${fmtTime(shown.start)}`);
    const tx = Math.min(R - 2.3 * px, Math.max(L + 1.6 * px, X));
    nowText.setAttribute('x', tx);
    for (const t of ticks) t.el.style.display = Math.abs(t.at - tx) < 4.1 * px ? 'none' : '';
    for (const d of dots) { d.el.style.display = live ? '' : 'none'; d.el.setAttribute('cx', X); d.el.setAttribute('cy', d.f(Math.min(50, st.hz))); }
  }

  // ---------- Pump law ----------
  function drawLaw() {
    const px = remPx(), W = lawPlot.clientWidth, H = lawPlot.clientHeight;
    if (!W || !H) return;
    const L = 2.6 * px, R = W - 0.4 * px, top = 0.6 * px, base = H - 1.5 * px, x = scale(20, 50, L, R), y = scale(0, 1, base, top);
    const curve = f => path(Array.from({ length: 61 }, (_, i) => [x(20 + i / 2), y(f(20 + i / 2))]));
    const drop = s('line', { y2: base, cls: 'now' }), mark = s('circle', { r: 0.3 * px }), a = s('text', { y: base - 1.45 * px, cls: 'strong' }), b = s('text', { y: base - 0.5 * px });
    const half = D.idealPower(25), hx = x(25), hy = y(half), split = `${fmt1(half * 100)}% by the pump law, ${pct(D.realPower(25))} with drive losses`;
    lawPlot.replaceChildren(s('svg', { width: W, height: H, role: 'img', 'aria-label': `Pump power against pump speed, 20 to 50 Hz. Half speed, 25 Hz, takes ${split}.` },
      [0, 0.5, 1].map(v => [s('line', { x1: L, x2: R, y1: y(v), y2: y(v), cls: 'grid' }), s('text', { x: L - 0.5 * px, y: y(v) + 0.25 * px, 'text-anchor': 'end' }, pct(v))]),
      [20, 25, 30, 35, 40, 45, 50].map(v => s('text', { x: x(v), y: H - 0.2 * px, 'text-anchor': v === 50 ? 'end' : 'middle' }, v === 50 ? '50 Hz' : v)),
      s('path', { d: curve(D.idealPower), cls: 'ideal' }), s('path', { d: curve(D.realPower), cls: 'main' }),
      s('line', { x1: hx, x2: hx, y1: hy, y2: y(0.64), cls: 'lead' }), s('circle', { cx: hx, cy: hy, r: 0.24 * px, cls: 'half' }),
      s('text', { x: L + 0.5 * px, y: y(0.64) - 1.55 * px, cls: 'strong' }, `Half speed, ${fmt1((1 - half) * 100)}% less power`), s('text', { x: L + 0.5 * px, y: y(0.64) - 0.5 * px }, split),
      drop, mark, a, b));
    law = { px, x, y, drop, mark, a, b };
  }
  function moveLaw(live, tone, when) {
    if (!law) return;
    const { px, x, y, drop, mark, a, b } = law, hz = Math.min(50, live.hz), X = x(hz), Y = y(D.realPower(hz)), left = hz > 37.5;
    for (const k of ['x1', 'x2']) drop.setAttribute(k, X);
    drop.setAttribute('y1', Y); mark.setAttribute('cx', X); mark.setAttribute('cy', Y); mark.setAttribute('class', 'mark ' + tone);
    for (const t of [a, b]) { t.setAttribute('x', left ? X - 0.5 * px : x(Math.max(34, hz)) + 0.5 * px); t.setAttribute('text-anchor', left ? 'end' : 'start'); }
    setText(a, `This pump ${when}`);
    setText(b, `${fmt1(hz)} Hz, ${hz > 49.7 ? 'full' : pct(D.realPower(hz))} power`);
  }

  // ---------- Every second ----------
  function update(ms) {
    at = ms;
    for (const x of D.handed) if (!since.has(x)) since.set(x, ms);
    for (const x of since.keys()) if (!D.handed.has(x)) since.delete(x);
    const mill = D.millAt(ms), day = D.pumpDay(ms), tally = [0, 0, 0, 0];
    mill.states.forEach((st, i) => {
      const it = items[i], waiting = !st.step, tone = D.handed.has(st.m.id) ? 3 : waiting ? 2 : isFull(st.step) ? 1 : 0;
      tally[tone]++;
      it.fill.style.width = Math.min(100, st.hz * 2) + '%'; it.fill.className = ['blue', 'white', 'grey', 'orange'][tone];
      setText(it.hz, waiting ? fmtTime(st.next.start) : Math.round(st.hz) + ' Hz'); it.hz.classList.toggle('mute', waiting);
    });
    counts.forEach((c, i) => { setText(c.n, tally[i]); c.row.hidden = !tally[i]; });

    const st = mill.states[m.no - 1], live = st.step ? st : D.stateAt(id, st.next.start + 1), handed = D.handed.has(id), batch = batchOf(st);
    const when = st.step ? 'now' : `from ${fmtTime(st.next.start)}`, tone = handed ? 'orange' : isFull(live.step) ? 'white' : 'blue';
    if (!shown || shown.id !== batch.id || handed !== wasHanded) { shown = batch; wasHanded = handed; drawBatch(); }
    if (!picked) readStep(current());
    moveNow(st); moveLaw(live, tone, when);

    const b = st.status === 'washing' ? st.next : batch, cloth = `${b.shade.name}, ${kgs(b.kg)}. ${b.fabric.name}, ${b.fabric.code}`;
    setText(sub, batch === st.block ? cloth : `Next: ${cloth}`);
    setText(lead, st.step ? `${st.stepName}, ${D.fmtDur(st.minutesLeft)} left` : `Ready for ${lower(b.shade.name)} at ${fmtTime(b.start)}`);
    setText(nowHead, st.step ? 'Now' : `From ${fmtTime(st.next.start)}`);
    const rate = D.rateAt(st.step ? ms : st.next.start);
    [[`${fmt1(live.hz)} Hz`, '50 Hz'], [`${fmt1(live.kw)} kW`, `${fmt1(m.fullKw)} kW`], [`${fmt2(live.bar)} bar`, `${fmt2(m.bar)} bar`], [`${fmtInt(live.flow)} m³/h`, `${fmtInt(m.flow)} m³/h`],
      [`${fmtInt(live.fabricSpeed)} m/min`, `${FULL.speed} m/min`], [`${fmt2(live.cycle)} min`, `${fmt2(FULL.turn)} min`], [thb(live.kw * rate), thb(m.fullKw * rate)]]
      .forEach(([a, c], i) => { setText(reads[i].a, a); setText(reads[i].b, c); });
    reads[0].a.classList.toggle('orange', handed);
    setText(reads[2].note, `Lowest allowed ${fmt2(live.needBar)}`);
    [st.step ? `${fmt2(st.bar)} bar, ${fmt1(st.temp)} °C` : `Fabric due ${fmtTime(st.next.start)}`, handed ? 'Paused, still measuring' : `${live.step.hz} Hz for this step`,
      handed ? 'Original control, 50 Hz' : `${live.S.minHz} to 50 Hz, LVW’s controller`, st.step ? `${fmt1(st.hz)} Hz, ${fmt1(st.kw)} kW` : `Starts at ${fmtTime(st.next.start)}`].forEach((t, i) => setText(chain[i].v, t));
    const c = D.pumpCall(id, ms);
    setText(callTitle, c.title); setText(callText, c.text); setText(handBtn, handed ? 'Give Embr control' : 'Hand back to operator');

    setText(power.v, `${fmtInt(mill.pumpKw)} kW`); setText(power.n, `${fmtInt(mill.fixedKw)} kW at fixed speed`);
    setText(saved.v, `THB ${fmtInt(Math.round(day.savedThb / 100) * 100)}`); setText(saved.n, `${fmtInt(day.savedKwh)} kWh`);
    setText(perKg.v, `${fmt2(day.kwhPerKg)} kWh`); setText(perKg.n, `${fmt2(day.fixedKwhPerKg)} before`);
    setText(stageText, st.step ? `${fmt1(st.hz)} Hz, ${fmtInt(st.flow)} m³/h, ${fmt2(st.bar)} bar at the nozzle` : `Waiting for fabric, starts ${fmtTime(st.next.start)}`);
    model?.update({ shadeHex: st.shadeHex, exhaustion: st.exhaustion, level: st.level, hz: st.hz, running: !!st.step, temp: st.temp });
  }

  function open() {
    id = ctx.machine; m = D.machineById.get(id); shown = null;
    pick.value = id; setText(title, `${m.name} pump`);
    for (const x of items) { const on = x.m === m; on ? x.btn.setAttribute('aria-current', 'true') : x.btn.removeAttribute('aria-current'); x.btn.tabIndex = on ? 0 : -1; }
    const box = list.getBoundingClientRect(), row = items[m.no - 1].btn.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) list.scrollTop += row.top - box.top - box.height / 2;
    update(D.now());
  }
  open();

  const sizer = new ResizeObserver(() => { drawBatch(); drawLaw(); update(D.now()); });
  sizer.observe(plot); sizer.observe(lawPlot);
  import('../three/machine.js').then(({ createMachine }) => {
    if (gone) return;
    // shortcut: from 420px createMachine draws boxed labels that cover the pump, drop this check when it places them clear of the model
    model = createMachine(stage, { view: 'pump', labels: stage.clientWidth < 420 ? [{ part: 'pump', text: 'Main pump' }, { part: 'nozzle', text: 'Nozzle' }] : [] });
    update(D.now());
  }).catch(() => modelBox.remove());

  return { update, open, destroy() { gone = true; sizer.disconnect(); model?.destroy(); } };
}
