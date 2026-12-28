import * as D from '../data.js';
import { h, s, setText, dot, swatch, rows, reasons, callBlock, remPx } from '../ui.js';

const MIN = 60e3, DAY = 1440 * MIN, W = 54.6, H = 47.6, EDGE = 1.3;
const { fmtTime, fmtDate, fmtInt, fmt1, fmt2, fmtDur, SITE, ONTOLOGY, STEPS } = D;

// Starting x, y, width, height in rem on the map, then the left-list kinds the card belongs to
const CARDS = {
  machine: [20, 16.28, 14.5, 11.46, 'Dyeing chambers'],
  signals: [38.67, 3.56, 10.55, 4.1, 'Live signals'],
  past: [1.3, 19.95, 11.1, 4.1, 'Batches'],
  next: [15.28, 35.2, 10.55, 4.1, 'Procedures'],
  expert: [27.15, 32.75, 13.5, 6.75, 'Expert know-how'],
  person: [28.62, 42.3, 10.55, 4.1, 'Expert know-how'],
  batch: [42.2, 19.95, 11.1, 4.1, 'Batches'],
  order: [42.2, 12, 11.1, 4.1, 'Customer orders'],
  recipe: [42.2, 27.9, 11.1, 4.1, 'Dye recipes', 'Dyes and chemicals'],
  fabric: [42.2, 35.2, 11.1, 4.1, 'Fabrics'],
  greige: [42.2, 42.3, 11.1, 4.1, 'Knitting machines', 'Operating units'],
  pump: [1.3, 27.9, 11.1, 4.1, 'Dyeing chambers'],
  same: [1.3, 12, 11.1, 4.1, 'Dyeing chambers'],
  repair: [5.3, 3.56, 10.55, 4.1, 'Repair orders'],
  procedure: [15.28, 42.3, 10.55, 4.1, 'Procedures'],
  finishing: [1.3, 42.3, 11.1, 4.1, 'Printing and finishing machines', 'Operating units'],
  unit: [22, 7.13, 10.55, 4.1, 'Operating units'],
  site: [22, 1.36, 10.55, 3.1, 'Operating units'],
  solar: [1.3, 35.2, 11.1, 4.1, 'Live signals'],
};
const HOT = new Set(['signals', 'past', 'next', 'expert']);
const LINKS = [
  ['site', 'has', 'unit', 27.27, 4.46, 27.27, 7.13], ['unit', 'runs', 'machine', 27.27, 11.23, 27.27, 16.28],
  ['repair', 'done on', 'machine', 12.7, 7.66, 21.5, 16.28], ['signals', 'measure', 'machine', 41.8, 7.66, 33.1, 16.28],
  ['same', 'same type as', 'machine', 12.4, 14.8, 20, 18.6], ['same', 'found', 'past', 6.85, 16.1, 6.85, 19.95],
  ['past', 'warns about', 'machine', 12.4, 22, 20, 22], ['machine', 'has', 'pump', 20, 25.4, 12.4, 29.2],
  ['solar', 'powers', 'pump', 6.85, 35.2, 6.85, 32], ['machine', 'dyes', 'batch', 34.5, 22, 42.2, 22],
  ['batch', 'for', 'order', 47.75, 19.95, 47.75, 16.1], ['machine', 'follows', 'recipe', 34.5, 25.4, 42.2, 29.2],
  ['recipe', 'fits', 'fabric', 47.75, 32, 47.75, 35.2], ['fabric', 'made from', 'greige', 47.75, 39.3, 47.75, 42.3],
  ['next', 'ends', 'machine', 21.6, 35.2, 24.4, 27.74], ['procedure', 'sets', 'next', 20.55, 42.3, 20.55, 39.3],
  ['procedure', 'then', 'finishing', 15.28, 44.35, 12.4, 44.35],
  ['expert', 'explains', 'machine', 34.2, 32.75, 31, 27.74], ['person', 'told us', 'expert', 33.9, 42.3, 33.9, 39.5],
];

// How far you can go from a point inside a card, along a direction, before leaving the card.
const exit = ([x, y, w, ht], px, py, dx, dy) => Math.min(dx ? ((dx > 0 ? x + w : x) - px) / dx : Infinity, dy ? ((dy > 0 ? y + ht : y) - py) / dy : Infinity);
// Each link aims at a point inside both cards, on the line it is first drawn on. So the first view is unchanged and a moved card keeps its links.
const AIM = LINKS.map(([a, , b, x1, y1, x2, y2]) => [a, b].map(key => {
  const [x, y, w, ht] = CARDS[key], dx = x2 - x1, dy = y2 - y1, t = ((x + w / 2 - x1) * dx + (y + ht / 2 - y1) * dy) / (dx * dx + dy * dy);
  return [x1 + t * dx - x, y1 + t * dy - y];
}));

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const low = x => x[0].toLowerCase() + x.slice(1);
const kg = x => (x < 1 ? `${fmtInt(x * 1000)} g` : `${fmt1(x)} kg`);
const pct = x => `${Math.max(1, Math.round(x))}%`;
const at = (t, ms) => (fmtDate(t) === fmtDate(ms) ? fmtTime(t) : `${DAYS[new Date(t + 7 * 3600e3).getUTCDay()]} ${fmtTime(t)}`);
const minuteOf = st => Math.min(st.step.min, Math.max(1, Math.round(st.minute)));
const shadeOf = x => h('span', {}, swatch(x.hex), x.name);

const THAI = { 'N-507': 'สีกรมท่า', 'G-512': 'สีเขียวขวด', 'X-520': 'สีดำ', 'R-415': 'สีแดง', 'B-428': 'สีน้ำเงิน', 'G-433': 'สีเขียวมะกอก', 'M-441': 'สีเบอร์กันดี' };
// What the dye master told us that bears on the step Embr is timing: Thai, English, how it backs the call, what it covers.
function knowHow(b, key) {
  const d = b.shade.depth;
  if (key === 'scour' || key === 'neutral') return d === 0
    ? ['ผ้าขาวอย่ารีบถ่ายน้ำ รอให้เปอร์ออกไซด์หมดก่อน', 'For white, don’t rush the drain. Wait until the peroxide is used up.', 'The dye master says to drain a white only once the peroxide is used up.', 'White']
    : ['ก่อนใส่สี ล้างเปอร์ออกไซด์ให้หมดก่อน ไม่งั้นสีไม่ติด', 'Clear all the peroxide before the dye goes in, or the dye won’t take.', 'The dye master says to go on to the dye only once the peroxide is gone.', 'All dyed shades'];
  if (key === 'disperse') return ['ผ้าผสมต้องย้อมโพลีเอสเตอร์ให้จบก่อน แล้วค่อยย้อมฝ้าย', 'For blends, finish the polyester first. Then dye the cotton.', 'The dye master says to finish the polyester before the cotton.', 'Cotton and polyester blends'];
  if (key === 'fix') return ['อย่าเพิ่งรีบล้าง ให้ด่างทำงานให้ครบก่อน สีจะได้ไม่ตก', 'Don’t rinse early. Let the alkali finish, or the colour bleeds.', 'The dye master says to let the alkali finish before the rinse.', 'All dyed shades'];
  if (key === 'soft') return ['น้ำยานุ่มเข้าผ้าหมดแล้วเอาขึ้นได้เลย อย่าแช่ทิ้งไว้', 'Once the softener is in, take it out. Don’t leave it soaking.', 'The dye master says to take the fabric out once the softener is in.', 'All fabrics'];
  if (key !== 'dye') return d > 2
    ? ['สีเข้มล้างจนน้ำใสก็พอ ล้างต่อก็เปลืองน้ำเปล่า ๆ', 'Wash dark shades until the water is clear. More is only waste.', 'The dye master says to stop washing once the water runs clear.', 'Dark shades']
    : ['ผ้าขาวกับสีอ่อนน้ำใสเร็ว ดูน้ำแล้วไปต่อได้เลย', 'White and pale rinse fast. Once the water is clear, move on.', 'The dye master says to move on as soon as the water is clear.', 'White, pale and medium shades'];
  if (d === 1) return ['สีอ่อนเข้าผ้าเร็ว อย่าแช่นานเกิน เดี๋ยวสีเพี้ยน', 'Pale shades take up fast. Hold them too long and the shade drifts.', 'The dye master says a pale shade drifts if it is held too long.', 'Pale shades'];
  if (d === 2) return ['สีกลางให้ดูน้ำในเครื่อง พอสีในน้ำนิ่งแล้วไปต่อได้เลย', 'For medium shades, watch the bath. Once its colour settles, move on.', 'The dye master says to move on once the colour in the bath settles.', 'Medium shades'];
  return [`${THAI[b.shade.code] || 'สีเข้ม'}อย่าเพิ่งใส่ด่าง รอให้สีเข้าผ้านิ่งก่อน`, `For ${b.shade.name.toLowerCase()}, don’t add the alkali yet. Wait until the dye uptake settles.`, 'The dye master says to add the alkali only once the uptake settles.', 'Dark shades'];
}

const JOBS = ['Pump seal changed', 'Nozzle cleaned', 'Reel bearing greased', 'Level probe changed', 'Drain valve changed', 'Lint filter changed', 'Door gasket changed', 'Dosing pump serviced'];
function repairs(m) {
  const r = D.rng(5100 + m.no * 17), list = [];
  let t = D.DAY0, j = Math.floor(r() * JOBS.length);
  for (let i = 0; i < 4; i++) { t -= (9 + r() * 38) * DAY; j = (j + 1 + Math.floor(r() * 6)) % JOBS.length; list.push({ t, job: JOBS[j], min: 35 + Math.round(r() * 30) * 5 }); }
  return { count: 24 + Math.floor(r() * 32), list, check: D.DAY0 + (6 + r() * 40) * DAY };
}

// The closest earlier batch on a machine of the same type: same step, nearest shade, newest first.
// The big sizes are one or two machines each, so they widen to the other big ones, then to all.
function pastBatch(m, b, key, ms) {
  const far = x => (x.shade === b.shade ? 0 : 1 + Math.abs(x.shade.depth - b.shade.depth)) + (x.rft ? 0 : 9);
  for (const same of [x => x.kg === m.kg, x => m.kg >= 800 && x.kg >= 800, () => true]) {
    const peers = D.machines.filter(x => x !== m && same(x)), ids = new Set(peers.map(x => x.id));
    const list = D.allBatches.filter(x => ids.has(x.machine) && x.end <= ms && x.steps.some(y => y.key === key && y.fixed !== y.min));
    if (list.length) return { peers, batch: list.reduce((a, x) => (far(x) <= far(a) ? x : a)) };
  }
}

function look(id, ms) {
  const m = D.machineById.get(id), st = D.stateAt(id, ms), b = st.batch, live = !!st.step, inside = live && !st.block.wash;
  const f = D.focusStep(id, ms), early = f.step.fixed - f.step.min, handed = D.handed.has(id), end = fmtTime(f.step.end);
  const { peers, batch: pb } = pastBatch(m, b, f.step.key, ms), pm = D.machineById.get(pb.machine), pi = pb.steps.findIndex(x => x.key === f.step.key), ps = pb.steps[pi];
  const [thai, english, says, covers] = knowHow(b, f.step.key), fix = repairs(m), first = b.steps[0], energy = D.batchPump(b);
  const sensors = ONTOLOGY.counts.find(x => x[0] === 'Live signals')[1] / D.machines.length, knit = ONTOLOGY.counts.find(x => x[0] === 'Knitting machines')[1], known = ONTOLOGY.counts.find(x => x[0] === 'Expert know-how')[1];
  const shade = b.shade.name.toLowerCase(), pastSaid = ps.fixed > ps.min ? `was done by minute ${ps.min}` : `needed ${ps.min} minutes`;
  const stepRow = live ? `${st.stepName}, minute ${minuteOf(st)} of ${st.step.min}` : `${STEPS[first.key].name}, from ${at(b.start, ms)}`;
  const seen = `${st.S?.signal}, ${pct(st.signal)}`, extra = b.fabric.content.includes(',') ? b.fabric.name.replace('Jersey with spandex', 'Spandex jersey') : b.fabric.content;
  const fabricLine = `${extra}, ${b.fabric.gsm} gsm, ${b.fabric.width} in`, dyes = b.shade.dyes, onWeight = +dyes.reduce((a, d) => a + d[1], 0).toFixed(2);
  const nextTitle = handed ? `${f.S.short} on fixed time` : f.step.key === 'dye' ? 'Dose the alkali' : `${early > 0 ? 'End' : 'Hold'} the ${low(f.S.short)} step`;
  const twin = ['Open the twin', 'twin', id], plan = ['Open the plan', 'plan'];
  const now = f.started && !f.done ? `${f.S.signal}: ${pct(f.signalNow)}. It levels off at ${Math.round(f.top)}%.`
    : f.done ? `${f.S.done} The step ended at ${end}.`
    : live ? `The bath is at ${fmt1(st.temp)} °C. ${f.S.name} starts at ${at(f.step.start, ms)}.` : `${m.name} is clean and free. ${b.shade.name} goes in at ${at(b.start, ms)}.`;

  return {
    machine: { tone: 'white', kicker: 'Machine', title: m.name, lead: `Dyes knitted fabric in ropes, up to ${fmtInt(m.kg)} kg at a time.`,
      rows: () => [
        ['Runs in', `Dyeing, ${D.machines.length} chambers`], ['Same type as', peers.length > 1 ? `${pm.name} and ${peers.length - 1} more` : pm.name],
        [inside ? 'Dyeing now' : 'Dyes next', h('span', {}, swatch(b.shade.hex), `${b.shade.name}, ${fmtInt(b.kg)} kg`)], ['Step', stepRow],
        ['Watch', live ? seen : `Fabric in at ${at(b.start, ms)}`, 'orange'],
      ],
      why: [['blue', now], ['purple', `${pm.name} ${pastSaid} on ${pb.shade.name.toLowerCase()}, ${fmtDate(pb.end).replace(' ', '\u00a0')}.`], ['orange', says], ['green', `The batch is out at ${at(b.end, ms)}. Order ${b.order} is due at ${at(b.due, ms)}.`]] },
    site: { tone: 'grey', kicker: 'Site', title: SITE.name, lead: `Knitting, dyeing, printing and finishing in one mill. In business since ${SITE.since}.`,
      rows: () => [['Address', SITE.address], ['Operating units', String(ONTOLOGY.units.length)], ['Finished fabric', `${fmtInt(SITE.finishedKgMonth / 1000)} tonnes a month`], ['Knitting', `${SITE.knitTonnesDay} tonnes a day`], ['Dyeing', `${SITE.dyeTonnesDay} tonnes a day`], ['Rooftop solar', `${fmtInt(SITE.solarKwp)} kWp`]] },
    unit: { tone: 'grey', kicker: 'Operating unit', title: 'Dyeing', sub: `${D.machines.length} chambers, ${SITE.dyeTonnesDay} t a day`, lead: 'Scours, dyes, rinses and softens the knitted fabric.', go: [plan],
      rows: () => { const x = D.millAt(ms), n = D.machines.length; return [['Dyeing chambers', String(n)], ['Smallest to largest', `${D.machines[0].kg} to ${fmtInt(D.machines.at(-1).kg)} kg`], ['Running now', x.running === n ? `all ${n}` : `${x.running} of ${n}`], ['Dyed, last 24 hours', `${fmt1(x.tonnes)} tonnes`], ['Right first time', x.rft === 1 ? 'every batch' : `${fmt1(x.rft * 100)}%`], ['Pump power now', `${fmtInt(x.pumpKw)} kW`]]; } },
    repair: { tone: 'purple', kicker: 'Repair orders', title: `${fix.count} past jobs`, sub: `Last: ${low(fix.list[0].job)}`, lead: `Every job the repair team closed on ${m.name}.`,
      rows: () => [['Past jobs', String(fix.count)], ['Next check', fmtDate(fix.check)], ...fix.list.map(x => [fmtDate(x.t), `${x.job}, ${fmtDur(x.min)}`])] },
    signals: { tone: 'blue', kicker: 'Live signals', title: `${sensors} sensors`, sub: live ? `${st.S.signal} ${pct(st.signal)}` : `Bath ${fmt1(st.temp)} °C, ready`, lead: 'Read every second from the dyeing controller, the pump inverter and the power meter.', go: [twin],
      rows: () => live ? [
        [st.S.signal, pct(st.signal), 'orange'], ['Bath temperature', `${fmt1(st.temp)} °C`], ['Bath pH', fmt1(st.ph)], ['Nozzle pressure', `${fmt2(st.bar)} bar`], ['Bath flow', `${fmtInt(st.flow)} m³/h`],
        ['Pump speed', `${fmt1(st.hz)} Hz`], ['Fabric speed', `${fmtInt(st.fabricSpeed)} m/min`], ['One turn of the fabric', `${fmt1(st.cycle)} min`],
      ] : [['Reporting', `all ${sensors} sensors`], ['Bath temperature', `${fmt1(st.temp)} °C`], ['Last batch out', at(st.last.end, ms)], ['Next batch in', at(b.start, ms), 'orange'], ['Pump starts at', `${first.hz} Hz`]] },
    same: { tone: 'white', kicker: 'Machine', title: pm.name, sub: pm.kg === m.kg ? `Same type, ${fmtInt(pm.kg)} kg` : `Same build, ${fmtInt(pm.kg)} kg`, lead: `What Embr learns on one machine, it uses on the other${peers.length > 1 ? 's' : ''} of this type.`, go: [[`Open ${pm.name}`, 'ontology', pm.id], ['Its twin', 'twin', pm.id]],
      rows: () => { const p = D.stateAt(pm.id, ms), q = p.batch; return [['Takes up to', `${fmtInt(pm.kg)} kg`], ['Main pump', `${pm.ratedKw} kW`], [p.step && !p.block.wash ? 'Dyeing now' : 'Dyes next', shadeOf(q.shade)], ['Fabric', q.fabric.code], ['Step', p.step ? p.stepName : `Starts at ${at(q.start, ms)}`], ['Machines of this type', String(peers.length + 1)]]; } },
    past: { tone: 'purple', kicker: 'Past batch', title: ps.fixed > ps.min ? `Done by minute ${ps.min}` : `Needed ${ps.min} min, not ${ps.fixed}`, sub: `${pb.shade.name}, ${pm.name}`, lead: `${STEPS[ps.key].name}: ${low(STEPS[ps.key].done)}`, go: [['See that call', 'calls', `${pb.id}-S${pi}`], [`Open ${pm.name}`, 'ontology', pm.id]],
      rows: () => [['Batch', `${pb.id}, ${fmtInt(pb.kg)} kg`], ['Shade', shadeOf(pb.shade)], ['Fabric', pb.fabric.code], [`${STEPS[ps.key].short} step`, `${ps.min} min, fixed recipe ${ps.fixed}`, 'orange'], ['Colour difference', `${fmt2(pb.deltaE)}, limit ${fmt1(D.SHADE_LIMIT)}`], ['Pump energy saved', `${fmtInt(D.batchPump(pb).savedKwh)} kWh`], ['Out of the machine', `${fmtDate(pb.end)}, ${fmtTime(pb.end)}`]] },
    pump: { tone: 'white', kicker: 'Main pump', title: `${m.ratedKw} kW pump`, sub: live ? `${fmt1(st.hz)} Hz now, ${fmt1(st.kw)} kW` : `${first.hz} Hz from ${at(b.start, ms)}`, lead: 'Pushes the bath through the nozzle, which carries the fabric round.', go: [['Open the pumps', 'pumps', id]],
      rows: () => [['Rated power', `${m.ratedKw} kW`], ...(live ? [['Speed now', `${fmt1(st.hz)} Hz`], ['Power now', `${fmt1(st.kw)} kW`], ['Nozzle pressure', `${fmt2(st.bar)} bar`], ['Fabric needs at least', `${fmt2(st.needBar)} bar`]] : [['First speed', `${first.hz} Hz`], ['Starts at', at(b.start, ms)]]), ['Power at full speed', `${fmt1(m.fullKw)} kW`], ['Saved on this batch', `${fmtInt(energy.savedKwh) === '0' ? fmt1(energy.savedKwh) : fmtInt(energy.savedKwh)} kWh`]] },
    solar: { tone: 'blue', kicker: 'Rooftop solar', title: `${fmtInt(SITE.solarKwp)} kWp`, sub: `${fmtInt(SITE.solarKwhDay)} kWh a day`, lead: 'Panels on the mill roofs. All of the power is used on site.', go: [plan],
      rows: () => [['Size', `${fmtInt(SITE.solarKwp)} kWp`], ['Makes', `${fmtInt(SITE.solarKwhDay)} kWh a day`], ...SITE.solarByBuilding.map(x => [`House no. ${x[0]}`, `${fmtInt(x[1])} kWp`]), ['Grid price now', `THB ${fmt2(D.rateAt(ms))} a kWh`]] },
    order: { tone: 'green', kicker: 'Order', title: b.order, sub: `${b.buyer.split(', ')[1]}, due ${at(b.due, ms)}`, lead: `${b.buyer.split(', ')[0]} for ${b.buyer.split(', ')[1]}.`, go: [plan],
      rows: () => [['Market', b.buyer.split(', ')[1]], ['Shade', shadeOf(b.shade)], ['Fabric', b.fabric.code], ['Weight', `${fmtInt(b.kg)} kg`], ['Out of the machine', at(b.end, ms)], ['Due', at(b.due, ms)], ['Time in hand', fmtDur((b.due - b.end) / MIN)]] },
    batch: { tone: 'purple', kicker: inside ? 'Batch in the machine' : 'Next batch', title: `${b.id}, ${fmtInt(b.kg)} kg`, sub: inside ? `Minute ${Math.max(1, Math.round(st.batchMinute))}, out at ${at(b.end, ms)}` : `Goes in at ${at(b.start, ms)}`, lead: `${b.shade.name} on ${low(b.fabric.name).replace(/^cvc/, 'CVC').replace(/french/, 'French')}.`, go: [twin, plan],
      rows: () => [['Lot', b.lot], ['Weight', `${fmtInt(b.kg)} kg`], ['Order', b.order], ['Step', stepRow], [inside ? 'Went in' : 'Goes in', at(b.start, ms)], ['Out of the machine', at(b.end, ms)], ['Time in the machine', fmtDur(b.embrMin)], ['On the fixed recipe', fmtDur(b.fixedMin)]] },
    recipe: { tone: 'green', kicker: 'Recipe', title: `${b.shade.code} ${b.shade.name}`, sub: `${dyes.length === 1 ? '1 dye' : dyes.length + ' dyes'}, ${onWeight}% on weight`, lead: `From the colour lab. Dyes are weighed for ${fmtInt(b.kg)} kg of fabric.`, go: [twin],
      rows: () => [['Shade', shadeOf(b.shade)], ...dyes.map(d => [d[0], `${d[1]}%, ${kg((b.kg * d[1]) / 100)}`]), ...(b.shade.salt ? [['Salt', `${b.shade.salt} g/l`], ['Soda ash', `${b.shade.soda} g/l`]] : []), ['Colour limit', `${fmt1(D.SHADE_LIMIT)} delta E`]] },
    fabric: { tone: 'green', kicker: 'Fabric', title: b.fabric.code, sub: fabricLine.length > 27 ? fabricLine.slice(0, fabricLine.lastIndexOf(',')) : fabricLine, lead: `${b.fabric.name}, from LVW’s own range.`,
      rows: () => [['Product code', b.fabric.code], ['Content', b.fabric.content], ['Yarn', b.fabric.yarn], ['Weight', `${b.fabric.gsm} gsm`], ['Width', `${b.fabric.width} in`], ['In this batch', `${fmtInt((b.kg * 1000) / (b.fabric.gsm * b.fabric.width * 0.0254))} m`]] },
    greige: { tone: 'white', kicker: 'Greige', title: 'Circular knitting', sub: `${knit} knitting machines`, lead: 'Knits the raw fabric that goes into the dyehouse.', go: [plan],
      rows: () => [['Knitting machines', String(knit)], ['Makes', `${SITE.knitTonnesDay} tonnes a day`], ['Yarn for this fabric', b.fabric.yarn], ['Lot', b.lot], ['Weight', `${fmtInt(b.kg)} kg`], ['Kept in', `${SITE.buildings[2][1]}, ${SITE.buildings[2][0]}`]] },
    next: { tone: 'green', kicker: 'Next step', title: nextTitle, sub: handed ? `Runs to minute ${f.step.fixed}` : `Minute ${f.step.min}, ${f.done ? 'done' : 'at'} ${at(f.step.end, ms)}`, lead: f.S.why, go: [twin],
      rows: () => [['Step', f.S.name], ['Embr ends it at', `minute ${f.step.min}`, 'orange'], ['Fixed recipe ends it at', `minute ${f.step.fixed}`], ['Time', at(f.step.end, ms)], [early > 0 ? 'Time saved' : 'Extra time for the shade', `${Math.abs(early)} min`], ['Embr waits for', f.S.signal.toLowerCase()], ['Levels off at', `${Math.round(f.top)}%`]] },
    procedure: { tone: 'green', kicker: 'Procedure', title: `${b.fabric.kind === 'blend' ? 'Blend' : 'Cotton'}, ${['white', 'pale shade', 'medium shade', 'dark shade', 'deep shade'][b.shade.depth]}`, sub: `${b.steps.length} steps, ${fmtDur(b.embrMin)}`, lead: 'LVW’s steps for this fabric and shade. The dye master sets the limits.',
      rows: () => b.steps.map(x => [STEPS[x.key].name, `${x.min} min at ${x.hz} Hz`, x === f.step && 'orange']) },
    finishing: { tone: 'white', kicker: 'Finishing', title: `${SITE.stenters} open-width stenters`, sub: `Batch arrives at ${at(b.end, ms)}`, lead: 'Dries the fabric and sets its width and weight.', go: [plan],
      rows: () => [['Stenters', String(SITE.stenters)], ['Finishes', `${fmtInt(SITE.finishedKgMonth / 1000)} tonnes a month`], ['This batch arrives', at(b.end, ms), 'orange'], ['Set the width to', `${b.fabric.width} in`], ['Set the weight to', `${b.fabric.gsm} gsm`], ['Building', `${SITE.buildings[0][1]}, ${SITE.buildings[0][0]}`]] },
    expert: { tone: 'orange', kicker: 'Expert know-how', title: `“${thai}”`, sub: english, lead: english,
      rows: () => [['Told us', 'Dye master'], ['Covers', covers], ['Used now on', `${m.name}, ${shade}`], ['Said in', 'Expert interviews'], ['Expert notes in all', String(known)]] },
    person: { tone: 'orange', kicker: 'Person', title: 'Dye master', sub: '28 years at the mill', lead: 'Sets the limits for every shade. Embr works inside them.',
      rows: () => [['At the mill', '28 years'], ['Expert notes in all', String(known)], ['Lowest pump speed, this step', `${f.S.minHz} Hz`], ['Colour limit', `${fmt1(D.SHADE_LIMIT)} delta E`], ['Knows best', covers]] },
  };
}

export function mount(root, ctx, id) {
  root.classList.add('with-side');
  let mid = D.machineById.has(id) ? id : ctx.machine, chosen = 'machine', kind = null, view = null, shape = '', callText = '', gl = null, dead = false;

  const kinds = ONTOLOGY.counts.map(([name, n, tone]) => h('button', { 'aria-pressed': 'false', onclick: () => { kind = kind === name ? null : name; mark(); } }, dot(tone), h('span', {}, name), h('span', { cls: 'n' }, fmtInt(n))));
  const cards = {}, stage = h('div', { cls: 'stage' });
  const lines = LINKS.map(() => s('line', {})), labels = LINKS.map(([, text]) => h('span', { cls: 'link' }, text));
  const spots = Object.fromEntries(Object.entries(CARDS).map(([key, c]) => [key, c.slice(0, 4)]));
  const render = h('span', { cls: 'render' });
  for (const [key, [x, y, w, ht]] of Object.entries(CARDS)) {
    const c = { tone: h('span', {}), kicker: h('span', {}), swatch: key === 'recipe' ? swatch('#000') : null, title: h('span', {}), sub: h('span', { cls: 'sub' }) };
    c.el = h('button', { cls: `card c-${key}${HOT.has(key) ? ' hot' : ''}`, style: { left: x + 'rem', top: y + 'rem', width: w + 'rem', height: ht + 'rem' }, onclick: () => choose(key) },
      key === 'machine' ? render : null, h('span', { cls: 'kick' }, c.tone, c.kicker), h('span', { cls: 'name' }, c.swatch, c.title), key === 'site' || key === 'machine' ? null : c.sub);
    cards[key] = c;
  }
  LINKS.forEach(([a, , b], i) => { if (b === 'machine' && HOT.has(a)) { lines[i].classList.add('hot'); labels[i].classList.add('hot'); } });
  stage.append(s('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, lines), ...labels, ...Object.values(cards).map(c => c.el));
  const icon = d => s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('path', { d }));
  const tool = (label, d, onclick) => h('button', { 'aria-label': label, title: label, onclick }, icon(d));
  const tools = h('div', { cls: 'tools' }, tool('Fit the map', 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10', () => glide(fit)),
    tool('Zoom in', 'M8 3v10M3 8h10', () => glide(() => zoom(1.3))), tool('Zoom out', 'M3 8h10', () => glide(() => zoom(1 / 1.3))));
  const centre = h('section', { cls: 'centre', 'aria-label': 'What the machine is linked to. Drag to move, scroll to zoom.', tabindex: 0 }, stage, tools);

  const sizes = new Map(); for (const m of D.machines) sizes.set(m.kg, [...(sizes.get(m.kg) || []), m]);
  const picker = h('select', { 'aria-label': 'Choose a machine', onchange: () => ctx.go('ontology', picker.value) },
    [...sizes].map(([size, list]) => h('optgroup', { label: `${fmtInt(size)} kg` }, list.map(m => h('option', { value: m.id }, `${m.no} of ${D.machines.length}`)))));
  const body = h('div', { cls: 'panel-body' }), foot = h('div', { cls: 'foot' }), panel = h('aside', { cls: 'panel', 'aria-label': 'Selected object' }, body, foot);

  root.append(h('aside', { cls: 'side' }, h('h2', {}, 'What Embr knows'), h('div', { cls: 'kinds' }, kinds), h('h2', {}, 'Where it comes from'),
    h('ul', {}, ONTOLOGY.sources.map(x => h('li', {}, x))), h('p', {}, 'Embr sits on top. No system is replaced.')), centre, panel);

  function mark() {
    ONTOLOGY.counts.forEach(([name], i) => kinds[i].setAttribute('aria-pressed', name === kind));
    for (const [key, c] of Object.entries(cards)) {
      c.el.classList.toggle('on', key === chosen); c.el.setAttribute('aria-pressed', key === chosen);
      c.el.classList.toggle('off', !!kind && !CARDS[key].includes(kind));
    }
    for (const x of [...lines, ...labels]) x.classList.toggle('off', !!kind);
  }
  function choose(key) {
    chosen = key; mark(); sync(ctx.now()); body.scrollTop = 0;
    if (flat.matches) panel.scrollIntoView({ behavior: 'smooth' }); else reveal(key);
  }

  // ---------- Moving around the map: drag to pan, scroll or pinch to zoom, drag a card to move it ----------
  const flat = matchMedia('(max-width:900px)'); // phones get a plain list of cards
  const cam = { x: 0, y: 0, k: 1 }, fingers = new Map();
  let fitted = true, fitK = 1, grab = null, dragged = false, top = 0;
  const keep = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function place() {
    const r = remPx() * cam.k, spare = 80; // px of the map that always stay in view
    cam.x = keep(cam.x, spare - W * r, centre.clientWidth - spare); cam.y = keep(cam.y, spare - H * r, centre.clientHeight - spare);
    centre.style.setProperty('--x', cam.x + 'px'); centre.style.setProperty('--y', cam.y + 'px'); centre.style.setProperty('--k', cam.k);
  }
  function fit() {
    const all = Object.values(spots), r = remPx(), x0 = Math.min(...all.map(c => c[0])) - EDGE, y0 = Math.min(...all.map(c => c[1])) - EDGE;
    const w = Math.max(...all.map(c => c[0] + c[2])) + EDGE - x0, ht = Math.max(...all.map(c => c[1] + c[3])) + EDGE - y0, cw = centre.clientWidth, ch = centre.clientHeight;
    fitted = true; fitK = cam.k = Math.min(1, cw / (w * r), ch / (ht * r));
    cam.x = (cw - w * r * cam.k) / 2 - x0 * r * cam.k; cam.y = (ch - ht * r * cam.k) / 2 - y0 * r * cam.k;
    place();
  }
  function pan(dx, dy) { fitted = false; cam.x += dx; cam.y += dy; place(); }
  function zoom(by, x = centre.clientWidth / 2, y = centre.clientHeight / 2) {
    const k = keep(cam.k * by, fitK * 0.5, 2.5), f = k / cam.k;
    fitted = false; cam.x = x - (x - cam.x) * f; cam.y = y - (y - cam.y) * f; cam.k = k; place();
  }
  function glide(move) { centre.classList.add('glide'); move(); setTimeout(() => centre.classList.remove('glide'), 220); }
  function reveal(key) { // bring a card into view if any of it is outside
    const r = remPx() * cam.k, [x, y, w, ht] = spots[key], gap = 16;
    const by = (lo, size, room) => (lo < gap || size > room - 2 * gap ? gap - lo : Math.min(0, room - gap - size - lo));
    const dx = by(cam.x + x * r, w * r, centre.clientWidth), dy = by(cam.y + y * r, ht * r, centre.clientHeight);
    if (!fitted && (dx || dy)) glide(() => pan(dx, dy));
  }
  function drawLinks(key) {
    LINKS.forEach(([a, , b], i) => {
      if (key && a !== key && b !== key) return;
      const A = spots[a], B = spots[b], [p, q] = AIM[i], x = A[0] + p[0], y = A[1] + p[1], dx = B[0] + q[0] - x, dy = B[1] + q[1] - y;
      const from = exit(A, x, y, dx, dy), to = 1 - exit(B, x + dx, y + dy, -dx, -dy), show = from < to, mid = (from + to) / 2;
      lines[i].style.display = labels[i].style.display = show ? '' : 'none';
      if (!show) return; // the cards overlap
      for (const [k, v] of [['x1', x + from * dx], ['y1', y + from * dy], ['x2', x + to * dx], ['y2', y + to * dy]]) lines[i].setAttribute(k, v.toFixed(2));
      labels[i].style.left = (x + mid * dx).toFixed(2) + 'rem'; labels[i].style.top = (y + mid * dy).toFixed(2) + 'rem';
    });
  }
  const local = e => { const b = centre.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  centre.addEventListener('wheel', e => {
    if (flat.matches) return;
    e.preventDefault();
    const step = e.deltaY * (e.deltaMode ? 16 : 1);
    zoom(Math.exp(-keep(step, -120, 120) * (e.ctrlKey ? 0.01 : 0.0016)), ...local(e)); // a trackpad pinch arrives as ctrl + wheel with small steps
  }, { passive: false });
  centre.addEventListener('pointerdown', e => {
    dragged = false;
    if (flat.matches || e.button || e.target.closest('.tools')) return;
    fingers.set(e.pointerId, local(e));
    grab = fingers.size > 1 ? null : { key: Object.keys(cards).find(k => cards[k].el.contains(e.target)), x: e.clientX, y: e.clientY };
  });
  centre.addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = local(e), dx = now[0] - was[0], dy = now[1] - was[1];
    if (fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)[1], gap = p => Math.hypot(p[0] - other[0], p[1] - other[1]);
      dragged = true; pan(dx / 2, dy / 2); zoom(gap(now) / Math.max(1, gap(was)), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    } else if (grab) {
      if (!dragged && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 4) return; // still a click
      if (!dragged) { dragged = true; centre.setPointerCapture(e.pointerId); centre.classList.add('grabbing'); if (grab.key) cards[grab.key].el.style.zIndex = ++top; }
      if (grab.key) {
        const spot = spots[grab.key], el = cards[grab.key].el, r = remPx() * cam.k;
        spot[0] += dx / r; spot[1] += dy / r; el.style.left = spot[0] + 'rem'; el.style.top = spot[1] + 'rem'; drawLinks(grab.key);
      } else pan(dx, dy);
    }
    fingers.set(e.pointerId, now);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) centre.addEventListener(type, e => {
    if (type === 'pointerleave' && centre.hasPointerCapture(e.pointerId)) return;
    fingers.delete(e.pointerId); grab = null; centre.classList.remove('grabbing');
  });
  centre.addEventListener('click', e => { if (dragged && e.detail) e.stopPropagation(); }, true); // letting go of a card is not a click on it
  centre.addEventListener('keydown', e => {
    const move = { ArrowLeft: () => pan(60, 0), ArrowRight: () => pan(-60, 0), ArrowUp: () => pan(0, 60), ArrowDown: () => pan(0, -60), '+': () => zoom(1.3), '=': () => zoom(1.3), '-': () => zoom(1 / 1.3), 0: fit }[e.key];
    if (!move || flat.matches || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); glide(move);
  });
  centre.addEventListener('focusin', e => { const key = Object.keys(cards).find(k => cards[k].el === e.target); if (key && !flat.matches && e.target.matches(':focus-visible')) reveal(key); });

  function drawPanel() {
    const o = view[chosen], list = o.rows(), words = v => (typeof v === 'string' ? v : v.textContent);
    const next = [chosen, mid, o.title, o.lead, o.why?.length, ...list.map(r => r[0] + (typeof r[1] === 'string' ? '' : words(r[1])))].join('|');
    if (next === shape) {
      const cells = body.querySelector('.rows').children;
      list.forEach(([, v, tone], i) => { if (typeof v === 'string') setText(tone ? cells[i].lastChild.firstChild : cells[i].lastChild, v); });
      o.why?.forEach(([, v], i) => setText(body.querySelectorAll('.reasons li')[i].lastChild, v));
      if (o.why) setText(body.querySelector('h2'), D.handed.has(mid) ? 'What Embr still sees' : 'Why Embr made this call');
      return;
    }
    shape = next;
    const linked = LINKS.filter(l => l[0] === chosen || l[2] === chosen).map(l => (l[0] === chosen ? l[2] : l[0]));
    body.replaceChildren(h('div', { cls: 'kicker' }, o.kicker), h('div', { cls: 'head' }, h('h1', {}, o.title), chosen === 'machine' ? picker : null), h('p', { cls: 'lead' }, o.lead), rows(list),
      ...(o.why ? [h('h2', {}, D.handed.has(mid) ? 'What Embr still sees' : 'Why Embr made this call'), reasons(o.why)]
        : [h('h2', {}, 'Linked to'), h('div', { cls: 'linked' }, linked.map(k => h('button', { onclick: () => choose(k) }, h('span', {}, view[k].kicker), h('span', {}, view[k].title)))),
          o.go ? h('div', { cls: 'go' }, o.go.map(([label, key, to]) => h('a', { cls: 'btn dark', href: '#' + key + (to ? '/' + to : '') }, label))) : null].filter(Boolean)));
  }
  function drawCall(ms) {
    const c = D.twinCall(mid, ms), handed = D.handed.has(mid), text = mid + c.title + c.text + handed;
    if (text === callText) return;
    const had = foot.contains(document.activeElement) && document.activeElement.classList.contains('line');
    callText = text;
    foot.replaceChildren(callBlock({ ...c, buttons: [['See the evidence', () => ctx.go('calls', c.callId), 'main'], [handed ? 'Give Embr control' : 'Hand back to operator', () => { handed ? D.handed.delete(mid) : D.handed.add(mid); sync(ctx.now()); }]] }));
    if (had) foot.querySelector('.line').focus();
  }
  function sync(ms) {
    view = look(mid, ms); picker.value = mid;
    for (const [key, c] of Object.entries(cards)) {
      const o = view[key];
      c.tone.className = 'dot ' + o.tone; setText(c.kicker, o.kicker); setText(c.title, o.title); if (o.sub) setText(c.sub, o.sub);
    }
    const st = D.stateAt(mid, ms);
    cards.recipe.swatch.style.background = st.batch.shade.hex;
    drawPanel(); drawCall(ms);
    gl?.update({ shadeHex: st.shadeHex, exhaustion: st.exhaustion, level: st.level, hz: st.hz, temp: st.temp, running: st.status !== 'waiting', alertPart: st.step?.key === 'dye' && !D.handed.has(mid) ? 'dosing' : null });
  }

  const resized = new ResizeObserver(() => (fitted ? fit() : place()));
  resized.observe(centre); drawLinks(); fit();
  mark(); sync(ctx.now());
  import('../three/machine.js').then(({ createMachine }) => {
    if (dead) return;
    gl = createMachine(render, { view: 'whole', background: '#232326' });
    sync(ctx.now());
  }).catch(() => render.remove());

  return {
    update: sync,
    open(next) { mid = D.machineById.has(next) ? next : ctx.machine; chosen = 'machine'; mark(); sync(ctx.now()); body.scrollTop = 0; },
    destroy() { dead = true; resized.disconnect(); gl?.destroy(); },
  };
}
