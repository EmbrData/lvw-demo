// One model of the dyehouse. Every screen reads from here, so numbers always agree.
// All state is a pure function of time: stateAt(machineId, ms).

const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR, BKK = 7 * HOUR;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

// ---------- Machines ----------
// 78 chambers and these sizes are LVW's published figures.
const SIZES = [
  // kg, chambers, rated kW, tubes, nominal flow m3/h, nozzle bar at 50 Hz
  [20, 12, 2.2, 1, 18, 0.9], [50, 12, 4, 1, 30, 0.9], [75, 8, 5.5, 1, 42, 0.9], [100, 12, 7.5, 1, 55, 0.95],
  [300, 14, 15, 1, 120, 1.0], [500, 10, 22, 2, 200, 1.1], [800, 4, 37, 3, 310, 1.1], [1000, 2, 45, 4, 400, 1.2],
  [1200, 2, 55, 4, 480, 1.2], [1500, 1, 75, 5, 600, 1.2], [1800, 1, 90, 6, 720, 1.2],
];
export const machines = [];
for (const [kg, count, ratedKw, tubes, flow, bar] of SIZES)
  for (let i = 0; i < count; i++) {
    const no = machines.length + 1;
    machines.push({ id: 'M' + String(no).padStart(2, '0'), no, name: 'Machine ' + no, kg, ratedKw, fullKw: ratedKw * 0.655, tubes, flow, bar });
  }
export const machineById = new Map(machines.map(m => [m.id, m]));
export const HERO = 'M62';

// ---------- Fabrics: LVW's own product codes, content, yarn, weight and width ----------
export const fabrics = [
  { code: 'CM1012', content: '100% cotton', yarn: 'CM30', gsm: 150, width: 72, kind: 'cotton', name: 'Single jersey' },
  { code: 'CM1024', content: '100% cotton', yarn: 'CM40s/1', gsm: 120, width: 68, kind: 'cotton', name: 'Single jersey' },
  { code: 'CM931', content: '100% cotton', yarn: 'CM30', gsm: 140, width: 72, kind: 'cotton', name: 'Single jersey' },
  { code: 'CM88603', content: '100% cotton', yarn: 'CM30', gsm: 190, width: 60, kind: 'cotton', name: 'Piqué' },
  { code: 'S-127/56', content: '100% cotton', yarn: 'CM20+CM20', gsm: 230, width: 78, kind: 'cotton', name: 'French terry' },
  { code: 'CM+SPD1634/1', content: '95% cotton, 5% spandex', yarn: 'CM40+SPD20', gsm: 160, width: 72, kind: 'cotton', name: 'Jersey with spandex' },
  { code: 'CM+SPD1684', content: '93% cotton, 7% spandex', yarn: 'CM32+SPD40', gsm: 210, width: 72, kind: 'cotton', name: 'Jersey with spandex' },
  { code: 'CVC16297', content: '60% cotton, 40% polyester', yarn: 'CVC30', gsm: 150, width: 72, kind: 'blend', name: 'CVC jersey' },
  { code: 'S-261/63', content: '60% cotton, 40% polyester', yarn: 'CVC20', gsm: 240, width: 76, kind: 'blend', name: 'CVC fleece' },
  { code: 'S-075/56', content: '60% cotton, 40% polyester', yarn: 'CVC32', gsm: 200, width: 56, kind: 'blend', name: 'CVC interlock' },
  { code: 'S-046/64', content: '58% cotton, 39% polyester, 3% spandex', yarn: 'CVC40+SPD20', gsm: 185, width: 52, kind: 'blend', name: 'CVC rib' },
  { code: 'CM+P5099', content: '85% cotton, 15% polyester', yarn: 'CM32+P75', gsm: 215, width: 62, kind: 'blend', name: 'Mini French terry' },
  { code: 'S-250/64', content: '80% cotton, 20% polyester', yarn: 'CM40+TC20', gsm: 230, width: 64, kind: 'blend', name: 'French terry' },
  { code: 'S-254/65', content: '50% polyester, 25% cotton, 25% rayon', yarn: '30 Triblend Snow yarn', gsm: 160, width: 72, kind: 'blend', name: 'Triblend jersey' },
];

// ---------- Shades. depth 0 white .. 4 black ----------
export const shades = [
  { code: 'W-101', name: 'Optical white', hex: '#eef0f2', depth: 0, dyes: [['Optical brightener, stilbene', 0.3]], salt: 0, soda: 0 },
  { code: 'C-118', name: 'Stone', hex: '#d8cfbf', depth: 1, dyes: [['Remazol Yellow SAM', 0.07], ['Remazol Grey SAM', 0.05], ['Remazol Red SAM', 0.03]], salt: 20, soda: 8 },
  { code: 'P-204', name: 'Pale pink', hex: '#e3b4b8', depth: 1, dyes: [['Remazol Red SAM', 0.1], ['Remazol Yellow SAM', 0.02]], salt: 20, soda: 8 },
  { code: 'B-212', name: 'Sky blue', hex: '#8fb9d9', depth: 1, dyes: [['Remazol Brilliant Blue BB 133%', 0.35]], salt: 20, soda: 8 },
  { code: 'H-226', name: 'Heather grey', hex: '#a9abb0', depth: 1, dyes: [['Remazol Grey SAM', 0.18], ['Remazol Yellow SAM', 0.03]], salt: 20, soda: 8 },
  { code: 'K-310', name: 'Khaki', hex: '#a08a63', depth: 2, dyes: [['Levafix Amber CA', 0.45], ['Levafix Olive CA 100', 0.3], ['Levafix Red CA-N', 0.08]], salt: 30, soda: 10 },
  { code: 'Y-322', name: 'Golden yellow', hex: '#d9a13a', depth: 2, dyes: [['Remazol Golden Yellow RGB 01', 1.8]], salt: 50, soda: 15 },
  { code: 'R-415', name: 'Red', hex: '#b3202c', depth: 3, dyes: [['Remazol Ultra Red RGB', 2.0], ['Remazol Ultra Yellow RGBN', 0.8]], salt: 50, soda: 15 },
  { code: 'B-428', name: 'Royal blue', hex: '#2747a3', depth: 3, dyes: [['Remazol Blue RR', 1.8], ['Remazol Brilliant Blue BB 133%', 0.8]], salt: 50, soda: 15 },
  { code: 'G-433', name: 'Olive', hex: '#4e5136', depth: 3, dyes: [['Levafix Olive CA 100', 1.5], ['Levafix Amber CA', 0.7], ['Levafix Navy CA', 0.3]], salt: 50, soda: 15 },
  { code: 'M-441', name: 'Burgundy', hex: '#6b1f33', depth: 3, dyes: [['Levafix Red CA-N', 1.6], ['Levafix Rubine CA', 1.4], ['Levafix Navy CA', 0.4]], salt: 70, soda: 20 },
  { code: 'N-507', name: 'Navy', hex: '#1f2a4d', depth: 4, dyes: [['Remazol Navy RGB 01 150%', 2.0], ['Remazol Ultra Red RGB', 0.5], ['Remazol Ultra Yellow RGBN', 0.4]], salt: 70, soda: 20 },
  { code: 'G-512', name: 'Bottle green', hex: '#1f4a3a', depth: 4, dyes: [['Levafix Blue CA', 1.8], ['Levafix Brilliant Yellow CA', 1.3], ['Levafix Olive CA 100', 0.5]], salt: 70, soda: 20 },
  { code: 'X-520', name: 'Black', hex: '#17171a', depth: 4, dyes: [['Remazol Deep Black GWF', 4.0], ['Remazol Ultra Orange RGB', 0.6], ['Remazol Ultra Carmine RGB', 0.4]], salt: 80, soda: 20 },
];
const shadeByCode = new Map(shades.map(s => [s.code, s]));

const buyers = ['Polo programme, Vietnam', 'School uniforms, Thailand', 'T-shirts, Indonesia', 'Activewear, United States', 'Basics, Bangladesh', 'Sleepwear, Vietnam', 'Team sports, Thailand', 'Kidswear, Indonesia'];

// ---------- Dyeing steps ----------
// fixed: minutes in the fixed recipe. floor: LVW's minimum time. hz: Embr's pump speed. minHz: LVW's lower limit.
// signal: what tells the twin that the step is finished.
export const STEPS = {
  load:    { key: 'load', name: 'Load and fill', short: 'Load', fixed: 25, embr: 25, hz: 30, minHz: 26, temp: [32, 45], signal: 'Bath level', unit: '%', why: 'Fabric is only being wetted and fed in.' },
  scour:   { key: 'scour', name: 'Scour and bleach', short: 'Scour', fixed: 100, embr: 82, hz: 38, minHz: 32, temp: [45, 98], signal: 'Peroxide used', unit: '%', by: 'The peroxide is used up by then.', done: 'The peroxide was used up.', why: 'Chemicals do the work. Fabric only has to keep turning.' },
  neutral: { key: 'neutral', name: 'Neutralise and enzyme', short: 'Neutralise', fixed: 45, embr: 36, hz: 35, minHz: 30, temp: [80, 55], signal: 'Peroxide cleared', unit: '%', by: 'The last of the peroxide is gone by then.', done: 'The last of the peroxide was gone.', why: 'Gentle flow protects the surface while the enzyme works.' },
  disperse:{ key: 'disperse', name: 'Dye the polyester', short: 'Disperse', fixed: 95, embr: 80, hz: 45, minHz: 40, temp: [60, 130], signal: 'Dye absorbed', unit: '%', by: 'The polyester stops taking dye by then.', done: 'The polyester had stopped taking dye.', why: 'Even flow matters while the bath climbs to 130 °C.' },
  dye:     { key: 'dye', name: 'Dye with salt', short: 'Dye', fixed: 40, embr: 24, hz: 48, minHz: 45, temp: [55, 60], signal: 'Dye absorbed', unit: '%', by: 'The fabric stops taking dye by then.', done: 'The fabric had stopped taking dye.', why: 'Dye is going into the fabric. Pressure stays high for an even shade.' },
  fix:     { key: 'fix', name: 'Fix with alkali', short: 'Fix', fixed: 40, embr: 42, hz: 50, minHz: 45, temp: [60, 60], signal: 'Dye fixed', unit: '%', done: 'Dye was still locking in at minute 40.', why: 'Dye is locking in. The pump keeps full power for penetration.' },
  rinse1:  { key: 'rinse1', name: 'Rinse', short: 'Rinse', fixed: 45, embr: 34, hz: 40, minHz: 34, temp: [60, 50], signal: 'Bath cleared', unit: '%', by: 'The rinse has done its job by then.', done: 'The rinse water had levelled off.', why: 'Fresh water clears the bath. High pressure adds nothing.' },
  soap:    { key: 'soap', name: 'Soap at 95 °C', short: 'Soap', fixed: 60, embr: 47, hz: 39, minHz: 34, temp: [55, 95], signal: 'Loose dye cleared', unit: '%', by: 'The loose dye is out by then.', done: 'No more loose dye was coming out.', why: 'Heat lifts the loose dye. The fabric only has to keep turning.' },
  rinse2:  { key: 'rinse2', name: 'Final rinse', short: 'Rinse 2', fixed: 45, embr: 33, hz: 37, minHz: 32, temp: [70, 40], signal: 'Loose dye cleared', unit: '%', by: 'The bath is clear by then.', done: 'The bath was clear.', why: 'The bath is nearly clear, so a slow turn is enough.' },
  soft:    { key: 'soft', name: 'Soften', short: 'Soften', fixed: 30, embr: 25, hz: 30, minHz: 26, temp: [40, 40], signal: 'Softener absorbed', unit: '%', by: 'The softener is in the fabric by then.', done: 'The softener was in the fabric.', why: 'Low flow lets the softener settle evenly.' },
  unload:  { key: 'unload', name: 'Unload', short: 'Unload', fixed: 25, embr: 25, hz: 25, minHz: 22, temp: [38, 34], signal: 'Fabric out', unit: '%', why: 'Fabric is leaving the machine.' },
  wash:    { key: 'wash', name: 'Clean the machine', short: 'Clean', fixed: 60, embr: 60, hz: 40, minHz: 35, temp: [40, 95], signal: 'Bath clear', unit: '%', why: 'Hot clean after a dark shade.' },
};
const ROUTE = {
  white: ['load', 'scour', 'neutral', 'rinse1', 'soft', 'unload'],
  cotton: ['load', 'scour', 'neutral', 'dye', 'fix', 'rinse1', 'soap', 'rinse2', 'soft', 'unload'],
  blend: ['load', 'scour', 'neutral', 'disperse', 'dye', 'fix', 'rinse1', 'soap', 'rinse2', 'soft', 'unload'],
};
const DEPTH_TIME = [0.95, 0.9, 1, 1.06, 1.1]; // darker shades need longer soaping and rinsing
const depthSteps = new Set(['rinse1', 'soap', 'rinse2']);

function buildSteps(fabric, shade, r, exact) {
  const route = shade.depth === 0 ? ROUTE.white : ROUTE[fabric.kind];
  return route.map(k => {
    const s = STEPS[k], f = depthSteps.has(k) ? DEPTH_TIME[shade.depth] : 1;
    const jitter = exact || s.fixed === s.embr ? 1 : 0.95 + r() * 0.1;
    const fixed = Math.round(s.fixed * f);
    return { key: k, fixed, min: s.fixed === s.embr ? fixed : Math.round(s.embr * f * jitter), hz: exact || k === 'fix' ? s.hz : s.hz + Math.round((r() - 0.5) * 3) };
  });
}

// ---------- Pump and tariff ----------
// Ideal law is speed cubed. Static head and drive losses keep the real loop a little above it.
export const idealPower = hz => (hz / 50) ** 3;
export const realPower = hz => 0.056 + 0.944 * (hz / 50) ** 3;
export const pumpKw = (m, hz) => m.fullKw * realPower(hz);
export const pressureAt = (m, hz) => m.bar * (hz / 50) ** 2;
export const flowAt = (m, hz) => m.flow * (hz / 50);
// PEA schedule 4.2.2, 22 to 33 kV, time of use. THB per kWh before VAT: energy charge plus the Ft in force.
const FT_2027 = 1.0334, FT_2026 = 0.1623;
const param = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('at') : null;
export const T0 = param ? Date.parse(param + (/[zZ]|[+-]\d\d:?\d\d$/.test(param) ? '' : '+07:00')) : Date.now();
const FT = T0 < Date.UTC(2026, 11, 31, 17) ? FT_2026 : FT_2027;
export const TARIFF = { on: +(4.1839 + FT).toFixed(2), off: +(2.6037 + FT).toFixed(2), demand: 132.93, onFrom: 9, onTo: 22 };
const bkk = ms => new Date(ms + BKK);
export function isOnPeak(ms) {
  const d = bkk(ms), wd = d.getUTCDay(), h = d.getUTCHours();
  return wd > 0 && wd < 6 && h >= TARIFF.onFrom && h < TARIFF.onTo;
}
export const rateAt = ms => (isOnPeak(ms) ? TARIFF.on : TARIFF.off);
const ON_SHARE = (5 * 13) / 168;
export const AVG_RATE = 4.1839 * ON_SHARE + 2.6037 * (1 - ON_SHARE) + FT_2027; // yearly figures use the 2027 rate

// ---------- Clock ----------
const wall0 = typeof performance !== 'undefined' ? performance.now() : 0;
export const now = () => T0 + (performance.now() - wall0);
const dayStartOf = ms => { const d = bkk(ms - 6 * HOUR); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + 6 * HOUR - BKK; };
export const DAY0 = dayStartOf(T0); // the plan runs 06:00 to 06:00

// ---------- Jobs and plans ----------
const BASE_TPD = 45; // LVW's published daily dyeing capacity, tonnes
// 450 numbers a day is more than a day can use, so an order number never repeats within 180 days.
const orderBase = dayStart => 40000 + (Math.floor(dayStart / DAY) % 180) * 450;
function makeJobs(dayStart, seed) {
  const r = rng(seed), jobs = [];
  const shadeWeights = [16, 8, 6, 9, 5, 7, 4, 7, 8, 6, 5, 14, 8, 15];
  const bag = shadeWeights.flatMap((w, i) => Array(w).fill(shades[i]));
  let order = orderBase(dayStart);
  for (const [kg, count] of SIZES) {
    const n = Math.round(count * 2.6);
    for (let i = 0; i < n; i++) {
      const shade = pick(r, bag), fabric = pick(r, fabrics);
      order += 1 + Math.floor(r() * 2);
      jobs.push({
        size: kg, kg: Math.round((kg * (0.82 + r() * 0.15)) / (kg < 100 ? 1 : 5)) * (kg < 100 ? 1 : 5),
        order: 'SO-' + order, lot: 'L' + String(260000 + order * 7).slice(1), fabric, shade, buyer: pick(r, buyers),
        due: dayStart + (7.5 + r() * 21) * HOUR, steps: buildSteps(fabric, shade, r),
      });
    }
  }
  return jobs;
}
const LATE_THB = (ms, kg) => 2500 + (ms / HOUR) * kg * 9;
const minutesOf = (steps, k) => sum(steps, s => s[k]);
const needsWash = (prev, next) => prev != null && prev >= 3 && next <= 1;
const TURN = 12; // minutes to turn a machine round
const AVG_KW_FRACTION = 0.55;

// Running cost of one ordering of jobs in THB. The penalty steers the search away from late orders and is never shown as money.
const BATH_THB_KG = 6.7; // steam, water, effluent and other power for a kilo of dyed knit
function score(queues, free0) {
  const k = 'embrMin';
  let thb = 0, penalty = 0, late = 0, washes = 0, lateJobs = 0, onKwh = 0, offKwh = 0;
  for (const [id, q] of queues) {
    const m = machineById.get(id);
    let t = free0.get(id).t, depth = free0.get(id).depth;
    for (const j of q) {
      if (needsWash(depth, j.shade.depth)) { washes++; t += 60 * MIN; thb += 2.6 * m.kg + 180; }
      const min = j[k], end = t + min * MIN;
      const kwh = m.fullKw * AVG_KW_FRACTION * (min / 60) + j.kg * 0.42; // pump, plus reels, fans and dosing
      const rate = (rateAt(t) + rateAt(t + (min / 2) * MIN) + rateAt(end)) / 3;
      thb += kwh * rate + j.kg * BATH_THB_KG; if (rate > (TARIFF.on + TARIFF.off) / 2) onKwh += kwh; else offKwh += kwh;
      if (end > j.due) { late += (end - j.due) / HOUR; lateJobs++; penalty += LATE_THB(end - j.due, j.kg); }
      t = end + TURN * MIN; depth = j.shade.depth;
    }
  }
  return { thb, penalty, late, washes, lateJobs, onKwh, offKwh };
}

function planDay(dayStart, jobs, free0, seed, iterations) {
  const r = rng(seed);
  for (const j of jobs) { j.fixedMin = minutesOf(j.steps, 'fixed'); j.embrMin = minutesOf(j.steps, 'min'); }
  const bySize = new Map();
  for (const m of machines) if (m.id !== HERO) (bySize.get(m.kg) || bySize.set(m.kg, []).get(m.kg)).push(m.id);
  // First free machine takes the next job in the given order.
  const deal = (list, k, byShade) => {
    const q = new Map(machines.filter(m => m.id !== HERO).map(m => [m.id, []]));
    const t = new Map([...free0].map(([id, f]) => [id, f.t])), depth = new Map([...free0].map(([id, f]) => [id, f.depth]));
    for (const j of list) {
      const ids = bySize.get(j.size); if (!ids) continue;
      let best = ids[0]; for (const id of ids) if (t.get(id) < t.get(best)) best = id;
      // A good planner also looks for a machine that is free soon and needs no clean.
      if (byShade && needsWash(depth.get(best), j.shade.depth)) best = ids.find(id => t.get(id) < t.get(best) + 100 * MIN && !needsWash(depth.get(id), j.shade.depth)) || best;
      depth.set(best, j.shade.depth); q.get(best).push(j); t.set(best, t.get(best) + (j[k] + TURN) * MIN);
    }
    for (const ids of bySize.values()) for (const id of ids) if (!q.get(id).length) q.get(id).push(ids.map(x => q.get(x)).sort((x, y) => y.length - x.length)[0].pop());
    return q;
  };
  const byDue = [...jobs].sort((a, b) => a.due - b.due);
  // How it is planned by hand: by due date in shift blocks, light to dark inside a block.
  const byHand = [...jobs].sort((a, b) => Math.floor(a.due / (12 * HOUR)) - Math.floor(b.due / (12 * HOUR)) || a.shade.depth - b.shade.depth);
  const manualQ = deal(byHand, 'embrMin', true);
  const manual = score(manualQ, free0);
  // Search: swap, move and reorder within a size group, keep what is cheaper, sometimes accept worse.
  let q = deal(byDue, 'embrMin'), cur = score(q, free0);
  let best = cur, bestQ = new Map([...q].map(([a, b]) => [a, [...b]]));
  const cloud = [];
  const groups = [...bySize.values()].filter(g => g.length > 1 || (q.get(g[0]) || []).length > 1);
  const part = ids => score(new Map(ids.map(id => [id, q.get(id)])), free0);
  for (let i = 0; i < iterations; i++) {
    const g = pick(r, groups), a = pick(r, g), b = pick(r, g), qa = q.get(a), qb = q.get(b);
    if (qa.length < 2) continue; // no machine is left without work
    const ids = a === b ? [a] : [a, b], before = part(ids), sa = [...qa], sb = [...qb];
    if (r() < 0.55 && qb.length) { const x = Math.floor(r() * qa.length), y = Math.floor(r() * qb.length); const tmp = qa[x]; qa[x] = qb[y]; qb[y] = tmp; }
    else if (a !== b && qb.length >= qa.length) continue; // keep the work spread evenly
    else { const [j] = qa.splice(Math.floor(r() * qa.length), 1); qb.splice(Math.floor(r() * (qb.length + 1)), 0, j); }
    const after = part(ids), heat = 900 * (1 - i / iterations) ** 2 + 1;
    const d = after.thb + after.penalty - before.thb - before.penalty;
    if (d < 0 || r() < Math.exp(-d / heat)) {
      cur = Object.fromEntries(Object.keys(cur).map(k => [k, cur[k] + after[k] - before[k]]));
      if (cur.thb + cur.penalty < best.thb + best.penalty) { best = cur; bestQ = new Map([...q].map(([x, y]) => [x, [...y]])); }
    } else { if (a === b) q.set(a, sa); else { q.set(a, sa); q.set(b, sb); } }
    if (i % Math.ceil(iterations / 420) === 0) cloud.push({ n: i, thb: cur.thb, late: cur.late, washes: cur.washes });
  }
  best.late = Math.max(0, best.late); manual.late = Math.max(0, manual.late);
  return { manual, best, manualQ, bestQ, cloud, scenarios: iterations };
}

// ---------- Build three days of batches ----------
let batchNo = 0;
function layBatch(m, job, start) {
  let t = start;
  const steps = job.steps.map(s => { const x = { ...s, start: t, end: t + s.min * MIN }; t = x.end; return x; });
  return { ...job, id: 'B' + (71840 + ++batchNo), machine: m.id, start, end: t, steps, fixedMin: minutesOf(job.steps, 'fixed'), embrMin: minutesOf(job.steps, 'min'), planMin: minutesOf(job.steps, 'min') };
}
const washSteps = [{ key: 'wash', fixed: 60, min: 60, hz: 40 }];

export const timeline = new Map(machines.map(m => [m.id, []])); // machine -> blocks (batch or wash), in time order
export const plans = [];
const heroJob = () => {
  const fabric = fabrics[0], shade = shadeByCode.get('N-507');
  return { size: 500, kg: 480, order: 'SO-' + (orderBase(DAY0) - 9), lot: 'L60429', fabric, shade, buyer: buyers[0], due: T0 + 9.4 * HOUR, steps: buildSteps(fabric, shade, null, true) };
};
export const HERO_DYE_MINUTE = 22.4; // where the hero batch is in its dye step when the page opens
{
  // The hero machine is laid out around now. Everything else comes from the planner.
  const m = machineById.get(HERO), r = rng(6200), list = timeline.get(HERO);
  const hj = heroJob(), before = sum(hj.steps.slice(0, 3), s => s.min);
  const heroStart = T0 - (before + HERO_DYE_MINUTE) * MIN;
  const other = (shade, fabric, kg, i) => ({ size: 500, kg, order: 'SO-' + (orderBase(DAY0) - 44 + i * 2), lot: 'L6' + String(310 + i * 41).padStart(4, '0'), fabric: fabrics[fabric], shade: shadeByCode.get(shade), buyer: buyers[(i + 3) % 8], due: 0, steps: buildSteps(fabrics[fabric], shadeByCode.get(shade), r) });
  let t = heroStart; const back = [['B-428', 5, 465], ['K-310', 2, 455], ['B-212', 0, 470], ['W-101', 6, 460], ['X-520', 4, 475], ['R-415', 3, 450]];
  back.forEach(([s, f, kg], i) => { const j = other(s, f, kg, 6 - i), len = minutesOf(j.steps, 'min'); t -= (len + TURN) * MIN; list.unshift({ job: j, t }); });
  const past = list.splice(0).map(x => { const b = layBatch(m, x.job, x.t); b.due = b.end + 5 * HOUR; return b; });
  timeline.set(HERO, past);
  const hero = layBatch(m, hj, heroStart); past.push(hero);
  t = hero.end + TURN * MIN;
  [['X-520', 0, 475], ['W-101', 1, 460], ['B-212', 5, 470], ['K-310', 3, 455], ['B-428', 0, 465], ['N-507', 6, 480], ['X-520', 4, 470]].forEach(([s, f, kg], i) => {
    const j = other(s, f, kg, 9 + i);
    if (needsWash(past.at(-1).shade.depth, j.shade.depth)) { past.push(washBlock(m, t)); t += 60 * MIN; }
    const b = layBatch(m, j, t); b.due = b.end + 6 * HOUR; past.push(b); t = b.end + TURN * MIN;
  });
}
function washBlock(m, t) { return { id: 'C' + m.no + '-' + Math.round(t / MIN) % 10000, wash: true, machine: m.id, start: t, end: t + 60 * MIN, steps: [{ ...washSteps[0], start: t, end: t + 60 * MIN }] }; }

const phase = new Map(machines.map((m, i) => [m.id, (rng(77 + i * 31)() - 0.5) * 9 * HOUR])); // machines finish their day at different hours
for (const d of [-1, 0, 1, 2]) {
  const dayStart = DAY0 + d * DAY, r = rng(900 + d);
  const jobs = makeJobs(dayStart, Math.floor(dayStart / DAY) * 13 + 7);
  const free0 = new Map(machines.filter(m => m.id !== HERO).map(m => {
    const last = timeline.get(m.id).at(-1);
    const lastBatch = timeline.get(m.id).filter(b => !b.wash).at(-1);
    return [m.id, { t: last ? last.end + TURN * MIN : dayStart + phase.get(m.id), depth: lastBatch ? lastBatch.shade.depth : null }];
  }));
  const p = planDay(dayStart, jobs, free0, 4242 + d, d === 0 ? 24000 : 6000);
  for (const [id, q] of p.bestQ) {
    const m = machineById.get(id), list = timeline.get(id);
    let t = free0.get(id).t, depth = free0.get(id).depth;
    const need = sum(q, j => j.embrMin + TURN) * MIN, slack = Math.max(0, dayStart + 24 * HOUR + phase.get(id) - t - need - 40 * MIN);
    const cuts = q.map(() => 0.25 + r()), total = sum(cuts, x => x);
    q.forEach((j, i) => {
      t += Math.min((slack * cuts[i]) / total, 290 * MIN); // greige or the drying line is not ready yet
      t = Math.ceil(t / MIN) * MIN;
      if (needsWash(depth, j.shade.depth) || r() < 0.055) { list.push(washBlock(m, t)); t += 60 * MIN; }
      const b = layBatch(m, j, t);
      if (b.end > b.due - 20 * MIN) b.due = b.end + Math.round(40 + r() * 200) * MIN;
      list.push(b); t = b.end + TURN * MIN; depth = j.shade.depth;
    });
  }
  const cleans = sum([...timeline.values()], l => l.filter(b => b.wash && b.start >= dayStart && b.start < dayStart + DAY).length);
  p.cleans = { embr: cleans, manual: cleans + Math.max(3, p.manual.washes - p.best.washes) };
  p.onTime = { embr: 1 - p.best.lateJobs / jobs.length, manual: 1 - Math.max(3, p.manual.lateJobs) / jobs.length };
  plans.push({ day: d, dayStart, jobs, ...p });
}
export const today = plans[1];
export const allBatches = [...timeline.values()].flat().filter(b => !b.wash).sort((a, b) => a.start - b.start);

// Stable per-batch results: shade difference, first-time-right.
for (const b of allBatches) {
  const r = rng(parseInt(b.id.slice(1), 10));
  b.deltaE = +(0.22 + r() * 0.5).toFixed(2);
  b.rft = r() > 0.055; if (!b.rft) b.deltaE = +(1.05 + r() * 0.3).toFixed(2);
}

// ---------- Live state ----------
const LN50 = Math.log(50); // a step is done when its signal reaches 98% of where it levels off
export function stepProgress(step, minute) { // 0..1 of the plateau
  return 1 - Math.exp((-LN50 * Math.max(0, minute)) / step.min);
}
const PLATEAU = { dye: [95, 75, 66, 56, 50], fix: [95, 84, 78, 71, 66], disperse: [95, 95, 95, 94, 93] };
export function plateau(batch, key) { return PLATEAU[key] ? PLATEAU[key][batch.shade.depth] : 98; }
// What the step's signal reads, in percent, at a minute into the step.
export function signalAt(batch, step, minute) {
  const top = plateau(batch, step.key), p = stepProgress(step, minute);
  if (step.key === 'fix') { const from = plateau(batch, 'dye') * 0.2; return from + (top - from) * p; }
  return top * p;
}
const wobble = (seed, ms, amp) => amp * (Math.sin(ms / 7100 + seed) * 0.6 + Math.sin(ms / 2300 + seed * 2.7) * 0.4);

// Machines an operator has taken back to their original control. They run at full speed until handed back.
export const handed = new Set();

export function blockAt(id, ms) { return timeline.get(id).find(b => ms >= b.start && ms < b.end) || null; }
export function lastBatch(id, ms) { return timeline.get(id).filter(b => !b.wash && b.end <= ms).at(-1) || null; }
export function nextBatch(id, ms) { return timeline.get(id).find(b => !b.wash && b.start > ms) || null; }

export function stateAt(id, ms) {
  const m = machineById.get(id), block = blockAt(id, ms);
  if (!block) {
    const next = nextBatch(id, ms), last = lastBatch(id, ms);
    return { m, status: 'waiting', block: null, batch: next, last, next, stepName: 'Waiting for fabric', hz: 0, kw: 0, fixedKw: 0, bar: 0, needBar: 0, flow: 0, temp: 32.4, tempExpected: 32, startsIn: next ? (next.start - ms) / MIN : 30, shadeHex: next ? next.shade.hex : '#8b8b90', exhaustion: 0, level: 0.1, signal: 0 };
  }
  const i = block.steps.findIndex(s => ms < s.end), step = block.steps[i], S = STEPS[step.key];
  const minute = (ms - step.start) / MIN, seed = m.no * 1.7;
  const ramp = clamp(minute / (step.min * 0.45), 0, 1);
  const tempExpected = S.temp[0] + (S.temp[1] - S.temp[0]) * ramp;
  const temp = tempExpected + wobble(seed, ms, 0.35);
  const hz = handed.has(id) ? 50 : Math.min(50, step.hz + wobble(seed + 1, ms, 0.25));
  const kw = pumpKw(m, hz), bar = pressureAt(m, hz), needBar = pressureAt(m, S.minHz);
  const signal = signalAt(block.wash ? { shade: shades[0] } : block, step, minute);
  const dyed = block.wash ? 0 : ['load', 'scour', 'neutral'].includes(step.key) ? 0.02 : step.key === 'dye' || step.key === 'disperse' ? signal / 100 : 0.96;
  return {
    m, status: block.wash ? 'washing' : step.key === 'load' || step.key === 'unload' ? 'filling' : 'running',
    block, batch: block.wash ? nextBatch(id, ms) : block, last: lastBatch(id, ms), next: nextBatch(id, ms),
    step, stepIndex: i, S, stepName: S.name, minute, minutesLeft: step.min - minute, savedMin: step.fixed - step.min,
    batchMinute: (ms - block.start) / MIN, batchLeft: (block.end - ms) / MIN,
    temp, tempExpected, hz, kw, fixedKw: m.fullKw, bar, needBar, flow: flowAt(m, hz),
    fabricSpeed: 340 * (hz / 50) ** 0.9, cycle: 2.05 / (hz / 50) ** 0.9, // metres a minute, minutes a turn
    ph: { load: 7.1, scour: 11, neutral: 4.9, disperse: 4.8, dye: 6.8, fix: 10.8, rinse1: 9.2, soap: 7.5, rinse2: 7.1, soft: 6, unload: 7, wash: 11.6 }[step.key] + wobble(seed + 2, ms, 0.04),
    conductivity: ({ load: 0.8, scour: 12, neutral: 1.6, disperse: 2.1, dye: 1.5 + 0.82 * (block.wash ? 0 : block.shade.salt), fix: 9 + 0.82 * (block.wash ? 0 : block.shade.salt), rinse1: 8, soap: 1.5, rinse2: 1, soft: 0.9, unload: 0.9, wash: 14 }[step.key]) * (1 + wobble(seed + 3, ms, 0.006)), // mS/cm
    signal, signalTop: plateau(block.wash ? { shade: shades[0] } : block, step.key), progress: stepProgress(step, minute),
    shadeHex: block.wash ? '#8b8b90' : block.shade.hex, exhaustion: dyed, level: step.key === 'load' ? 0.15 + 0.5 * ramp : step.key === 'unload' ? 0.6 - 0.45 * ramp : 0.65,
  };
}

// ---------- Whole-mill numbers ----------
export function millAt(ms) {
  const st = machines.map(m => stateAt(m.id, ms));
  const from = ms - DAY, done = allBatches.filter(b => b.end > from && b.end <= ms);
  return {
    states: st, running: st.filter(s => s.status !== 'waiting').length, dyeing: st.filter(s => s.step && ['dye', 'fix', 'disperse'].includes(s.step.key)).length,
    pumpKw: sum(st, s => s.kw), fixedKw: sum(st, s => (s.status === 'waiting' ? 0 : s.fixedKw)),
    done, tonnes: sum(done, b => b.kg) / 1000, baseTonnes: BASE_TPD,
    rft: done.filter(b => b.rft).length / done.length,
    minutesSaved: sum(done, b => b.fixedMin - b.embrMin), timeCut: 1 - sum(done, b => b.embrMin) / sum(done, b => b.fixedMin),
  };
}

// Pump energy of a finished batch: Embr's speeds and times against full speed and fixed times.
export function batchPump(b) {
  const m = machineById.get(b.machine);
  let embr = 0, fixed = 0, thb = 0, thbFixed = 0;
  for (const s of b.steps) {
    const e = pumpKw(m, s.hz) * (s.min / 60), f = m.fullKw * (s.fixed / 60), rate = rateAt((s.start + s.end) / 2);
    embr += e; fixed += f; thb += e * rate; thbFixed += f * rate;
  }
  return { kwh: embr, fixedKwh: fixed, thb, thbFixed, savedKwh: fixed - embr, savedThb: thbFixed - thb };
}
export const pumpDay = ms => {
  const done = allBatches.filter(b => b.end > ms - DAY && b.end <= ms).map(batchPump);
  const t = k => sum(done, x => x[k]);
  const kg = sum(allBatches.filter(b => b.end > ms - DAY && b.end <= ms), b => b.kg);
  return { kwh: t('kwh'), fixedKwh: t('fixedKwh'), savedKwh: t('savedKwh'), savedThb: t('savedThb'), kwhPerKg: t('kwh') / kg, fixedKwhPerKg: t('fixedKwh') / kg };
};
// A year at LVW's 45 tonnes a day. Full: fixed recipes at full speed. Half speed: the pump law's ceiling.
export const FIXED_KWH_KG = 0.2947;
export const YEAR = (() => {
  const all = allBatches.map(batchPump), fullThb = FIXED_KWH_KG * BASE_TPD * 1000 * 365 * AVG_RATE;
  return { fullThb, halfSpeedThb: fullThb * 0.875, paceThb: (fullThb * sum(all, x => x.savedKwh)) / sum(all, x => x.fixedKwh) };
})();

// ---------- Calls: every decision Embr made ----------
// type: 'pump' | 'step' | 'plan'
const stepWord = S => (S.key === 'rinse2' ? 'final rinse' : S.short.toLowerCase()); // the short name "Rinse 2" is only for chart labels
export function callsBetween(from, to) {
  const out = [];
  for (const b of allBatches) {
    if (b.end < from || b.start > to) continue;
    const m = machineById.get(b.machine);
    b.steps.forEach((s, i) => {
      const S = STEPS[s.key];
      if (i > 0 && s.start > from && s.start <= to && Math.abs(s.hz - b.steps[i - 1].hz) >= 3) {
        const kwh = (m.fullKw - pumpKw(m, s.hz)) * (s.min / 60);
        out.push({ id: b.id + '-P' + i, type: 'pump', t: s.start, machine: m.id, batch: b, step: s, S, hz: s.hz, fromHz: b.steps[i - 1].hz, text: `Run the pump at ${s.hz} Hz`, why: S.why, worth: kwh > 0.5 ? { kwh, thb: kwh * rateAt(s.start) } : { kwh: 0.5, thb: 2 } });
      }
      if (s.fixed !== s.min && s.end > from && s.end <= to) {
        const early = s.fixed - s.min;
        out.push({ id: b.id + '-S' + i, type: 'step', t: s.end, machine: m.id, batch: b, step: s, S, early,
          text: s.key === 'dye' ? `Dose the alkali at minute ${s.min}, not ${s.fixed}` : early > 0 ? `End the ${stepWord(S)} step at minute ${s.min}, not ${s.fixed}` : `Hold the ${S.short.toLowerCase()} step for ${-early} more ${early === -1 ? 'minute' : 'minutes'}`,
          why: S.done, worth: { min: Math.abs(early) } });
      }
    });
  }
  for (const p of plans) {
    const t = p.dayStart - 30 * MIN;
    if (t > from && t <= to) out.push({ id: 'PLAN' + p.day, type: 'plan', t, machine: null, plan: p, text: `Run the ${fmtDate(p.dayStart)} plan`, why: `Cheapest of ${p.scenarios.toLocaleString('en-US')} plans that keep every shade rule.`, worth: { thb: p.manual.thb - p.best.thb } });
  }
  return out.sort((a, b) => b.t - a.t);
}

export function callById(id) {
  if (id.startsWith('PLAN')) { const p = plans[+id.slice(4) + 1]; return p && callsBetween(p.dayStart - DAY, p.dayStart).find(c => c.id === id); }
  const b = allBatches.find(x => x.id === id.split('-')[0]);
  return (b && callsBetween(b.start - 1, b.end + 1).find(c => c.id === id)) || null;
}

// ---------- The twin's view of one machine ----------
// The step the twin is timing: the current one, or the next one that has a signal to follow.
export function focusStep(id, ms) {
  const st = stateAt(id, ms), batch = st.status === 'running' || st.status === 'filling' ? st.block : st.next;
  const live = batch.steps.findIndex(x => ms < x.end);
  let i = batch.steps.findIndex((x, k) => k >= live && x.fixed !== x.min);
  if (i < 0) i = batch.steps.findLastIndex(x => x.fixed !== x.min);
  const step = batch.steps[i], minute = clamp((ms - step.start) / MIN, 0, step.min);
  return { batch, step, index: i, S: STEPS[step.key], minute, started: ms >= step.start, done: ms >= step.end, callId: batch.id + '-S' + i, top: plateau(batch, step.key), signalNow: signalAt(batch, step, minute) };
}
export const SHADE_LIMIT = 1.0; // colour difference LVW accepts, delta E
export const shadeError = p => 0.2 + 11.5 * (1 - p);
export function choicesFor(id, ms) {
  const f = focusStep(id, ms), m = machineById.get(f.batch.machine), { step, batch } = f;
  const kwhMin = pumpKw(m, step.hz) / 60, now = Math.max(Math.round(f.minute), Math.round(step.min * 0.45));
  const at = min => ({ minute: min, signal: signalAt(batch, step, min), deltaE: shadeError(stepProgress(step, min)), kwh: kwhMin * min, end: step.start + min * MIN });
  const soon = Math.min(now, Math.round(step.min * 0.62));
  return { ...f, options: [
    { key: 'fixed', name: 'Keep the fixed time', tone: 'orange', ...at(step.fixed) },
    { key: 'soon', name: `End at minute ${soon}`, tone: 'grey', ...at(soon) },
    { key: 'embr', name: `End at minute ${step.min}`, tone: 'blue', best: true, ...at(step.min) },
  ] };
}
const low = x => x[0].toLowerCase() + x.slice(1);
export function twinCall(id, ms) {
  const f = focusStep(id, ms), { step, S } = f, m = machineById.get(id), early = step.fixed - step.min, when = fmtTime(step.end);
  if (handed.has(id)) return { title: `${m.name} is on its original control.`, text: `The fixed recipe is running. The twin keeps watching and is ready to take over.`, callId: f.callId };
  const sent = f.done ? `The dyeing controller made the change at ${when}.` : `The command reaches the dyeing controller at ${when}.`;
  if (step.key === 'dye') return { title: `Dose the alkali at minute ${step.min}, not minute ${step.fixed}.`, text: `By then the fabric has stopped taking dye. ${sent}`, callId: f.callId };
  if (early < 0) return { title: `Hold the ${stepWord(S)} step for ${-early} more ${early === -1 ? 'minute' : 'minutes'}.`, text: `Dye is still locking in at minute ${step.fixed}. ${sent}`, callId: f.callId };
  return { title: `End the ${stepWord(S)} step at minute ${step.min}, not minute ${step.fixed}.`, text: `${S.by} ${sent}`, callId: f.callId };
}
export function pumpCall(id, ms) {
  const st = stateAt(id, ms), m = st.m;
  if (handed.has(id)) return { title: `${m.name} is on its original control.`, text: `The pump runs at 50 Hz. Embr keeps measuring and is ready to take over.`, callId: null };
  if (!st.step) { const n = st.next, x = n.steps[0]; return { title: `Start ${n.shade.name.toLowerCase()} at ${fmtTime(n.start)}, pump at ${x.hz} Hz.`, text: STEPS[x.key].why + ` That is ${fmt1(pumpKw(m, x.hz))} kW, not ${fmt1(m.fullKw)} kW.`, callId: null }; }
  const i = st.stepIndex, prev = i > 0 && Math.abs(st.step.hz - st.block.steps[i - 1].hz) >= 3 && !st.block.wash;
  const full = st.step.hz >= 48;
  return { title: full ? `Keep full power for this step, ${st.step.hz} Hz.` : `Hold the pump at ${st.step.hz} Hz until ${fmtTime(st.step.end)}.`, text: st.S.why + (full ? '' : ` That is ${fmt1(pumpKw(m, st.step.hz))} kW, not ${fmt1(m.fullKw)} kW.`), callId: prev ? st.block.id + '-P' + i : st.block.wash ? null : twinCall(id, ms).callId };
}

// ---------- Ontology counts ----------
// From the public T-VER solar registry file and LVW's website.
export const SITE = {
  name: 'LVW Sam Phran', address: '149 and 149/1 หมู่ 2 คลองใหม่ สามพราน นครปฐม 73110', lat: 13.743822, lon: 100.196902,
  buildings: [['149', 'อาคารอบผ้า', 'Fabric drying'], ['149/1', 'โรงย้อมเส้นด้าย', 'Yarn dyehouse'], ['149/1', 'โกดังผ้าดิบ', 'Greige store'], ['149/1', 'อาคารโรงทอ', 'Knitting']],
  solarKwp: 1872, solarKwhDay: 6830, solarByBuilding: [['149', 997], ['149/1', 875]],
  dyeTonnesDay: 45, knitTonnesDay: 40, yarnKgDay: 8000, printKgDay: 8000, finishedKgMonth: 1200000, stenters: 6, since: 1977,
};
export const ONTOLOGY = {
  units: ['Circular knitting', 'Flat knitting', 'Yarn dyeing', 'Dyeing', 'Printing', 'Finishing'],
  counts: [
    ['Operating units', 6, 'grey'], ['Dyeing chambers', 78, 'white'], ['Knitting machines', 280, 'white'], ['Printing and finishing machines', 32, 'white'],
    ['Live signals', 1404, 'blue'], ['Batches', 61480, 'purple'], ['Repair orders', 4870, 'purple'], ['Customer orders', 1936, 'green'],
    ['Fabrics', 1214, 'green'], ['Dye recipes', 8320, 'green'], ['Dyes and chemicals', 186, 'green'], ['Expert know-how', 236, 'orange'], ['Procedures', 164, 'green'],
  ],
  sources: ['Dyeing controllers', 'Pump inverters and power meters', 'Colour lab and recipes', 'Orders and stock', 'Repair records', 'Expert interviews'],
};

// ---------- Formatting ----------
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtTime = ms => bkk(ms).toISOString().slice(11, 16);
export const fmtDate = ms => { const d = bkk(ms); return `${d.getUTCDate()} ${M[d.getUTCMonth()]}`; };
export const fmtDateTime = ms => `${fmtDate(ms)} ${bkk(ms).getUTCFullYear()}, ${fmtTime(ms)}`;
export const fmtInt = x => Math.round(x).toLocaleString('en-US');
export const fmt1 = x => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmt2 = x => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtDur = min => { const a = Math.max(1, Math.round(min)); return a < 60 ? `${a} min` : `${Math.floor(a / 60)} h ${String(a % 60).padStart(2, '0')} min`; };
export const fmtThbM = x => `THB ${(x / 1e6).toFixed(1)}M`;
