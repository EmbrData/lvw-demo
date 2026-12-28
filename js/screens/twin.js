import { h, s, setText, swatch, rows, callBlock, scale, path, remPx } from '../ui.js';

const ASK = {
  scour: 'Is the peroxide used up?', neutral: 'Is the peroxide gone?', disperse: 'Has the polyester stopped taking dye?', dye: 'Is the dye step finished?',
  fix: 'Has the dye locked in?', rinse1: 'Has the rinse done its job?', soap: 'Is the loose dye out?', rinse2: 'Is the bath clear?', soft: 'Is the softener in the fabric?',
};
const DYEING = ['disperse', 'dye', 'fix'];
const low = x => x[0].toLowerCase() + x.slice(1);
const pct = x => Math.max(1, Math.round(x)) + '%';
const grams = x => (x < 0.1 ? Math.max(0.1, x * 1000).toFixed(1) + ' mg/L' : x.toFixed(2) + ' g/L');
const kilos = x => Math.max(1, Math.round(x)).toLocaleString('en-US') + ' kg';
const total = (steps, k) => steps.reduce((a, x) => a + x[k], 0);

export function mount(root, ctx) {
  const { data } = ctx, { machines, machineById, fmtTime, fmtInt, fmt1, fmt2 } = data;
  let id = ctx.machine, c, dead = false, house, cutaway, houseKey = '', panelKey = '', chartKey = '', chart;

  // ---------- Layout ----------
  const view = h('div', { cls: 'view' }), title = h('div', { cls: 'title' }, h('h1', {}, 'Dyehouse twin'), h('p', { cls: 'lead' }, `${machines.length} chambers, checked against the model every second`));
  const ask = h('h2'), signalName = h('span', { cls: 'mute' }), svg = s('svg', { role: 'img' });
  const choices = [0, 1, 2].map(() => ({ key: h('i'), name: h('span'), result: h('td'), kwh: h('td', { cls: 'num' }), row: h('tr') }));
  for (const x of choices) x.row.append(h('td', {}, x.key, x.name), x.result, x.kwh);
  const day = h('p', { cls: 'mute day' });
  const picker = h('select', { 'aria-label': 'Machine', onchange: e => ctx.go('twin', e.target.value) },
    [...new Set(machines.map(m => m.kg))].map(kg => h('optgroup', { label: `${fmtInt(kg)} kg` }, machines.filter(m => m.kg === kg).map(m => h('option', { value: m.id }, m.name)))));
  const load = h('span'), model = h('div'), cut = h('div', { cls: 'cut card' }, model), detail = h('div'), means = h('p', { cls: 'means' }, h('b'), h('span'));
  const phaseName = h('span', { cls: 'mute' }), phaseText = h('span'), strip = h('div', { cls: 'strip', role: 'img' }), stepName = h('span'), stepEnd = h('span', { cls: 'mute' });
  const call = callBlock({ title: '', text: '', buttons: [
    ['See the evidence', () => ctx.go('calls', c.callId), 'solid'],
    ['Hand back to operator', () => { data.handed.has(id) ? data.handed.delete(id) : data.handed.add(id); update(ctx.now()); }],
  ] });
  const [callTitle, callText, hand] = ['h1', 'p', '.btn.line'].map(q => call.querySelector(q));
  root.append(
    h('section', { cls: 'centre' }, h('div', { cls: 'scene' }, view, title),
      h('div', { cls: 'lower' },
        h('section', { cls: 'chart' }, h('header', {}, ask, signalName), h('div', { cls: 'plot' }, svg)),
        h('section', { cls: 'choices' }, h('h2', {}, 'Three choices, run on the twin'),
          h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Choice'), h('th', {}, `Shade, limit ΔE ${fmt1(data.SHADE_LIMIT)}`), h('th', { cls: 'num' }, 'Pump use'))), h('tbody', {}, choices.map(x => x.row))), day))),
    h('aside', { cls: 'panel' }, h('div', { cls: 'panel-body' },
      h('div', { cls: 'kicker pair' }, h('span', {}, 'Machine'), load), h('h1', {}, picker), cut, detail, means,
      h('div', { cls: 'pair' }, phaseName, phaseText), strip, h('div', { cls: 'pair' }, stepName, stepEnd)), call));

  // ---------- 3D ----------
  import('../three/dyehouse.js').then(mod => {
    if (dead) return;
    house = mod.createDyehouse(view, { machines, heroId: id, onSelect: x => ctx.go('twin', x) });
    houseKey = ''; update(ctx.now());
  }).catch(console.error);
  import('../three/machine.js').then(mod => {
    if (dead) return;
    cutaway = mod.createMachine(model, { view: 'whole', labels: [{ part: 'sensor', text: 'Dye sensor', tone: 'alert' }, { part: 'dosing', text: 'Dosing' }, { part: 'nozzle', text: 'Nozzle' }, { part: 'pump', text: 'Pump' }] });
    update(ctx.now());
  }).catch(console.error);

  function callouts(st, mill, ms) {
    const { S } = st, recipe = st.step && data.signalAt(st.block.wash ? { shade: data.shades[0] } : st.block, { ...st.step, min: st.step.fixed }, st.minute);
    const timed = st.step && st.step.fixed !== st.step.min;
    const text = timed ? `${S.signal} ${pct(st.signal)}` + (pct(recipe) === pct(st.signal) ? '' : `, recipe expects ${pct(recipe)}`)
      : st.step ? `${S.name}, done at ${fmtTime(st.step.end)}` : `${st.next.shade.name} starts at ${fmtTime(st.next.start)}`;
    const next = (list, f) => list.reduce((a, b) => (f(b) < f(a) ? b : a));
    const last = next(mill.done, b => -b.end);
    const alkali = next(data.allBatches.filter(b => b.end > ms).flatMap(b => b.steps.filter(x => x.key === 'dye' && x.end > ms).map(x => ({ at: x.end, id: b.machine }))), x => x.at);
    const out = next(mill.states.filter(x => x.next).map(x => x.next), b => b.start);
    const big = ['M78', 'M77'].filter(x => x !== id).map(x => mill.states[machineById.get(x).no - 1]);
    const list = [
      { target: id, title: st.m.name, text, tone: 'alert' },
      { target: 'dosing', title: 'Dosing room', text: `alkali for ${machineById.get(alkali.id).name.toLowerCase()} at ${fmtTime(alkali.at)}` },
      { target: 'lab', title: 'Colour lab', text: `last batch ΔE ${fmt2(last.deltaE)}` },
      { target: 'stenter', title: 'Stenters', text: `${last.shade.name.toLowerCase()}, ${kilos(last.kg)}` },
      { target: 'greige', title: 'Greige store', text: `${kilos(out.kg)} out at ${fmtTime(out.start)}` },
      ...big.map(x => ({ target: x.m.id, title: x.m.name, text: x.block && !x.block.wash ? `${x.batch.shade.name.toLowerCase()}, ${low(x.S.short)}` : `${x.next.shade.name.toLowerCase()} at ${fmtTime(x.next.start)}` })),
    ];
    return view.clientWidth < 40 * remPx() ? list.slice(0, 3) : list;
  }

  // ---------- Chart ----------
  function drawChart(W, H) {
    const { batch, step, S, started, done, options } = c, r = remPx(), max = Math.max(step.fixed, step.min), high = Math.min(100, Math.ceil(c.top * 0.106) * 10), rung = high > 90 ? 25 : 20, early = step.fixed - step.min;
    const L = 1.9 * r, R = W - 0.3 * r, T = 1.35 * r, B = H - 1.35 * r, x = scale(0, max * 1.04, L, R), y = scale(0, high, B, T);
    const curve = to => path(Array.from({ length: 81 }, (_, i) => (i / 80) * to).map(t => [x(t), y(data.signalAt(batch, step, t))]));
    const mark = t => y(data.signalAt(batch, step, t)), text = (tx, ty, str, props) => s('text', { x: tx, y: ty, ...props }, str);
    const every = max > 60 ? 20 : 10, ticks = Array.from({ length: Math.floor(max / every) + 1 }, (_, i) => i * every);
    const live = s('path', { cls: 'live' }), now = s('circle', { r: 0.26 * r, cls: 'now' }), nowText = text(0, 0, '', { cls: 'bright' });
    const embr = text(0, 0.85 * r, `Embr, minute ${step.min}`, { cls: 'embr' }), fixed = text(0, 0.85 * r, `Fixed recipe, minute ${step.fixed}`, { cls: 'fixed' });
    const x0 = x(Math.min(step.min, step.fixed)), x1 = x(max), soon = options[1].minute;
    const wait = [early > 0 ? `${early} min with` : `${-early} more min`, early > 0 ? 'little gained' : 'to lock in the dye'].map((str, i) => text(0, (T + B) / 2 + (0.6 + i) * r, str, { cls: 'bright' }));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren(
      ...Array.from({ length: Math.floor(high / rung) + 1 }, (_, i) => i * rung).flatMap(v => [s('line', { x1: L, x2: R, y1: y(v), y2: y(v), cls: 'grid' }), text(L - 0.6 * r, y(v) + 0.25 * r, v, { 'text-anchor': 'end' })]),
      ...ticks.map((t, i) => text(x(t), H - 0.2 * r, i === ticks.length - 1 ? `${t} min` : t, { 'text-anchor': i ? 'middle' : 'start' })),
      s('rect', { x: x0, y: T, width: x1 - x0, height: B - T, cls: 'wait' }), s('path', { d: curve(max * 1.04), cls: 'expect' }),
      s('line', { x1: x(step.fixed), x2: x(step.fixed), y1: T, y2: B, cls: 'fixed' }), s('line', { x1: x(step.min), x2: x(step.min), y1: T, y2: B, cls: 'embr' }),
      live, s('circle', { cx: x(soon), cy: mark(soon), r: 0.2 * r, cls: 'soon' }), s('circle', { cx: x(step.min), cy: mark(step.min), r: 0.26 * r, cls: 'embr' }), now, nowText, embr, fixed, ...wait);
    // The later marker's label sits at the right edge; the earlier one ends at its line, or before that label.
    const [first, second] = early > 0 ? [embr, fixed] : [fixed, embr], w = el => el.getComputedTextLength(), x2 = Math.min(R - w(second), x1 - w(second) / 2);
    second.setAttribute('x', x2); first.setAttribute('x', Math.max(L, Math.min(x0 - w(first) / 2, x2 - r - w(first))));
    const wide = Math.max(...wait.map(w)), inside = wide + r < x1 - x0;
    for (const t of wait) { t.setAttribute('x', inside ? (x0 + x1) / 2 : x0 - 0.6 * r); t.setAttribute('text-anchor', inside ? 'middle' : 'end'); }
    svg.setAttribute('aria-label', `${ask.textContent} ${S.signal} in percent by minute. Embr ends the step at minute ${step.min}, the fixed recipe at minute ${step.fixed}.`);
    const noise = t => 0.009 * high * (Math.sin(t * 2.3 + batch.kg) + 0.6 * Math.sin(t * 5.1));
    return () => {
      const t = c.minute, value = c.signalNow, n = Math.max(2, Math.ceil(t * 4));
      live.setAttribute('d', started ? path(Array.from({ length: n + 1 }, (_, i) => (i / n) * t).map(q => [x(q), y(Math.max(0, data.signalAt(batch, step, q) + noise(q) * Math.min(1, q / 2, (t - q) / 2)))])) : '');
      const nx = x(t), ny = y(value);
      now.setAttribute('cx', nx); now.setAttribute('cy', ny);
      setText(nowText, done ? `Ended at ${pct(value)}` : started ? `Now, ${pct(value)}` : `Starts at ${fmtTime(step.start)}`);
      const right = nx + 1.2 * r + w(nowText) < x0;
      nowText.setAttribute('text-anchor', right ? 'start' : 'end');
      nowText.setAttribute('x', nx + (right ? (started ? 0.7 : 1.7) : -0.5) * r); nowText.setAttribute('y', started ? Math.min(ny + 1.55 * r, B - 0.4 * r) : B - 0.6 * r);
    };
  }

  // ---------- Right panel ----------
  // [reading, live, twin expects] from what the sensors follow in this step. signal is in percent.
  function readings(st, ms) {
    const { m, S, step, block: b } = st, k = step.key, dye = b.shade.dyes.reduce((a, d) => a + d[1], 0) * 1.25; // g/L at 8 litres a kilo
    const top = key => data.plateau(b, key) / 100;
    const drift = (n, amp) => amp * (Math.sin(ms / 6100 + m.no * n) + 0.5 * Math.sin(ms / 1900 + n));
    const inBath = {
      load: ['Fabric loaded', q => kilos(b.kg * q)], unload: ['Fabric still inside', q => kilos(b.kg * (1 - q))],
      scour: ['Peroxide in bath', q => grams(3.2 * (1 - q))], neutral: ['Peroxide in bath', q => grams(0.18 * (1 - q))],
      disperse: ['Dye in bath', q => grams(dye * 0.4 * (1 - q))], dye: ['Dye in bath', q => grams(dye * (1 - q))],
      fix: ['Dye in bath', q => grams(dye * (1 - top('dye') - (top('fix') - top('dye')) * st.progress - (q - st.signal / 100)))],
      rinse1: ['Residue in bath', q => grams((b.shade.salt || 4) * (1 - q))], soap: ['Loose dye in bath', q => grams(dye * (1 - top('fix')) * 0.3 * (1 - q))],
      rinse2: ['Loose dye in bath', q => grams(dye * (1 - top('fix')) * 0.05 * (1 - q))], soft: ['Softener in bath', q => grams(2.5 * (1 - q))],
    }[k];
    const live = Math.max(1, st.signal + drift(1.3, 0.12)), clean = Math.max(1, st.signal);
    return [
      [inBath[0], inBath[1](live / 100), inBath[1](clean / 100)],
      [S.signal, fmt1(live) + '%', fmt1(clean) + '%', 'orange'],
      ['Bath temperature', fmt1(st.temp) + ' °C', fmt1(st.tempExpected) + ' °C'],
      ['pH', fmt2(st.ph), fmt2(Math.round(st.ph * 10) / 10)],
      ['Conductivity', fmt1(st.conductivity) + ' mS/cm', fmt1(salts) + ' mS/cm'],
      ['Fabric speed', fmtInt(st.fabricSpeed) + ' m/min', fmtInt(340 * (step.hz / 50) ** 0.9) + ' m/min'],
    ];
  }
  function meaning(st) {
    const { step, batch, S, started, done, minute } = c, early = step.fixed - step.min, starts = `The twin times the ${low(S.short)} step from ${fmtTime(step.start)}.`;
    if (st.status === 'waiting') return ['Waiting for fabric:', ` due at ${fmtTime(st.next.start)}. ${starts}`];
    if (st.status === 'washing') return ['Being cleaned:', ` ready at ${fmtTime(st.block.end)}. ${starts}`];
    if (done) return ['Coming out:', ` the batch is finished at ${fmtTime(batch.end)}, ${batch.fixedMin - batch.embrMin} minutes sooner than the fixed recipe.`];
    if (!started) return [st.S.why, ' ' + starts];
    const p = pct(data.stepProgress(step, minute) * 100);
    if (early < 0) return [`${pct(c.signalNow)} locked in:`, ` stopping at minute ${step.fixed} would leave dye loose in the bath, so Embr holds the step.`];
    const gain = data.signalAt(batch, step, step.fixed) - data.signalAt(batch, step, step.min);
    return [`${p} of the way there:`, ` the last ${early} minutes of the fixed time would add only ${fmt1(gain)}%.`];
  }
  let cells = [], salts;
  function buildPanel(st) {
    const { batch: b } = c, live = st.block === b, dyeing = b.steps.filter(x => DYEING.includes(x.key)), timed = dyeing.length ? dyeing : b.steps, was = total(timed, 'fixed'), is = total(timed, 'min');
    picker.value = id;
    load.replaceChildren(swatch(b.shade.hex), `${b.shade.name}, ${kilos(b.kg)} of ${b.fabric.code}`);
    if (live) {
      salts = Array.from({ length: 60 }, (_, i) => data.stateAt(id, st.step.start + ((i + 0.5) / 60) * (st.step.end - st.step.start)).conductivity).reduce((a, x) => a + x / 60, 0); // the level it settles around in this step
      cells = readings(st, ctx.now()).map(() => [h('td'), h('td', { cls: 'num' }), h('td', { cls: 'num' })]);
      detail.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Reading'), h('th', { cls: 'num' }, 'Live'), h('th', { cls: 'num' }, 'Twin expects'))), h('tbody', {}, cells.map(x => h('tr', {}, x)))));
    } else {
      cells = [];
      detail.replaceChildren(rows([['Next batch starts', fmtTime(b.start), 'orange'], ['Shade', `${b.shade.name}, ${b.shade.code}`], ['Fabric', `${b.fabric.name}, ${b.fabric.gsm} gsm`], ['Order', b.order], ['Finishes', fmtTime(b.end)], ['Whole batch', `${data.fmtDur(b.embrMin)}, not ${data.fmtDur(b.fixedMin)}`]]));
    }
    setText(phaseName, dyeing.length ? 'Dyeing phase' : 'Whole batch');
    setText(phaseText, `${is} min, not ${was}. ${fmt1((1 - is / was) * 100)}% shorter`);
    const at = live ? st.stepIndex : -1;
    strip.replaceChildren(...b.steps.map((x, i) => h('i', { cls: i < at ? 'past' : i === at ? 'on' : '', style: { flexGrow: x.min }, title: `${data.STEPS[x.key].name}, ${x.min} min` })));
    setText(stepName, live ? `${st.S.name}, step ${at + 1} of ${b.steps.length}` : `${b.steps.length} steps, first ${low(data.STEPS[b.steps[0].key].name)}`);
    strip.setAttribute('aria-label', stepName.textContent);
    setText(stepEnd, live ? `Ends ${fmtTime(st.step.end)}` : `Starts ${fmtTime(b.start)}`);
  }

  // ---------- Every second ----------
  function update(ms) {
    const mill = data.millAt(ms), st = mill.states[machineById.get(id).no - 1];
    c = data.choicesFor(id, ms);
    const { step, S, batch, started, done } = c, name = low(S.short);

    if (house) {
      house.update(new Map(mill.states.map(x => [x.m.id, { status: x.status, shadeHex: x.shadeHex, alert: x.m.id === id, hz: x.hz }])));
      const list = callouts(st, mill, ms), key = JSON.stringify(list);
      if (key !== houseKey) { houseKey = key; house.setCallouts(list); }
    }
    if (cutaway) cutaway.update({ shadeHex: st.shadeHex, exhaustion: st.exhaustion, level: st.level, hz: st.hz, running: !!st.step, temp: st.temp, alertPart: 'sensor' });

    setText(ask, done ? `Did the ${name} step finish?` : started ? ASK[step.key] : `When will the ${name} step be finished?`);
    setText(signalName, S.signal + ', %');
    const W = svg.clientWidth, H = svg.clientHeight, key = [batch.id, step.key, started, done, c.options[1].minute, W, H].join();
    if (W && H) { if (key !== chartKey) { chartKey = key; chart = drawChart(W, H); } chart(); }

    c.options.forEach((o, i) => {
      const x = choices[i], ok = o.deltaE <= data.SHADE_LIMIT;
      x.key.className = 'key ' + o.tone; x.row.className = o.best ? 'best' : '';
      setText(x.name, o.name); setText(x.result, `${ok ? 'Passes' : 'Fails'} at ${fmt2(o.deltaE)}, ends ${fmtTime(o.end)}`); setText(x.kwh, `${fmt1(Math.max(0.1, o.kwh))} kWh`);
    });
    setText(day, `Last 24 hours: ${fmtInt(mill.minutesSaved)} machine minutes saved, cycles ${fmt1(mill.timeCut * 100)}% shorter, ${fmt1(mill.tonnes)} t dyed on the same machines against ${mill.baseTonnes} t before.`);

    const pk = [id, batch.id, st.status, st.stepIndex].join();
    if (pk !== panelKey) { panelKey = pk; buildPanel(st); }
    if (cells.length) readings(st, ms).forEach(([a, b, x, tone], i) => { const [n, l, e] = cells[i]; setText(n, a); setText(l, b); setText(e, x); l.className = 'num ' + (tone || ''); });
    const [lead, rest] = meaning(st);
    setText(means.firstChild, lead); setText(means.lastChild, rest);
    const say = data.twinCall(id, ms);
    setText(callTitle, say.title); setText(callText, say.text);
    setText(hand, data.handed.has(id) ? 'Give Embr control' : 'Hand back to operator');
  }

  const size = new ResizeObserver(() => { if (c) update(ctx.now()); });
  size.observe(svg);
  return {
    update,
    open() { id = ctx.machine; if (house) house.select(id); update(ctx.now()); },
    destroy() { dead = true; size.disconnect(); if (house) house.destroy(); if (cutaway) cutaway.destroy(); },
  };
}
