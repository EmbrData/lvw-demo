import * as d from '../data.js';
import { h, s, setText, dot, swatch, callBlock, scale, path } from '../ui.js';

const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR, PAGE = 60;
const KINDS = { pump: ['Pump speed', 'blue', 'Pump inverters'], step: ['Step timing', 'green', 'Dyeing controllers'], plan: ['Plan', 'purple', 'Dye master'] };
const EXPECTED_DE = d.shadeError(0.98); // a step ends at 98% of where its signal levels off

const kwhNum = x => (x >= 10 ? d.fmtInt(x) : d.fmt1(Math.max(0.1, x)));
const kwh = x => kwhNum(x) + ' kWh';
const thb = x => (x < 1 ? 'under THB 1' : 'THB ' + d.fmtInt(x >= 1e4 ? Math.round(x / 100) * 100 : x));
const minutes = n => `${n} minute${n === 1 ? '' : 's'}`;
const stamp = (t, ms) => (d.fmtDate(t) === d.fmtDate(ms) ? d.fmtTime(t) : `${d.fmtDate(t)}, ${d.fmtTime(t)}`);
const machineOf = c => d.machineById.get(c.machine);
const forDye = c => c.type === 'pump' && c.S.minHz >= 45;
const pumpSaved = c => (machineOf(c).fullKw - d.pumpKw(machineOf(c), c.hz)) * (c.step.min / 60);
const planOnTime = x => (x === 1 ? 'all' : (x * 100).toFixed(1) + '%');

function worth(c) {
  if (c.type === 'plan') return [thb(c.worth.thb), 'saved in the day'];
  if (c.type === 'step') return c.early > 0 ? [`${c.early} min`, 'saved'] : ['Even shade', `${-c.early} min more`];
  const saved = pumpSaved(c);
  if (forDye(c)) return ['Even shade', c.hz >= 50 ? 'full power' : kwh(saved) + ' less'];
  return [kwh(saved), thb(saved * d.rateAt(c.step.start))];
}
const whyOf = (c, ms) => (c.type === 'step' && c.t > ms ? (c.early > 0 ? c.S.by : 'Dye is still locking in at minute 40.') : c.why);

function row(c, ms, picked) {
  const [main, sub] = withOperator(c, ms) ? ['On hold', 'with the operator'] : worth(c), b = c.batch, m = machineOf(c);
  return h('tr', { 'data-id': c.id, cls: picked ? 'picked' : null },
    h('td', { cls: 'when' + (c.t > ms ? ' orange' : '') }, stamp(c.t, ms)),
    h('td', { cls: 'mach' }, m ? m.name : 'All machines', h('small', {}, m ? d.fmtInt(m.kg) + ' kg' : d.machines.length + ' chambers')),
    h('td', { cls: 'what' }, h('a', { href: '#calls/' + c.id, 'aria-current': picked ? 'true' : null }, c.text), h('small', {}, whyOf(c, ms))),
    h('td', { cls: 'batch' }, b ? [h('span', {}, swatch(b.shade.hex), b.shade.name), h('small', {}, b.id)] : [`${c.plan.jobs.length} batches`, h('small', {}, d.fmtDate(c.plan.dayStart))]),
    h('td', { cls: 'num worth' }, main, h('small', {}, sub)));
}

// ---------- The trace ----------
const mini = (head, list) => h('table', { cls: 'mini' },
  h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { cls: i ? 'num' : null }, x)))),
  h('tbody', {}, list.map(({ tone, best, cells, warn }) => h('tr', { cls: best ? 'best' : null }, cells.map((x, i) => h('td', { cls: (i ? 'num' : '') + (i === warn ? ' orange' : '') }, i === 0 && tone ? h('i', { cls: 'mark ' + tone }) : null, x))))));
const facts = list => h('div', { cls: 'facts' }, list.map(([k, v, tone]) => h('div', {}, h('span', {}, k), typeof v === 'string' ? h('b', { cls: tone }, v) : v)));
const text = (x, y, words, props) => s('text', { x, y, ...props }, words);

function signalChart(c, minuteNow) {
  const { step, batch, S } = c, last = Math.max(step.fixed, step.min), top = d.plateau(batch, step.key);
  const x = scale(0, last * 1.03, 1, 297), y = scale(0, top * 1.22, 92, 2), at = n => [x(n), y(d.signalAt(batch, step, n))];
  const line = (a, b) => path(Array.from({ length: 41 }, (_, i) => at(a + ((b - a) * i) / 40)));
  const [cx, cy] = at(step.min), right = cx > 195;
  return s('svg', { viewBox: '0 0 298 94', role: 'img', 'aria-label': `${S.signal} over the step. It levels off at ${top}%. Embr ends the step at minute ${step.min}, the fixed time is minute ${step.fixed}.` },
    s('path', { cls: 'base', d: 'M0 92H298' }), s('path', { cls: 'level', d: `M0 ${y(top)}H298` }),
    text(0, y(top) - 5, `${S.signal}, levels off at ${top}%`),
    s('path', { cls: 'fixed', d: `M${x(step.fixed)} ${y(top)}V92` }), text(x(step.fixed) - 5, 87, `Fixed time, minute ${step.fixed}`, { 'text-anchor': 'end' }),
    step.min < step.fixed ? s('path', { cls: 'old', d: line(step.min, step.fixed) }) : null,
    minuteNow < step.min ? s('path', { cls: 'ahead', d: line(minuteNow, step.min) }) : null,
    s('path', { cls: 'better', d: line(0, Math.min(minuteNow, step.min)) }),
    s('circle', { cls: 'cut', cx, cy, r: 4 }), text(cx + (right ? -4 : 4), cy + 20, `Embr, minute ${step.min}`, { cls: 'strong', 'text-anchor': right ? 'end' : 'start' }));
}
function powerChart(c) {
  const m = machineOf(c), a = d.pumpKw(m, c.fromHz), b = d.pumpKw(m, c.hz), y = scale(0, m.fullKw * 1.25, 92, 2), X = 104;
  const under = kw => y(kw) + (kw > m.fullKw * 0.45 ? 14 : -6);
  return s('svg', { viewBox: '0 0 298 94', role: 'img', 'aria-label': `Pump power goes from ${d.fmt1(a)} kW to ${d.fmt1(b)} kW. At full speed it is ${d.fmt1(m.fullKw)} kW.` },
    s('path', { cls: 'base', d: 'M0 92H298' }), s('path', { cls: 'level', d: `M0 ${y(m.fullKw)}H298` }), text(0, y(m.fullKw) - 5, `Full speed, ${d.fmt1(m.fullKw)} kW`),
    s('path', { cls: 'before', d: `M0 ${y(a)}H${X}` }), s('path', { cls: 'better', d: `M${X} ${y(a)}V${y(b)}H298` }),
    text(0, under(a), `Before, ${d.fmt1(a)} kW`), text(298, under(b), `After, ${d.fmt1(b)} kW`, { cls: 'strong', 'text-anchor': 'end' }));
}
const planBars = p => h('div', { cls: 'bars', role: 'img', 'aria-label': `By hand ${thb(p.manual.thb)}, Embr’s plan ${thb(p.best.thb)}` },
  [['By hand', p.manual.thb, 'grey'], ['Embr’s plan', p.best.thb, 'blue']].map(([name, v, tone]) => h('div', {}, h('span', {}, name), h('div', {}, h('i', { cls: tone, style: { width: (v / p.manual.thb) * 100 + '%' } })), h('b', {}, thb(v)))));

// The readings the call rests on: live while the step runs, the logged ones afterwards.
function readings(c, ms) {
  const m = machineOf(c), at = Math.min(ms, c.t - 1);
  const measured = c.type === 'step' ? at >= c.step.start : d.blockAt(m.id, at) === c.batch;
  const st = d.stateAt(m.id, measured ? at : c.t - 1), hz = d.handed.has(m.id) && c.t <= ms ? st.step.hz : st.hz;
  return { measured, minute: st.minute, list: [[st.S.signal, d.fmt1(st.signal) + '%'], ['Bath', d.fmt1(st.temp) + ' °C'], ['Pressure', d.fmt2(d.pressureAt(m, hz)) + ' bar'], ['Pump', d.fmt1(hz) + ' Hz']] };
}
const shortest = step => { let n = 1; while (d.shadeError(d.stepProgress(step, n)) > d.SHADE_LIMIT) n++; return n; };
function shadeFact(b, ms) {
  if (b.end > ms) return ['Shade check', `${stamp(b.end, ms)}, ΔE ${d.fmt2(EXPECTED_DE)} expected`];
  return b.rft ? ['Shade at the end', `ΔE ${d.fmt2(b.deltaE)}, right first time`] : ['Shade at the end', `ΔE ${d.fmt2(b.deltaE)}, corrected`, 'orange'];
}

function stepTrace(c, ms) {
  const { step, S, early, batch } = c, r = readings(c, ms), o = d.choicesFor(c.machine, c.t - 1).options, low = shortest(step), sig = S.signal.toLowerCase();
  const target = d.fmt1(d.signalAt(batch, step, step.min)), used = d.pumpKw(machineOf(c), step.hz) / 60, ahead = c.t > ms;
  return {
    r, chart: signalChart(c, r.measured ? r.minute : 0),
    decided: [early > 0 ? `${step.key === 'dye' ? 'Dose the alkali' : 'End the step'} once ${sig} reaches ${target}%. After that it hardly moves.` : `At minute ${step.fixed}, ${sig} is ${d.fmt1(o[0].signal)}%. The step ends at ${target}%, so Embr holds it.`,
      mini(['Choice', 'Signal', 'ΔE', 'kWh'], o.map(x => ({ tone: x.tone, best: x.best, warn: x.deltaE > d.SHADE_LIMIT ? 2 : null, cells: [x.name, d.fmt1(x.signal) + '%', d.fmt2(x.deltaE), kwhNum(x.kwh)] })))],
    limit: [mini(['Limit', 'Set at', 'This call'], [{ cells: ['Shortest step', low + ' min', step.min + ' min'] }, { cells: ['Most shade difference', 'ΔE ' + d.fmt1(d.SHADE_LIMIT), d.fmt2(EXPECTED_DE)] }]), `Passed, with ${step.min - low} min and ${d.fmt2(d.SHADE_LIMIT - EXPECTED_DE)} ΔE to spare.`],
    acted: [[ahead ? 'Controller acts within' : 'Controller acted in', `${2 + Math.floor(d.rng(c.t / 1000)() * 5)} s`], [ahead ? 'Step will run' : 'Step ran', `${step.min} min, not ${step.fixed}`], ['Pump energy', `${kwh(Math.abs(early) * used)} ${early > 0 ? 'less' : 'more'}`], shadeFact(batch, ms)],
    limitText: `The dye master set the shortest time for this step at ${low} minutes. Embr stays inside it.`,
  };
}
function pumpTrace(c, ms) {
  const { hz, fromHz, S, step } = c, m = machineOf(c), ahead = c.t > ms;
  const speed = (tone, name, x, best) => ({ tone, best, cells: [name, d.fmt2(d.pressureAt(m, x)) + ' bar', d.fmt1(d.pumpKw(m, x)) + ' kW'] });
  return {
    r: readings(c, ms), chart: powerChart(c),
    decided: [`${forDye(c) ? 'Give the pressure the dye needs.' : 'Use only the pressure the step needs.'} ${S.why}`,
      mini(['Choice', 'Pressure', 'Power'], [hz >= 50 ? speed('orange', `Stay at ${fromHz} Hz`, fromHz) : speed('orange', 'Full speed, 50 Hz', 50), speed('grey', `Lowest allowed, ${S.minHz} Hz`, S.minHz), speed('blue', `Run at ${hz} Hz`, hz, true)])],
    limit: [mini(['Limit', 'Set at', 'This call'], [{ cells: ['Lowest speed', S.minHz + ' Hz', hz + ' Hz'] }, { cells: ['Lowest pressure', d.fmt2(d.pressureAt(m, S.minHz)) + ' bar', d.fmt2(d.pressureAt(m, hz)) + ' bar'] }]), `Passed, with ${hz - S.minHz} Hz to spare.`],
    acted: [[ahead ? 'Inverter acts within' : 'Inverter acted in', `${Math.ceil(Math.abs(hz - fromHz) / 2)} s`], ['Power', hz >= 50 ? `${d.fmt1(m.fullKw)} kW, full` : `${d.fmt1(d.pumpKw(m, hz))} kW, not ${d.fmt1(m.fullKw)}`], hz >= 50 ? ['Pressure', `${d.fmt2(d.pressureAt(m, hz))} bar for ${step.min} min`] : ['Over the step', kwh(pumpSaved(c)) + ' less'], shadeFact(c.batch, ms)],
    limitText: `The dye master set the lowest speed for this step at ${S.minHz} Hz. Embr stays above it.`,
  };
}
function planTrace(c, ms) {
  const p = c.plan, first = p.cloud[0], n = p.jobs.length;
  return {
    r: { measured: true, list: [['Batches', d.fmtInt(n)], ['Chambers', String(d.machines.length)], ['Fabric', d.fmtInt(p.jobs.reduce((t, j) => t + j.kg, 0) / 1000) + ' tonnes'], ['Plans tried', d.fmtInt(p.scenarios)]] }, chart: planBars(p),
    decided: ['Take the cheapest plan that keeps the due dates and every shade rule.',
      mini(['Choice', 'Cleans', 'Cost, THB'], [['orange', 'Planned by hand', p.cleans.manual, p.manual.thb], ['grey', 'In due date order', p.cleans.embr + Math.max(1, first.washes - p.best.washes), first.thb], ['blue', 'Embr’s plan', p.cleans.embr, p.best.thb, true]]
        .map(([tone, name, cleans, cost, best]) => ({ tone, best, cells: [name, String(cleans), d.fmtInt(Math.round(cost / 100) * 100)] })))],
    limit: [mini(['Limit', 'Set at', 'This plan'], [{ cells: ['Pump speed when fixing', d.STEPS.fix.minHz + ' Hz', d.STEPS.fix.hz + ' Hz'] }, { cells: ['Most shade difference', 'ΔE ' + d.fmt1(d.SHADE_LIMIT), d.fmt2(EXPECTED_DE)] }]), `Passed for all ${n} batches.`],
    acted: [[c.t > ms ? 'Reaches the dye master' : 'Reached the dye master', stamp(c.t, ms)], ['Batches on time', p.onTime.embr === 1 ? `All ${n}, not ${planOnTime(p.onTime.manual)}` : `${planOnTime(p.onTime.embr)}, not ${planOnTime(p.onTime.manual)}`], ['Machine cleans', `${p.cleans.embr}, not ${p.cleans.manual}`], ['Saved in the day', thb(c.worth.thb)]],
    limitText: 'The dye master sets the shade rules and the due dates. Embr plans inside them.',
  };
}
const TRACE = { step: stepTrace, pump: pumpTrace, plan: planTrace };

function verdict(c, ms) {
  const m = machineOf(c), ahead = c.t > ms;
  if (c.type === 'plan') return `${ahead ? 'Saves' : 'Saved'} ${thb(c.worth.thb)} in the day, with every shade rule kept.`;
  const sentBack = c.batch.end <= ms && !c.batch.rft;
  if (c.type === 'step' && c.early > 0) return `${ahead ? 'Saves' : 'Saved'} ${minutes(c.early)} on ${m.name}${sentBack ? '. The shade was corrected after.' : ', with the shade inside its limit.'}`;
  if (c.type === 'step') return `${ahead ? 'Holds' : 'Held'} the dye ${minutes(-c.early)} longer, so less washes out.`;
  if (forDye(c)) return `${ahead ? 'Gives' : 'Gave'} ${m.name} the pressure for an even shade.`;
  return `${ahead ? 'Saves' : 'Saved'} ${kwh(pumpSaved(c))}, ${thb(pumpSaved(c) * d.rateAt(c.step.start))}, on this step of ${m.name}.`;
}

// shortcut: a machine handed back on another screen is noticed here when this screen opens or ticks, fix by storing the time in data.handed
const takenAt = new Map(), skipped = new Set();
const withOperator = (c, ms) => skipped.has(c.id) || (c.t > ms && d.handed.has(c.machine));
function callsIn(from, to) {
  for (const id of d.handed) if (!takenAt.has(id)) takenAt.set(id, to);
  for (const id of takenAt.keys()) if (!d.handed.has(id)) takenAt.delete(id);
  const found = d.callsBetween(from, to);
  for (const c of found) if (c.t > takenAt.get(c.machine)) skipped.add(c.id);
  return found.filter(c => !skipped.has(c.id));
}

export function mount(root, ctx, id) {
  root.classList.add('with-side');
  let ms = ctx.now(), last = ms, all = callsIn(ms - DAY, ms), filter = null, machine = '', selected, list = [], shown = 0, sig = '', live = null, stripMinute = 0;

  // ---------- Left ----------
  const filters = [];
  const filterRow = (key, value, name, tone) => {
    const count = h('span', { cls: 'count' });
    const el = h('button', { type: 'button', cls: 'filter', onclick: () => { filter = !key || (filter && filter.key === key && filter.value === value) ? null : { key, value }; refilter(); } }, tone && dot(tone), h('span', {}, name), count);
    filters.push({ key, value, el, count });
    return el;
  };
  const total = filterRow(null, null, 'All calls');
  const side = h('aside', { cls: 'side', 'aria-label': 'Filter the calls' },
    h('h2', {}, 'Calls in the last 24 hours'), h('div', { cls: 'group' }, total, Object.entries(KINDS).map(([k, [name, tone]]) => filterRow('type', k, name, tone))),
    h('h2', {}, 'By step'), h('div', { cls: 'group' }, Object.values(d.STEPS).filter(S => all.some(c => c.S === S)).map(S => filterRow('step', S.key, S.name.split(' and ')[0]))),
    h('h2', {}, 'Sent to'), h('div', { cls: 'group' }, Object.entries(KINDS).map(([k, x]) => filterRow('type', k, x[2]))));
  const passes = (c, f) => !f || !f.key || (f.key === 'type' ? c.type === f.value : c.S?.key === f.value);
  const onMachine = c => !machine || c.machine === machine || c.type === 'plan'; // the plan covers every machine

  // ---------- Centre ----------
  const select = h('select', { 'aria-label': 'Machine', onchange: e => { machine = e.target.value; if (machine) ctx.machine = machine; refilter(); } }, h('option', { value: '' }, 'All machines'), d.machines.map(m => h('option', { value: m.id }, `${m.name}, ${d.fmtInt(m.kg)} kg`)));
  const hours = h('div', { cls: 'hours', role: 'img' }), readout = h('span', { cls: 'readout' }), legend = h('span', { cls: 'legend' });
  hours.addEventListener('mouseover', e => { const x = e.target.closest('.hour'); if (x) { setText(readout, x.dataset.say); readout.parentElement.classList.add('reading'); } });
  hours.addEventListener('mouseleave', () => readout.parentElement.classList.remove('reading'));
  const pin = h('tbody', { cls: 'pin' }), body = h('tbody'), more = h('button', { type: 'button', cls: 'btn dark more', onclick: () => grow() });
  const scroller = h('div', { cls: 'scroller' }, h('table', { cls: 'log' }, h('thead', {}, h('tr', {}, ['Time', 'Machine', 'Call', 'Batch', 'Worth'].map((x, i) => h('th', { cls: i === 4 ? 'num' : null }, x)))), pin, body), more);
  scroller.addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr && !e.target.closest('a')) ctx.go('calls', tr.dataset.id); });
  const centre = h('section', { cls: 'centre' },
    h('header', {}, h('div', {}, h('h1', {}, 'Every call, traced'), h('p', { cls: 'lead' }, 'Each one is logged with the readings, the rule and the result')), select),
    h('div', { cls: 'strip' }, h('div', { cls: 'strip-head' }, h('h2', {}, 'Calls an hour'), legend, readout), hours), scroller);

  // ---------- Right ----------
  const inside = h('div', { cls: 'panel-body', tabindex: '0', role: 'region', 'aria-label': 'Trace of the call' }), foot = h('div', { cls: 'foot' });
  const panel = h('aside', { cls: 'panel' }, inside, foot);
  root.append(side, centre, panel);

  function counts() {
    const mine = all.filter(onMachine);
    for (const f of filters) {
      const n = mine.reduce((t, c) => t + passes(c, f), 0);
      f.el.hidden = !n; setText(f.count, d.fmtInt(n));
      f.el.setAttribute('aria-pressed', String(filter ? filter.key === f.key && filter.value === f.value : !f.key));
    }
  }
  function drawStrip() {
    stripMinute = Math.floor(ms / MIN);
    const from = ms - DAY, bins = [];
    for (let t = Math.floor(from / HOUR) * HOUR; t < ms; t += HOUR) bins.push({ t, wide: (Math.min(ms, t + HOUR) - Math.max(from, t)) / HOUR, on: d.isOnPeak(t), n: { step: 0, pump: 0, plan: 0 }, total: 0 });
    for (const c of list) { const x = bins[Math.floor(c.t / HOUR) - Math.floor(from / HOUR)]; if (x) { x.n[c.type]++; x.total++; } }
    const peak = Math.max(...bins.map(x => x.total)), anyOn = bins.some(x => x.on), busiest = bins.find(x => x.total === peak);
    hours.replaceChildren(...bins.map((x, i) => h('div', { cls: 'hour' + (x.on ? ' on' : ''), style: { flexGrow: x.wide }, 'data-say': `${d.fmtTime(x.t)} to ${d.fmtTime(x.t + HOUR)}, ${x.total ? d.fmtInt(x.total) + (x.total === 1 ? ' call' : ' calls') : 'no change needed'}${x.on ? ', on-peak' : ''}` },
      h('div', { cls: 'stack' }, ['plan', 'pump', 'step'].filter(k => x.n[k]).map(k => h('i', { cls: KINDS[k][1], style: { height: (x.n[k] / peak) * 100 + '%' } }))),
      i && ms - x.t > HOUR && +d.fmtTime(x.t).slice(0, 2) % 3 === 0 ? h('span', {}, d.fmtTime(x.t)) : null)));
    hours.setAttribute('aria-label', `${d.fmtInt(list.length)} calls in the last 24 hours. The busiest hour started at ${d.fmtTime(busiest.t)} with ${d.fmtInt(peak)}.`);
    legend.replaceChildren(...['step', 'pump'].filter(k => list.some(c => c.type === k)).map(k => h('span', {}, dot(KINDS[k][1]), KINDS[k][0])), h('span', {}, anyOn && h('i', { cls: 'shade' }), anyOn ? 'On-peak hours' : 'Off-peak all day'));
  }
  function label() {
    const left = list.length - shown;
    more.hidden = left <= 0;
    setText(more, `Show ${Math.min(PAGE, left)} more of ${d.fmtInt(left)} earlier calls`);
  }
  function grow() {
    body.append(...list.slice(shown, shown + PAGE).map(c => row(c, ms, c.id === selected.id)));
    shown = Math.min(list.length, shown + PAGE);
    label(); mark();
  }
  // The selected call is always on screen: marked in the list, or held at the top when it is older, filtered out or still to come.
  function mark() {
    for (const tr of body.querySelectorAll('.picked')) { tr.classList.remove('picked'); tr.querySelector('a').removeAttribute('aria-current'); }
    const tr = body.querySelector(`[data-id="${selected.id}"]`);
    if (tr) { tr.classList.add('picked'); tr.querySelector('a').setAttribute('aria-current', 'true'); }
    pin.replaceChildren(...(tr ? [] : [row(selected, ms, true)]));
  }
  function refilter() {
    if (!all.some(c => onMachine(c) && passes(c, filter))) filter = null;
    list = all.filter(c => onMachine(c) && passes(c, filter));
    shown = 0; body.replaceChildren(); scroller.scrollTop = 0;
    counts(); drawStrip(); grow();
  }

  const signature = () => [selected.id, selected.t > ms, selected.type === 'step' && ms >= selected.step.start, selected.batch && selected.batch.end > ms, d.handed.has(selected.machine), skipped.has(selected.id)].join();
  function drawPanel() {
    sig = signature();
    const c = selected, b = c.batch, m = machineOf(c), ahead = c.t > ms, held = !!m && d.handed.has(m.id), x = TRACE[c.type](c, ms), operator = withOperator(c, ms);
    const kicker = h('div', { cls: 'kicker' }), chart = h('div', { cls: 'chart' }, x.chart), grid = facts(x.r.list), countdown = h('b', { cls: 'orange' });
    const point = (title, when, ...kids) => h('li', { cls: kids.length ? null : 'none' }, h('div', { cls: 'point' }, h('h2', {}, title), h('span', { cls: 'mute' }, when)), kids);
    const at = stamp(c.t, ms), link = (href, words) => h('a', { href }, words);
    const steps = h('ol', { cls: 'trace' },
      point(x.r.measured ? (ahead ? 'Measuring now' : 'Measured') : 'Twin expects', ahead ? (x.r.measured ? 'Live' : 'At ' + at) : at, chart, grid),
      point('Embr decided', '', h('p', {}, x.decided[0]), x.decided[1]),
      point('Limit check at LVW', 'Set by the dye master', x.limit[0], h('p', { cls: 'pass' }, dot('green'), x.limit[1])),
      operator ? point('Operator has control', '', facts([['Pump', '50 Hz, full speed', 'orange'], ['Step time', `${c.step.fixed} min, fixed recipe`]]))
        : point(c.type === 'plan' ? (ahead ? 'Dye master gets it' : 'Dye master got it') : ahead ? 'Machine acts' : 'Machine acted', '', facts([...(ahead ? [['Goes out in', countdown]] : []), ...x.acted])));
    if (ahead || operator) steps.lastChild.classList.add('ahead');
    inside.replaceChildren(kicker, h('h1', {}, c.text), h('p', { cls: 'lead' }, b ? `${m.name}, ${d.fmtInt(m.kg)} kg. ${b.fabric.name} in ${b.shade.name.toLowerCase()}.` : c.why), steps,
      h('div', { cls: 'facts links' }, (b ? [['Machine', [link('#twin/' + m.id, m.name + ' twin'), link('#pumps/' + m.id, 'Pump')]], ['Order ' + b.order, [link('#ontology/' + m.id, b.buyer)]], ['Batch ' + b.id, [link('#plan', `${b.shade.name}, ${d.fmtInt(b.kg)} kg, in the plan`)]]] : [['Plan', [link('#plan', d.fmtDate(c.plan.dayStart) + ' on the plan screen')]]])
        .map(([k, v]) => h('div', {}, h('span', {}, k), h('span', { cls: 'to' }, v)))));
    setText(kicker, `${KINDS[c.type][0]}, ${operator ? 'on hold with the operator' : ahead ? 'goes out at ' + at : 'sent at ' + at}`);
    const toggle = () => { held ? d.handed.delete(m.id) : d.handed.add(m.id); drawPanel(); mark(); };
    foot.replaceChildren(callBlock({
      title: held ? `${m.name} is on its original control.` : operator ? `The operator ran this step on ${m.name}.` : verdict(c, ms),
      text: held ? 'The pump runs at 50 Hz. Embr keeps measuring and is ready to take over.' : operator ? 'It ran on the fixed recipe. Embr has control again from the next call.' : x.limitText,
      buttons: m ? [['Open machine', () => ctx.go('twin', m.id), 'solid'], [held ? 'Give Embr control' : 'Hand back to operator', toggle]] : [['Open the plan', () => ctx.go('plan'), 'solid']],
    }));
    const values = [...grid.querySelectorAll('b')];
    live = !ahead ? null : () => {
      setText(countdown, c.t - ms < MIN ? `${Math.ceil((c.t - ms) / 1000)} s` : d.fmtDur((c.t - ms) / MIN));
      if (!x.r.measured || !m) return;
      const r = readings(c, ms);
      r.list.forEach(([, v], i) => setText(values[i], v));
      if (c.type === 'step') chart.replaceChildren(signalChart(c, r.minute));
    };
    if (live) live();
  }
  function open(next) {
    selected = (next && d.callById(next)) || all.find(c => c.type === 'step');
    if (selected.machine) ctx.machine = selected.machine;
    root.classList.toggle('opened', !!next);
    inside.scrollTop = 0;
    drawPanel(); mark();
    if (next && matchMedia('(max-width:900px)').matches) scrollTo(0, 0);
  }

  function arrive(fresh) {
    all = [...fresh, ...all];
    while (all.at(-1).t <= ms - DAY) { const gone = all.pop(); if (list.at(-1) === gone) { list.pop(); if (shown > list.length) { body.lastChild.remove(); shown--; } } }
    const mine = fresh.filter(c => onMachine(c) && passes(c, filter));
    if (mine.length) {
      list = [...mine, ...list]; shown += mine.length;
      const news = mine.map(c => row(c, ms, false));
      for (const tr of news) tr.classList.add('new');
      body.prepend(...news);
      const rise = news.reduce((t, tr) => t + tr.offsetHeight, 0);
      if (scroller.scrollTop > 0) scroller.scrollTop += rise;
      else if (!matchMedia('(prefers-reduced-motion:reduce)').matches) body.animate([{ transform: `translateY(${-rise}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
    counts(); drawStrip(); label(); mark();
  }

  selected = all[0];
  refilter(); open(id);
  return {
    open,
    update(t) {
      ms = t;
      const fresh = callsIn(last, ms);
      last = ms;
      if (fresh.length) arrive(fresh);
      else if (Math.floor(ms / MIN) !== stripMinute) drawStrip();
      if (signature() !== sig) { const y = inside.scrollTop; drawPanel(); inside.scrollTop = y; mark(); } else if (live) live();
    },
    destroy() {},
  };
}
