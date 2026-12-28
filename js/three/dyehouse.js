import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FALLBACK = new URL('../../img/dyehouse-fallback.png', import.meta.url).href;

const C = {
  steel: '#d6d6d3', steelMid: '#acaeaf', steelDark: '#77797d', frame: '#64676b', dark: '#34363a', black: '#17181a',
  yellow: '#c9a53c', orange: '#f2a04a', blue: '#8fb7ff', slab: '#2c2d30', aisle: '#3c3e42', white: '#e2e2df', glass: '#3a4250',
};

// Metres. R drum radius, L drum length, n fabric tubes, pitch along the row.
const SIZES = {
  20: { R: 0.4, L: 0.7, n: 1, pitch: 1.55, s: 0.6 },
  50: { R: 0.46, L: 0.9, n: 1, pitch: 1.95, s: 0.62 },
  75: { R: 0.53, L: 1.05, n: 1, pitch: 2.05, s: 0.68 },
  100: { R: 0.6, L: 1.2, n: 1, pitch: 1.97, s: 0.72 },
  300: { R: 1.02, L: 2.2, n: 2, pitch: 3.4, s: 1 },
  500: { R: 1.14, L: 3.45, n: 4, pitch: 4.75, s: 1 },
  800: { R: 1.24, L: 4.55, n: 5, pitch: 5.95, s: 1 },
  1000: { R: 1.28, L: 5.4, n: 5, pitch: 6.9, s: 1 },
  1200: { R: 1.32, L: 6.2, n: 6, pitch: 7.8, s: 1 },
  1500: { R: 1.36, L: 7.3, n: 7, pitch: 9, s: 1 },
  1800: { R: 1.4, L: 8.7, n: 8, pitch: 10.4, s: 1 },
};

const range = (a, b) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a < b ? a + i : a - i));
const WING = 23.8, GAP = 3;
// Every row faces +z. `left` and `right` are machine numbers either side of the cross aisle, in x order.
const ROWS = [
  { z: -14.6, left: [78, 77], right: [76, 75] },
  { z: -7.7, left: range(72, 69), right: [74, 73] },
  { z: -0.8, left: range(68, 64), right: range(63, 59) },
  { z: 6.5, left: range(45, 51), right: range(52, 58) },
  { z: 10.6, left: range(33, 44), right: range(25, 32) },
  { z: 13.9, left: range(13, 24), right: range(1, 12) },
];
const RACK_BACK = 1.95;
const RACK_HEIGHTS = [3.3, 3.3, 3.2, 0, 1.9, 1.9];
const HOT_Y = 4.75, COOL_Y = 4.3;
const HOT_MAIN_Z = ROWS[0].z - RACK_BACK, COOL_MAIN_Z = ROWS[1].z - RACK_BACK;
const BOILER = { x: 21.6, z: -14.4 }, HEAT = { x: 18.9, z: COOL_MAIN_Z }, EFFLUENT = { x: 23.1, z: -6.4 };

const ZONES = {
  greige: [-29.6, 3.7, -9], dosing: [-30.4, 1.9, 7.6], lab: [21.6, 1.5, 11.4], stenter: [30.4, 3.1, -1.5],
  boiler: [BOILER.x + 1.9, 8.6, BOILER.z], heat: [HEAT.x, 5.75, HEAT.z], effluent: [EFFLUENT.x, 1.75, EFFLUENT.z],
};

const VIEW = { target: new THREE.Vector3(0.6, 0.4, 0.7), azimuth: -0.42, elevation: 0.58, distance: 70, fov: 36, aspect: 1080 / 525 };

/** Collects primitives, bakes a colour and a little floor darkening into each, and merges them into one geometry. */
class Kit {
  constructor(shaded = true) { this.parts = []; this.shaded = shaded; }

  add(geo, color, x = 0, y = 0, z = 0, m) {
    if (m) geo.applyMatrix4(m);
    geo.translate(x, y, z);
    geo.deleteAttribute('uv');
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) {
      const k = this.shaded ? 0.55 + 0.45 * THREE.MathUtils.smoothstep(pos.getY(i), -0.1, 1.5) : 1;
      col.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(geo);
    return this;
  }

  box(w, h, d, x, y, z, color, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry && new THREE.Matrix4().makeRotationY(ry));
  }

  soft(w, h, d, x, y, z, color, r = 0.06) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z);
  }

  cyl(r, len, x, y, z, axis, color, seg = 16, r2 = r) {
    const geo = new THREE.CylinderGeometry(r2, r, len, seg);
    if (axis === 'x') geo.rotateZ(-Math.PI / 2);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    return this.add(geo, color, x, y, z);
  }

  dome(r, h, x, y, z, color, seg = 24) {
    const geo = new THREE.SphereGeometry(r, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    return this.add(geo.scale(1, h / r, 1), color, x, y, z);
  }

  /** Straight runs with ball elbows, the way the pipework reads at this scale. */
  pipe(points, r, color, seg = 10) {
    for (let i = 1; i < points.length; i++) {
      const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]), d = b.clone().sub(a);
      if (d.length() < 0.01) continue;
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      this.add(new THREE.CylinderGeometry(r, r, d.length(), seg, 1, i > 1 && i < points.length - 1), color, ...a.add(b).multiplyScalar(0.5), m);
      if (i > 1) this.add(new THREE.SphereGeometry(r * 1.02, seg, 8), color, ...points[i - 1]);
    }
    return this;
  }

  /** Two yellow rails and posts along a floor-plan polyline. */
  rail(points, y, h = 0.95) {
    for (const k of [0.55, 1]) this.pipe(points.map(([x, z]) => [x, y + h * k, z]), 0.028, C.yellow, 5);
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.1));
      for (let j = i > 1 ? 1 : 0; j <= n; j++) this.cyl(0.028, h, ax + ((bx - ax) * j) / n, y + h / 2, az + ((bz - az) * j) / n, 'y', C.yellow, 5);
    }
    return this;
  }

  build() {
    const geo = mergeGeometries(this.parts);
    this.parts.forEach((p) => p.dispose());
    return geo;
  }
}

const isMini = (d) => d.s < 1;
const centreY = (d) => d.R + (isMini(d) ? 0.5 : 0.52);
const plateTop = (d) => centreY(d) + d.R + 0.55;
const pumpAt = (d) => [d.L / 2 + 0.3 * d.s, 0.42 * d.s, d.R * 0.62];
const reelAt = (d) => (isMini(d) ? [0, centreY(d) + d.R + 0.24 * d.s, -0.12 * d.s] : [0, plateTop(d) + 0.3, d.R * 0.42]);
const topOf = (d) => (isMini(d) ? centreY(d) + d.R + 0.62 * d.s : plateTop(d) + 0.6);
const frontOf = (kg, d) => (kg >= 300 ? d.R + 1.2 : d.R + 0.4 * d.s);
const cabinetAt = (d) => (isMini(d) ? [-d.L / 2 - 0.42 * d.s, 1.15, d.R * 0.7] : [-d.L / 2 - 0.3, 2.05, d.R * 0.72]);

function buildMachine(kg) {
  const d = SIZES[kg], { R, L, n, s } = d;
  const body = new Kit(), shade = new Kit(false), cy = centreY(d), mini = isMini(d);

  // Drum with dished ends, lying across the bay.
  const dish = R * 0.3, half = L / 2 - dish;
  const profile = [];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); profile.push(new THREE.Vector2(R * Math.sin(a), -half - dish * Math.cos(a))); }
  for (let i = 6; i >= 0; i--) { const a = (i / 6) * (Math.PI / 2); profile.push(new THREE.Vector2(R * Math.sin(a), half + dish * Math.cos(a))); }
  body.add(new THREE.LatheGeometry(profile, 36).rotateZ(-Math.PI / 2), C.steel, 0, cy, 0);
  for (let i = 0; i <= n; i++) body.cyl(R * 1.012, 0.035, -half + (2 * half * i) / n, cy, 0, 'x', C.steelDark, 36);

  for (const x of [-half * 0.78, half * 0.78]) {
    body.box(0.2 * s, cy - R * 0.55, R * 1.35, x, (cy - R * 0.55) / 2, 0, C.frame);
    body.box(0.34 * s, 0.07, R * 1.7, x, 0.035, 0, C.dark);
  }

  // Front loading doors with round sight glasses.
  const tilt = 0.62, ny = Math.sin(tilt), nz = Math.cos(tilt), step = (2 * half + dish) / n, rd = mini ? R * 0.52 : Math.min(0.42, step * 0.4);
  const face = new THREE.Matrix4().makeRotationX(Math.PI / 2 - tilt);
  const onDoor = (kit, geo, color, x, out) => kit.add(geo, color, x, cy + ny * (R + out), nz * (R + out), face);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * step;
    onDoor(body, new THREE.CylinderGeometry(rd * 0.9, rd * 0.9, 0.42 * s, 22), C.steelMid, x, 0);
    onDoor(body, new THREE.CylinderGeometry(rd, rd, 0.07 * s, 22), C.steelDark, x, 0.19 * s);
    onDoor(body, new THREE.SphereGeometry(rd * 0.96, 22, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), C.white, x, 0.22 * s);
    onDoor(body, new THREE.CylinderGeometry(rd * 0.62, rd * 0.7, 0.1 * s, 22), C.dark, x, 0.2 * s + rd * 0.36);
    onDoor(shade, new THREE.CylinderGeometry(rd * 0.53, rd * 0.53, 0.03 * s, 22), '#fff', x, 0.25 * s + rd * 0.36);
    if (!mini) for (const k of [0, 1, 2, 3]) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const px = Math.sin(a) * rd * 1.12, pz = Math.cos(a) * rd * 1.12;
      onDoor(body, new THREE.BoxGeometry(0.06, 0.2, 0.2).rotateY(a).translate(px, 0, pz), C.steelDark, x, 0.2);
      for (let j = 0; j < 3; j++) onDoor(body, new THREE.BoxGeometry(0.035, 0.035, 0.13).translate(0, 0, 0.065).rotateY((j * Math.PI * 2) / 3 + a).translate(px * 1.12, 0, pz * 1.12), C.frame, x, 0.32);
    }
  }

  const [, ry, rz] = reelAt(d);
  if (mini) {
    // Reel housing: an open box with the winch reel showing, and the status strip on its front lip.
    const hw = 2 * half + dish * 0.6, hb = cy + R * 0.7, hh = ry - 0.08 * s - hb, hd = 0.98 * s;
    body.soft(hw, hh, hd, 0, hb + hh / 2, rz, C.white, 0.05 * s);
    body.soft(hw, 0.55 * s, 0.09 * s, 0, ry - 0.05 * s, rz - hd / 2, C.steel, 0.03 * s);
    for (const x of [-hw / 2, hw / 2]) body.soft(0.09 * s, 0.52 * s, hd * 0.8, x, ry - 0.04 * s, rz, C.steel, 0.03 * s);
    shade.box(hw * 0.94, 0.085 * s, 0.03, 0, hb + hh - 0.1 * s, rz + hd / 2 + 0.012, '#fff');
    body.soft(0.13 * s, 0.95 * s, 0.34 * s, hw / 2 + 0.12 * s, ry - 0.32 * s, rz, C.frame, 0.05 * s);
    body.cyl(0.13 * s, 0.34 * s, hw / 2 + 0.36 * s, ry - 0.62 * s, rz, 'x', C.dark, 12);
  } else {
    // Flat plate above the doors, and a small gantry carrying the reel and a long tilted trough over the aisle side.
    const yp = plateTop(d), w = L * 0.88, base = cy + R * 0.86, lean = new THREE.Matrix4().makeRotationX(0.32);
    body.box(w, yp - base, 0.07, 0, (yp + base) / 2, 0.02, C.steel).box(w, 0.07, 0.14, 0, yp, 0.02, C.steelMid);
    for (const x of [-w * 0.3, w * 0.3]) body.cyl(0.085, 0.05, x, yp - 0.2, 0.07, 'z', C.white, 16).cyl(0.06, 0.02, x, yp - 0.2, 0.1, 'z', C.dark, 14);
    for (const x of [-w / 2, w / 2]) {
      body.box(0.1, 0.12, R + 0.95, x, yp + 0.1, R / 2 - 0.2, C.steelMid).box(0.1, 0.36, 0.1, x, yp + 0.28, rz, C.steelMid);
      body.box(0.09, yp - 0.1, 0.09, x, (yp - 0.1) / 2, -R - 0.12, C.frame).box(0.1, 0.12, R * 0.6, x, yp + 0.1, -R * 0.85, C.steelMid);
    }
    const trough = (kit, h, y, z, dp, wd, c) => kit.add(new THREE.BoxGeometry(wd, h, dp).translate(0, y, z), c, 0, yp + 0.2, R + 0.12, lean);
    trough(body, 0.05, -0.1, 0, 0.42, w * 0.96, C.steelMid);
    trough(body, 0.3, 0.04, 0.2, 0.04, w * 0.96, C.white);
    trough(body, 0.24, 0.01, -0.2, 0.04, w * 0.96, C.steel);
    trough(shade, 0.12, 0.07, 0.232, 0.02, w * 0.9, '#fff');
    // Reel motor at one end, slanted drive guard at the other.
    body.box(0.34, 0.05, 0.4, -w / 2 - 0.2, yp + 0.18, rz, C.steelDark).cyl(0.13, 0.36, -w / 2 - 0.2, yp + 0.38, rz, 'y', C.frame, 14).cyl(0.16, 0.05, -w / 2 - 0.2, yp + 0.55, rz, 'y', C.steelDark, 14);
    body.add(new THREE.BoxGeometry(0.12, 1.5, 0.3), C.steelMid, L / 2 + 0.08, cy + R * 0.62, 0.1, new THREE.Matrix4().makeRotationX(0.55));
    body.cyl(0.15, 0.32, L / 2 - 0.02, yp - 0.12, -0.32, 'x', C.frame, 14);
    // Thick bend linking the drum end to the loop below.
    body.pipe([[half, cy + R * 0.2, -R * 0.55], [L / 2 + 0.2, cy + R * 0.2, -R * 0.55], [L / 2 + 0.2, 0.45, -R * 0.55], [L * 0.3, 0.45, -R * 0.4]], 0.13, C.steelMid, 12);
  }
  for (let i = 0; i < n; i++) {
    const rope = new THREE.TorusGeometry(0.31 * s, 0.075 * s, 6, 14, Math.PI * 1.1).rotateZ(-0.05 * Math.PI).rotateY(Math.PI / 2).scale(mini ? 2.1 : 2.6, 1, 1);
    shade.add(rope, '#fff', (i - (n - 1) / 2) * step, ry, rz);
  }

  // Heat exchanger under the drum, pump at the right hand end, piped into one loop.
  const [px, py, pz] = pumpAt(d), hr = 0.18 * s, hy = mini ? 0.27 : 0.3;
  body.cyl(hr, L * 0.72, -L * 0.04, hy, R * 0.5, 'x', C.steelMid, 16);
  for (const x of [-0.4, 0.32]) body.cyl(hr * 1.35, 0.06 * s, L * x, hy, R * 0.5, 'x', C.steelDark, 16);
  body.cyl(0.29 * s, 0.2 * s, px, py, pz, 'z', C.steelMid, 20);
  body.cyl(0.24 * s, 0.02, px, py, pz + 0.105 * s, 'z', C.black, 20);
  body.cyl(0.18 * s, 0.6 * s, px, py, pz - 0.42 * s, 'z', C.frame, 14);
  body.box(0.55 * s, 0.1 * s, 1 * s, px, 0.05 * s, pz - 0.3 * s, C.dark);
  body.pipe([[px, py + 0.25 * s, pz], [px, cy - R * 0.15, pz], [L / 2 - dish, cy - R * 0.15, pz * 0.8]], 0.085 * s, C.steelMid);
  body.pipe([[px, py, pz - 0.7 * s], [L * 0.3, hy, R * 0.5]], 0.085 * s, C.steelMid);

  // Control cabinet, with the lamp on top.
  const [cx, ch, cz] = cabinetAt(d), cw = mini ? 0.52 * s : 0.5, cd = mini ? 0.44 * s : 0.62;
  body.soft(cw, ch, cd, cx, ch / 2 + 0.04, cz, mini ? C.white : C.steel, 0.03);
  body.box(cw * 0.62, ch * 0.16, 0.02, cx, ch * 0.8, cz + cd / 2 + 0.005, C.black);
  body.box(cw * 0.62, ch * 0.15, 0.02, cx, ch * 0.58, cz + cd / 2 + 0.005, mini ? C.frame : C.white);

  if (!mini) {
    // Transfer tubes up the back, one per fabric rope.
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * step;
      body.pipe([[x, cy + R * 0.86, -R * 0.4], [x, cy + R * 0.7, -R - 0.18], [x, cy - R * 0.55, -R - 0.18], [x, cy - R * 0.75, -R * 0.55]], 0.13, C.steelMid, 10);
    }
    if (kg > 300) body.pipe([[-half * 0.4, cy + R - 0.1, -0.5], [-half * 0.4, 3.75, -0.7], [-half * 0.4, 3.75, -RACK_BACK + 0.2]], 0.055, C.steelMid, 8);
    if (kg > 300) body.pipe([[half * 0.4, cy + R - 0.1, -0.5], [half * 0.4, 3.75, -0.7], [half * 0.4, 3.75, -RACK_BACK + 0.2]], 0.055, C.steelMid, 8);
  }

  if (!mini) {
    // A separate low steel table with one side step in front of every machine.
    const w = Math.min(L * 0.8, 4.2), z = R + 0.78, y = 0.78, x0 = L * 0.06;
    body.box(w, 0.07, 0.72, x0, y, z, C.white).box(w - 0.1, 0.09, 0.62, x0, y - 0.07, z, C.steelMid);
    for (const dx of [-w / 2 + 0.06, w / 2 - 0.06]) for (const dz of [-0.3, 0.3]) body.box(0.08, y - 0.05, 0.08, x0 + dx, (y - 0.05) / 2, z + dz, C.steelMid);
    body.box(0.36, 0.05, 0.6, x0 + w / 2 + 0.2, 0.38, z, C.white).box(0.05, 0.38, 0.55, x0 + w / 2 + 0.34, 0.19, z, C.steelMid);
  }
  return { body: body.build(), shade: shade.build() };
}

function buildPot() {
  const body = new Kit(), shade = new Kit(false);
  for (const a of [0.8, 2.4, 3.9, 5.5]) body.cyl(0.035, 0.5, Math.cos(a) * 0.3, 0.25, Math.sin(a) * 0.3, 'y', C.frame, 6);
  body.cyl(0.4, 0.66, 0, 0.78, 0, 'y', C.steel, 28).cyl(0.22, 0.14, 0, 0.4, 0, 'y', C.steelMid, 24, 0.4);
  body.cyl(0.44, 0.06, 0, 1.12, 0, 'y', C.steelDark, 28).dome(0.4, 0.17, 0, 1.15, 0, C.white, 28);
  body.cyl(0.2, 0.08, 0, 1.31, 0.03, 'y', C.dark, 20);
  shade.cyl(0.165, 0.03, 0, 1.36, 0.03, 'y', '#fff', 20);
  body.cyl(0.2, 0.08, 0, 0.82, 0.39, 'z', C.dark, 20);
  shade.cyl(0.155, 0.03, 0, 0.82, 0.44, 'z', '#fff', 20).box(0.24, 0.05, 0.02, -0.56, 1.1, 0.35, '#fff');
  body.soft(0.3, 1.1, 0.3, -0.56, 0.6, 0.19, C.white, 0.03).box(0.2, 0.16, 0.02, -0.56, 0.93, 0.345, C.black);
  const d = SIZES[20], [px, py, pz] = pumpAt(d);
  body.cyl(0.17, 0.12, px, py, pz, 'z', C.steelMid, 18).cyl(0.145, 0.02, px, py, pz + 0.062, 'z', C.black, 18).cyl(0.1, 0.34, px, py, pz - 0.22, 'z', C.frame, 12);
  body.pipe([[px, py + 0.12, pz], [px, 0.75, pz], [0.3, 0.75, 0.1]], 0.045, C.steelMid, 8);
  return { body: body.build(), shade: shade.build() };
}

function buildRotor() {
  const k = new Kit(false);
  for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(0.05, 0.2, 0.025).translate(0, 0.12, 0).rotateZ((i * Math.PI) / 3), C.white);
  return k.cyl(0.06, 0.05, 0, 0, 0.01, 'z', C.steelMid, 12).build();
}

function buildReel() {
  const k = new Kit(false);
  for (let i = 0; i < 8; i++) k.add(new THREE.BoxGeometry(1, 0.035, 0.09).translate(0, 0.25, 0).rotateX((i * Math.PI) / 4), C.steelMid);
  return k.cyl(0.09, 1.02, 0, 0, 0, 'x', C.frame, 10).build();
}

function buildTrolley(rolled) {
  const frame = new Kit(), cloth = new Kit(false);
  frame.box(1.25, 0.07, 0.78, 0, 0.27, 0, C.steelMid);
  for (const x of [-0.5, 0.5]) for (const z of [-0.3, 0.3]) frame.cyl(0.1, 0.06, x, 0.1, z, 'z', C.black, 10);
  if (rolled) for (const x of [-0.61, 0.61]) frame.pipe([[x, 0.3, -0.36], [x, 1, -0.36], [x, 1, 0.36], [x, 0.3, 0.36]], 0.026, C.frame, 6);
  if (rolled) {
    for (const [y, z] of [[0.48, -0.19], [0.48, 0.19], [0.8, 0]]) {
      cloth.cyl(0.18, 1.08, 0, y, z, 'x', '#fff', 16);
      frame.cyl(0.05, 1.16, 0, y, z, 'x', C.steelDark, 8);
    }
  } else {
    // White tub with plaited cloth heaped above the rim.
    for (const z of [-0.37, 0.37]) frame.box(1.2, 0.55, 0.05, 0, 0.58, z, C.white);
    for (const x of [-0.58, 0.58]) frame.box(0.05, 0.55, 0.78, x, 0.58, 0, C.white);
    for (let i = 0; i < 3; i++) cloth.soft(1.04 - i * 0.1, 0.13, 0.66 - i * 0.07, i % 2 ? 0.04 : -0.03, 0.74 + i * 0.11, 0, i % 2 ? '#fff' : '#dadada', 0.06);
  }
  return { frame: frame.build(), cloth: cloth.build() };
}

function buildFloor() {
  const k = new Kit(false);
  k.box(75, 0.3, 39.2, 0.2, -0.151, -1, C.slab);
  const strip = (x0, x1, z0, z1) => k.box(x1 - x0, 0.012, z1 - z0, (x0 + x1) / 2, 0.004, (z0 + z1) / 2, C.aisle);
  const fronts = [2.75, 2.65, 2.55, 2.4, 1.25, 1.25];
  ROWS.forEach((r, i) => {
    const next = ROWS[i + 1], z1 = next ? next.z - (i < 2 ? 2.3 : i === 2 ? 2 : 1.1) : r.z + 3;
    strip(-25.6, 25.6, r.z + fronts[i], z1);
    // Slot drains run the length of every wet row.
    for (const sx of [-1, 1]) k.box(WING, 0.02, 0.2, sx * (GAP + WING) / 2, 0.012, r.z + fronts[i] - 0.22, C.black);
  });
  strip(-GAP / 2 + 0.15, GAP / 2 - 0.15, -20.4, 18.4);
  strip(-27.3, -25.6, -20.4, 18.4);
  strip(25.6, 27.3, -20.4, 18.4);
  return k.build();
}

function buildPlant() {
  const k = new Kit();

  // Pipe racks behind each row, and the cross rack over the middle aisle.
  ROWS.forEach((r, i) => {
    // The 300 kg row is fed from the cross aisle, so the floor round the 500 kg machines stays in view.
    if (i === 3) return;
    const big = i < 3, z = r.z - (big ? RACK_BACK : 1.05), y = RACK_HEIGHTS[i], w = big ? 0.95 : 0.5, x1 = WING + GAP / 2, xr = i < 2 ? 17 : x1;
    for (let x = -x1; x <= xr + 0.01; x += (xr + x1) / (big ? 10 : 8)) {
      if (Math.abs(x) < 0.9) continue;
      for (const dz of [-w / 2, w / 2]) k.box(0.11, y + 0.35, 0.11, x, (y + 0.35) / 2, z + dz, C.frame);
      for (const dy of [0, 0.35]) k.box(0.09, 0.09, w, x, y + dy, z, C.frame);
    }
    for (const dz of [-w / 2, w / 2]) k.box(xr + x1, 0.09, 0.09, (xr - x1) / 2, y + 0.35, z + dz, C.frame);
    const pipes = big ? [[0.13, -0.3, C.steel], [0.09, -0.04, C.steelMid], [0.09, 0.17, C.steel], [0.06, 0.35, C.steelMid]] : [[0.08, -0.12, C.steel], [0.06, 0.1, C.steelMid]];
    for (const [pr, dz, c] of pipes) k.cyl(pr, xr + x1, (xr - x1) / 2, y + pr + 0.05, z + dz, 'x', c, 10);
  });
  const zs = ROWS.map((r, i) => r.z - (i < 4 ? RACK_BACK : 1.05));
  for (const z of [...zs, zs[0] + 3.4, zs[1] + 3.4, zs[2] + 3]) {
    for (const x of [-1.15, 1.15]) k.box(0.13, 4.75, 0.13, x, 2.37, z, C.frame);
    k.box(2.4, 0.11, 0.11, 0, 4.05, z, C.frame).box(2.4, 0.09, 0.09, 0, 4.75, z, C.frame);
  }
  const zl = zs[5] - zs[0];
  for (const x of [-1.15, 1.15]) for (const y of [4.05, 4.75]) k.box(0.09, 0.09, zl, x, y, zs[0] + zl / 2, C.frame);
  for (const [x, r, c] of [[-0.82, 0.12, C.steel], [-0.12, 0.09, C.steelMid], [0.12, 0.09, C.steel], [0.85, 0.12, C.steel]]) k.cyl(r, zl, x, 4.2, zs[0] + zl / 2, 'z', c, 10);

  // Greige fabric racks: off-white rolls on three levels.
  for (let a = 0; a < 3; a++) {
    const x = -29.4 - a * 2.75;
    for (let b = 0; b <= 6; b++) for (const dx of [-0.95, 0.95]) k.box(0.1, 3.7, 0.1, x + dx, 1.85, -17.6 + b * 3.05, C.frame);
    for (let l = 0; l < 3; l++) {
      const y = 0.25 + l * 1.2;
      for (const dx of [-0.95, 0.95]) k.box(0.07, 0.13, 18.3, x + dx, y, -8.45, l ? C.yellow : C.frame);
      k.box(1.8, 0.04, 18.2, x, y + 0.07, -8.45, C.steelDark);
      for (let b = 0; b < 6; b++) for (let i = 0; i < 6; i++) {
        if ((a * 31 + l * 17 + b * 7 + i * 3) % 13 === 0) continue;
        const z = -17.2 + b * 3.05 + i * 0.46, tone = ['#cfccc3', '#c2bfb5', '#d8d5cc'][(i + b + l) % 3];
        k.cyl(0.215, 1.9, x, y + 0.31, z, 'x', tone, 12);
        if (i < 5 && (i + b + a) % 3) k.cyl(0.205, 1.86, x, y + 0.66, z + 0.23, 'x', tone, 12);
      }
    }
  }

  // Dye dispensing: weighing and dissolving tanks behind cut-away walls.
  const room = (x0, x1, z0, z1, h, open) => {
    const t = 0.16, w = x1 - x0, dp = z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    k.box(w, 0.05, dp, mx, 0.02, mz, '#4a4c50');
    k.box(w, h, t, mx, h / 2, z0, C.steel).box(t, h, dp, x1, h / 2, mz, C.steel);
    k.box(t, h * 0.42, dp, x0, h * 0.21, mz, C.white);
    k.box(w * (1 - open), h * 0.42, t, x0 + (w * (1 - open)) / 2, h * 0.21, z1, C.white);
  };
  room(-36, -28, 4.2, 14.8, 1.9, 0.28);
  const dyes = ['#1f2a4d', '#7c1f2f', '#20483d', '#c08a2e', '#3d2a52', '#a34a26', '#274a6b', '#5b5f36'];
  for (let i = 0; i < 8; i++) {
    const x = -34.6 + (i % 2) * 1.75, z = 5.7 + (i >> 1) * 2.05;
    k.cyl(0.66, 1.25, x, 1.15, z, 'y', C.steel, 26).cyl(0.2, 0.42, x, 0.4, z, 'y', C.steelMid, 22, 0.66).cyl(0.7, 0.07, x, 1.79, z, 'y', C.steelDark, 26).cyl(0.58, 0.03, x, 1.82, z, 'y', dyes[i], 26);
    for (const a of [0.8, 2.4, 3.9, 5.5]) k.cyl(0.045, 0.7, x + Math.cos(a) * 0.55, 0.35, z + Math.sin(a) * 0.55, 'y', C.frame, 6);
    k.box(0.07, 0.07, 1.3, x, 2.0, z, C.frame).cyl(0.13, 0.34, x, 2.2, z, 'y', C.frame, 12);
  }
  for (const z of [5, 13]) k.box(0.1, 2.9, 0.1, -31.4, 1.45, z, C.frame);
  k.box(0.12, 0.12, 8.1, -31.4, 2.9, 9, C.frame).pipe([[-31.4, 2.95, 9], [-30, 2.95, 9], [-30, 3.1, 4.2]], 0.07, C.steel, 8);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) k.cyl(0.29, 0.85, -29.6 + j * 0.72, 0.47, 5.2 + i * 0.75, 'y', j ? C.steelMid : '#5a6472', 18).cyl(0.3, 0.05, -29.6 + j * 0.72, 0.9, 5.2 + i * 0.75, 'y', C.steelDark, 18);
  k.box(1.5, 0.08, 3.1, -29.3, 0.95, 11.6, C.white).box(1.3, 0.9, 2.9, -29.3, 0.46, 11.6, C.steelMid).soft(0.5, 0.4, 0.5, -29.3, 1.2, 10.8, C.white).box(0.06, 0.36, 0.5, -29.2, 1.25, 12.2, C.black);

  // Colour lab beside the smallest machines.
  room(18.8, 25.2, 9.2, 14.9, 1.7, 0.3);
  k.box(5.6, 0.07, 0.8, 21.9, 0.92, 9.3, C.white).box(5.5, 0.85, 0.7, 21.9, 0.45, 9.3, C.steelMid);
  k.box(0.8, 0.07, 3.6, 24.6, 0.92, 12.1, C.white).box(0.7, 0.85, 3.5, 24.6, 0.45, 12.1, C.steelMid);
  k.box(2.4, 0.07, 1.1, 21.4, 0.92, 12, C.white).box(2.2, 0.85, 0.95, 21.4, 0.45, 12, C.steelMid);
  k.soft(0.6, 0.55, 0.5, 20.3, 1.24, 9.3, C.white).box(0.3, 0.3, 0.03, 20.3, 1.24, 9.56, C.black).box(0.75, 0.45, 0.05, 21.5, 1.3, 9.3, C.black).soft(0.9, 0.7, 0.6, 23.4, 1.3, 9.3, C.steel);
  for (let i = 0; i < 24; i++) k.cyl(0.055, 0.17, 20.5 + (i % 12) * 0.165, 1.04, 11.8 + (i > 11 ? 0.3 : 0), 'y', dyes[(i * 5) % 8], 8);
  k.box(6.4, 0.42, 0.02, 22, 1.18, 8.7, '#7f9cc4');

  // Two stenter frames: feed rollers, eight heating chambers with fans on top, then the plaiter.
  for (const x of [30.3, 35]) {
    for (let i = 0; i < 7; i++) {
      const z = -13.2 + i * 2.85;
      k.soft(3.1, 1.75, 2.72, x, 1.35, z, i % 2 ? '#d9d9d6' : C.steel, 0.05).box(2.9, 0.45, 2.6, x, 0.25, z, C.dark);
      for (const dx of [-0.75, 0.75]) k.cyl(0.52, 0.2, x + dx, 2.32, z, 'y', C.steelMid, 22).cyl(0.44, 0.04, x + dx, 2.43, z, 'y', C.glass, 22);
      k.box(0.03, 1.15, 1.9, x - 1.565, 1.35, z, C.steelMid).box(0.05, 0.3, 0.05, x - 1.6, 1.35, z + 0.75, C.dark);
      k.box(0.04, 0.12, 2.3, x - 1.57, 2.06, z, C.blue);
    }
    k.cyl(0.34, 18.6, x, 3.02, -4.7, 'z', C.steel, 16);
    for (const z of [-13.2, -7.5, -1.8, 3.9]) k.cyl(0.18, 0.6, x, 2.6, z, 'y', C.steelMid, 12);
    k.cyl(0.34, 3.4, x, 4.4, -13.9, 'y', C.steel, 18).cyl(0.46, 0.1, x, 6.1, -13.9, 'y', C.steelDark, 18);
    // Feed end, nearest the camera: cloth comes off a stack, over the rollers and into the frame.
    for (const dx of [-1.45, 1.45]) k.box(0.13, 2.7, 0.13, x + dx, 1.35, 9.6, C.frame).box(0.13, 0.13, 4.6, x + dx, 1.25, 7.6, C.frame).box(0.13, 1.25, 0.13, x + dx, 0.62, 7.2, C.frame);
    for (const [y, z] of [[2.65, 9.6], [1.4, 9.1], [1.5, 7.2]]) k.cyl(0.13, 2.9, x, y, z, 'x', C.steelDark, 14);
    const sheet = (y0, z0, y1, z1) => { const l = Math.hypot(y1 - y0, z1 - z0); k.add(new THREE.BoxGeometry(2.3, 0.03, l), '#e9e6dd', x, (y0 + y1) / 2, (z0 + z1) / 2, new THREE.Matrix4().makeRotationX(-Math.atan2(y1 - y0, z1 - z0))); };
    sheet(1.45, 5.4, 1.6, 7.2); sheet(1.6, 7.2, 1.5, 9); sheet(1.4, 9.2, 2.78, 9.6); sheet(2.78, 9.65, 0.8, 11.4);
    for (let i = 0; i < 6; i++) k.soft(2.4, 0.13, 1.25, x, 0.33 + i * 0.12, 11.6 + (i % 2) * 0.05, i % 2 ? '#e9e6dd' : '#d8d5cb', 0.05);
    k.box(2.6, 0.12, 1.5, x, 0.2, 11.6, C.frame);
    k.rail([[x - 1.95, 4.8], [x - 1.95, 9.8]], 0, 1.05);
    k.soft(0.6, 1.6, 0.5, x - 1.2, 0.85, 10.6, C.white, 0.03).box(0.4, 0.3, 0.02, x - 1.2, 1.25, 10.86, C.black);
  }

  // Boiler, heat recovery tank and effluent tank.
  const { x: bx, z: bz } = BOILER;
  k.box(6.6, 0.16, 3.5, bx, 0.08, bz, C.steelDark).cyl(1.35, 4.8, bx, 1.95, bz, 'x', C.steel, 36);
  for (const dx of [-2.4, -0.8, 0.8, 2.4]) k.cyl(1.38, 0.08, bx + dx, 1.95, bz, 'x', C.steelDark, 36);
  k.cyl(1.2, 0.2, bx - 2.5, 1.95, bz, 'x', C.steelMid, 32).cyl(0.5, 0.7, bx - 2.85, 1.7, bz, 'x', C.dark, 20);
  for (const dx of [-1.6, 1.6]) k.box(0.35, 0.9, 2.1, bx + dx, 0.5, bz, C.frame);
  k.cyl(0.46, 7.6, bx + 1.9, 6.2, bz - 0.2, 'y', C.steel, 24).cyl(0.52, 0.12, bx + 1.9, 10, bz - 0.2, 'y', C.steelDark, 24);
  for (const y of [5, 7.5]) k.cyl(0.475, 0.05, bx + 1.9, y, bz - 0.2, 'y', C.steelDark, 24);
  k.rail([[bx - 2.2, bz - 0.7], [bx + 1.1, bz - 0.7], [bx + 1.1, bz + 0.7], [bx - 2.2, bz + 0.7], [bx - 2.2, bz - 0.7]], 3.2, 0.7);

  const vessel = (x, z, r, h, legs) => {
    k.cyl(r, h, x, legs + h / 2, z, 'y', C.steel, 36).dome(r, r * 0.35, x, legs + h, z, C.steel, 36);
    for (let i = 1; i < 4; i++) k.cyl(r * 1.008, 0.05, x, legs + (h * i) / 4, z, 'y', C.steelDark, 36);
    k.cyl(r * 1.02, 0.25, x, 0.12, z, 'y', C.dark, 36);
    const ring = Array.from({ length: 13 }, (_, i) => [x + Math.cos((i * Math.PI) / 6) * r * 0.9, z + Math.sin((i * Math.PI) / 6) * r * 0.9]);
    k.rail(ring, legs + h, 0.8);
    for (const dx of [-0.2, 0.2]) k.box(0.05, h, 0.05, x - r * 0.72 + dx, h / 2 + 0.2, z + r * 0.8, C.yellow);
    for (let y = 0.5; y < h; y += 0.4) k.box(0.4, 0.04, 0.04, x - r * 0.72, y, z + r * 0.8, C.yellow);
  };
  vessel(HEAT.x, HEAT.z, 1.35, 4.9, 0.25);

  const { x: ex, z: ez } = EFFLUENT;
  k.add(new THREE.CylinderGeometry(2.3, 2.3, 1.6, 48, 1, true), C.steel, ex, 0.8, ez);
  k.add(new THREE.CylinderGeometry(2.16, 2.16, 1.6, 48, 1, true).scale(-1, 1, 1), C.steelMid, ex, 0.8, ez);
  k.add(new THREE.RingGeometry(2.16, 2.3, 48).rotateX(-Math.PI / 2), C.white, ex, 1.6, ez).cyl(2.16, 0.05, ex, 1.25, ez, 'y', '#4b5a6d', 48);
  k.box(4.7, 0.07, 0.55, ex, 1.68, ez, C.steelDark).rail([[ex - 2.3, ez + 0.27], [ex + 2.3, ez + 0.27]], 1.7, 0.7).cyl(0.22, 0.6, ex, 2, ez, 'y', C.frame, 14);

  // A hint of the building: white concrete portal frames with low gables along the back.
  for (let i = 0; i < 4; i++) {
    const x0 = -36.9 + i * 12.4, x1 = x0 + 12.4, mx = (x0 + x1) / 2;
    k.box(0.42, 4.6, 0.42, x0, 2.3, -20.1, C.steelDark);
    for (const [a, sgn] of [[x0, 1], [x1, -1]]) k.add(new THREE.BoxGeometry(6.4, 0.4, 0.36), C.steelDark, (a + mx) / 2, 5.25, -20.1, new THREE.Matrix4().makeRotationZ(sgn * 0.215));
  }
  k.box(0.42, 4.6, 0.42, 12.7, 2.3, -20.1, C.steelDark);

  // Blue chemical drums where the rows meet the aisles.
  for (const [x, z] of [[-26.4, -12.6], [-26.5, -5.2], [-26.3, 1.4], [-26.5, 8.6], [26.4, 1.6], [26.5, 8.2], [17.6, -17.6], [-27, 15.6]]) {
    for (const [dx, dz] of [[0, 0], [0.62, 0.12], [0.24, 0.6]]) k.cyl(0.28, 0.86, x + dx, 0.44, z + dz, 'y', '#4b6791', 18).cyl(0.29, 0.04, x + dx, 0.88, z + dz, 'y', '#35496a', 18);
  }

  // Low cut-away wall round the back and left.
  k.box(75, 0.75, 0.2, 0.2, 0.37, -20.5, '#4a4c50').box(0.2, 0.75, 39, -37.2, 0.37, -1, '#4a4c50');
  return k.build();
}

function placeMachines(machines) {
  const byNo = new Map(machines.map((m) => [m.no, m])), placed = new Map();
  for (const row of ROWS) for (const side of [-1, 1]) {
    const list = (side < 0 ? row.left : row.right).map((no) => byNo.get(no)).filter(Boolean);
    const sum = list.reduce((t, m) => t + SIZES[m.kg].pitch, 0), stretch = Math.min(1.22, WING / sum);
    let x = side < 0 ? -GAP / 2 - sum * stretch : GAP / 2;
    for (const m of list) {
      const d = SIZES[m.kg], p = d.pitch * stretch;
      placed.set(m.id, { ...m, d, x: x + p / 2 + 0.06, z: row.z, rackZ: row.z - (m.kg >= 300 ? RACK_BACK : 1.05), top: m.kg === 20 ? 1.4 : topOf(d) });
      x += p;
    }
  }
  console.assert(placed.size === machines.length, 'dyehouse: a machine has no place on the floor plan');
  return placed;
}

const PILL = 'position:absolute;left:0;top:0;background:#0b0b0c;border:1px solid #3a3a3d;border-radius:.4rem;padding:.3rem .6rem;font-size:.78rem;line-height:1.35;color:#f4f4f2;white-space:nowrap;will-change:transform';

/** HTML callouts with leader lines, placed so none overlap, leave the frame or enter the title area. */
function createLabels(layer) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:hidden';
  layer.append(svg);
  let items = [];

  const overlaps = (a, b, pad) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  const nearest = (r, p) => ({ x: Math.min(Math.max(p.x, r.x), r.x + r.w), y: Math.min(Math.max(p.y, r.y), r.y + r.h) });
  const side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const crosses = (a, b, c, d) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

  const cuts = (a, b, r) => overlaps({ ...a, w: 0, h: 0 }, r, 0) || crosses(a, b, r, { x: r.x + r.w, y: r.y + r.h }) || crosses(a, b, { x: r.x + r.w, y: r.y }, { x: r.x, y: r.y + r.h });

  // Straight up first, then fanning out to the sides, then below; each at growing distance.
  const SPOTS = [];
  for (const dist of [34, 58, 88, 125, 170, 225]) for (const deg of [0, -28, 28, -55, 55, -85, 85, -130, 130, 180]) {
    const a = (deg * Math.PI) / 180;
    SPOTS.push({ dx: Math.sin(a) * dist, dy: -Math.cos(a) * dist, cost: dist + Math.abs(deg) * 0.55 });
  }

  return {
    set(list, anchorOf) {
      const before = new Map(items.map((it) => [it.target, it]));
      items.forEach((it) => { it.el.remove(); it.line.remove(); it.dot.remove(); });
      items = list.map((c) => {
        const anchor = anchorOf(c.target);
        if (!anchor) return null;
        const alert = c.tone === 'alert', el = document.createElement('div'), title = document.createElement('b'), line = document.createElementNS(NS, 'line'), dot = document.createElementNS(NS, 'circle');
        el.style.cssText = PILL + (alert ? `;border-color:${C.orange}` : '');
        title.textContent = c.title;
        title.style.cssText = `font-weight:600${alert ? `;display:block;color:${C.orange}` : ''}`;
        el.append(title);
        if (c.text) el.append(alert ? c.text : ` ${c.text}`);
        line.setAttribute('stroke', alert ? C.orange : '#8b8b90');
        line.setAttribute('stroke-width', '1.1');
        dot.setAttribute('r', '3.2');
        dot.setAttribute('fill', alert ? C.orange : '#f4f4f2');
        svg.append(line, dot);
        layer.append(el);
        // Live text can change every second; a callout for the same target keeps its place.
        const old = before.get(c.target);
        return { el, line, dot, anchor, alert, target: c.target, spot: old?.spot ?? -1, at: old?.at };
      }).filter(Boolean).sort((a, b) => b.alert - a.alert);
    },

    /** Returns true while labels are still easing to their places. */
    layout(project, W, H, snap, keepClear, avoid) {
      const M = 8, title = { x: 0, y: 0, w: W * 0.25, h: H * 0.12 }, placed = [], lines = [];
      let moving = false;
      for (const it of items) { it.p = project(it.anchor); it.w ??= it.el.offsetWidth; it.h ??= it.el.offsetHeight; }
      for (const it of items) {
        let best = null;
        if (it.p.x > 0 && it.p.x < W && it.p.y > 0 && it.p.y < H && it.p.front) {
          SPOTS.forEach((s, i) => {
            const r = { w: it.w, h: it.h, x: it.p.x + s.dx - it.w / 2 + Math.sign(Math.round(s.dx)) * it.w * 0.32, y: it.p.y + s.dy - it.h / 2 };
            r.x = Math.min(Math.max(r.x, M), W - it.w - M);
            if (r.y < M || r.y + r.h > H - M || r.x < M || overlaps(r, title, 4) || placed.some((q) => overlaps(r, q, 7))) return;
            const end = nearest(r, it.p);
            let cost = s.cost - (i === it.spot ? 26 : 0);
            if (Math.hypot(end.x - it.p.x, end.y - it.p.y) < 12) cost += 500;
            for (const o of items) if (o !== it && overlaps(r, { x: o.p.x, y: o.p.y, w: 0, h: 0 }, 7)) cost += 90;
            for (const l of lines) cost += (crosses(it.p, end, l.a, l.b) ? 120 : 0) + (cuts(l.a, l.b, r) ? 200 : 0);
            for (const q of placed) if (cuts(it.p, end, q)) cost += 200;
            for (const q of avoid) if (overlaps(r, { ...q, w: 0, h: 0 }, 3)) cost += 13;
            if (keepClear && overlaps(r, keepClear, 2)) cost += 150;
            if (!best || cost < best.cost) best = { r, i, cost, end };
          });
        }
        const show = !!best;
        for (const e of [it.el, it.line, it.dot]) e.style.visibility = show ? '' : 'hidden';
        if (!show) { it.spot = -1; it.at = null; continue; }
        it.spot = best.i;
        placed.push(best.r);
        lines.push({ a: it.p, b: best.end });
        // Ease the offset from the dot, so labels stay locked to their object while the camera moves.
        const ox = best.r.x - it.p.x, oy = best.r.y - it.p.y;
        if (!it.at || snap) it.at = { ox, oy };
        else { it.at.ox += (ox - it.at.ox) * 0.22; it.at.oy += (oy - it.at.oy) * 0.22; }
        if (Math.abs(ox - it.at.ox) + Math.abs(oy - it.at.oy) > 0.5) moving = true; else it.at = { ox, oy };
        const x = it.p.x + it.at.ox, y = it.p.y + it.at.oy, end = nearest({ x, y, w: it.w, h: it.h }, it.p);
        it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
        for (const [k, v] of [['x1', it.p.x], ['y1', it.p.y], ['x2', end.x], ['y2', end.y]]) it.line.setAttribute(k, v.toFixed(1));
        it.dot.setAttribute('cx', it.p.x.toFixed(1));
        it.dot.setAttribute('cy', it.p.y.toFixed(1));
      }
      return moving;
    },

    isFree: (r) => !items.some((it) => it.at && it.p && overlaps(r, { x: it.p.x + it.at.ox, y: it.p.y + it.at.oy, w: it.w, h: it.h }, 4)),

    remeasure() { items.forEach((it) => { it.w = it.h = undefined; }); },
  };
}

function showFallback(container) {
  const img = document.createElement('img');
  img.src = FALLBACK;
  img.alt = 'The dyehouse, seen from above';
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
  container.append(img);
  const noop = () => {};
  return { update: noop, select: noop, setCallouts: noop, resize: noop, destroy: () => img.remove() };
}

export function createDyehouse(container, { machines, heroId, onSelect }) {
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return showFallback(container);
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;background:linear-gradient(#0b0b0c 0%,#0f0f10 22%,#232325 68%,#2a2a2c 100%)';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Live view of the dyehouse with ${machines.length} dyeing machines`);
  const layer = document.createElement('div');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  container.append(canvas, layer);

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Nothing that casts a visible shadow moves, so the map is drawn once.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#0b0b0c');
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.16;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight('#ffffff', '#2c2d31', 0.42));
  const sun = new THREE.DirectionalLight('#fffaf2', 2.35);
  sun.position.set(-33, 42, 27);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.radius = 2.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 32, bottom: -32, near: 5, far: 120 });
  scene.add(sun);

  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 });
  const floorMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const add = (geo, mat, cast = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const instanced = (geo, mat, count, cast = true) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  add(buildFloor(), floorMat, false);
  add(buildPlant(), matte);

  const placed = placeMachines(machines), all = [...placed.values()], big = all.filter((m) => m.kg >= 50);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler(), col = new THREE.Color(), WHITE = new THREE.Color('#fff');
  const at = (mesh, i, x, y, z, rx = 0, ry = 0, rz = 0, s) => mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), s ?? S.set(1, 1, 1)));

  for (const kg of new Set(all.map((m) => m.kg))) {
    const group = all.filter((m) => m.kg === kg), geo = kg === 20 ? buildPot() : buildMachine(kg);
    const body = instanced(geo.body, matte, group.length), shade = instanced(geo.shade, cloth, group.length, false);
    group.forEach((m, i) => {
      at(body, i, m.x, 0, m.z);
      at(shade, i, m.x, 0, m.z);
      body.setColorAt(i, WHITE);
      shade.setColorAt(i, col.set('#55575b'));
      Object.assign(m, { body, shade, i, hz: 0, spin: m.no, reelSpin: m.no });
    });
  }

  const rotors = instanced(buildRotor(), matte, all.length, false), reels = instanced(buildReel(), matte, big.length, false);
  const lamps = instanced(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), new THREE.MeshBasicMaterial(), all.length, false);
  all.forEach((m, i) => {
    m.pump = pumpAt(m.d);
    const [cx, ch, cz] = cabinetAt(m.d);
    m.lamp = m.kg === 20 ? [-0.56, 1.24, 0.19] : [cx, ch + 0.14, cz];
    m.all = i;
    lamps.setColorAt(i, col.set('#6f7276'));
    at(lamps, i, m.x + m.lamp[0], m.lamp[1], m.z + m.lamp[2]);
  });

  // A trolley waits in front of most machines, carrying the colour that machine is dyeing.
  const carts = [[], []];
  all.forEach((m) => { if (m.kg >= 300 ? m.no % 7 !== 3 : m.no % 5 === 1) carts[m.no % 2].push(m); });
  carts.forEach((list, t) => {
    if (!list.length) return;
    const geo = buildTrolley(!!t), frame = instanced(geo.frame, matte, list.length), load = instanced(geo.cloth, cloth, list.length);
    list.forEach((m, i) => {
      const r = Math.sin(m.no * 12.9), x = m.x + r * m.d.L * 0.32, z = m.z + frontOf(m.kg, m.d) + (m.kg >= 300 ? 0.95 : 0.62), ry = r * 0.22 + (m.no % 4 === 0 ? 1.35 : 0);
      at(frame, i, x, 0, z, 0, ry);
      at(load, i, x, 0, z, 0, ry);
      load.setColorAt(i, col.set('#8a8c8f'));
      m.cart = { load, i };
    });
  });

  // Invisible boxes, never added to the scene, stand in for the machines when picking.
  const picker = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), all.length);
  all.forEach((m, i) => at(picker, i, m.x, m.top / 2, m.z + 0.15, 0, 0, 0, S.set(m.d.L + 1.1 * m.d.s, m.top, m.d.R * 2 + 0.7)));
  picker.computeBoundingSphere();

  const ringMat = new THREE.MeshBasicMaterial({ color: C.orange, transparent: true, opacity: 0.95 });
  const hotMat = new THREE.MeshStandardMaterial({ color: C.orange, roughness: 0.5, emissive: C.orange, emissiveIntensity: 0.28 });
  const coolMat = new THREE.MeshStandardMaterial({ color: C.blue, roughness: 0.5, emissive: C.blue, emissiveIntensity: 0.22 });
  const ring = new THREE.Mesh(new THREE.BufferGeometry(), ringMat);
  const hot = add(new THREE.BufferGeometry(), hotMat), cool = add(new THREE.BufferGeometry(), coolMat);
  scene.add(ring);
  let selected = null, hovered = null, runs = [];

  function pointAt(m) {
    const { d, x, z, rackZ } = m, rx = d.L / 2 + 0.85 * d.s + 0.05, rzz = m.kg >= 300 ? 2.55 : rx;
    const outer = new THREE.Shape().absellipse(0, 0, rx, rzz, 0, Math.PI * 2);
    outer.holes.push(new THREE.Path().absellipse(0, 0, rx - 0.13, rzz - 0.13, 0, Math.PI * 2));
    ring.geometry.dispose();
    ring.geometry = new THREE.ShapeGeometry(outer, 48).rotateX(-Math.PI / 2);
    ring.position.set(x, 0.03, z + (m.kg >= 300 ? 0.45 : 0.1));

    const low = m.kg >= 300 ? 0.5 : 0.3, hx = x + d.L / 2 + 0.2 * d.s, cx = x - d.L / 2 - 0.12 * d.s, side = m.kg >= 300 ? 0.17 : 0.11;
    const drop = (px, y, end) => [[px, y, rackZ], [px, y, z - 0.35 * d.s], [px, low, z - 0.35 * d.s], [end, low, z - 0.35 * d.s]];
    const hotRun = [[BOILER.x - 1.4, 3.1, BOILER.z], [BOILER.x - 1.4, HOT_Y, BOILER.z], [BOILER.x - 1.4, HOT_Y, HOT_MAIN_Z]];
    if (rackZ !== HOT_MAIN_Z) hotRun.push([0.48, HOT_Y, HOT_MAIN_Z], [0.48, HOT_Y, rackZ]);
    const coolRun = [[HEAT.x - 1.2, COOL_Y, COOL_MAIN_Z]];
    if (rackZ !== COOL_MAIN_Z) coolRun.push([-0.48, COOL_Y, COOL_MAIN_Z], [-0.48, COOL_Y, rackZ]);
    const hotPts = [...hotRun, ...drop(hx, HOT_Y, hx - 0.5)].map((q) => new THREE.Vector3(...q));
    // Points along the hot pipe that callouts try not to cover.
    runs = hotPts.slice(1).flatMap((b, i) => {
      const n = Math.ceil(b.distanceTo(hotPts[i]) / 1.5);
      return Array.from({ length: n }, (_, j) => hotPts[i].clone().lerp(b, (j + 1) / n));
    });
    [[hot, [...hotRun, ...drop(hx, HOT_Y, hx - 0.5)]], [cool, [...coolRun, ...drop(cx, COOL_Y, cx + 0.5)]]].forEach(([mesh, pts]) => {
      mesh.geometry.dispose();
      mesh.geometry = new Kit(false).pipe(pts, side, '#fff', 14).build();
    });
    renderer.shadowMap.needsUpdate = true;
  }

  const camera = new THREE.PerspectiveCamera(VIEW.fov, VIEW.aspect, 1, 400), controls = new OrbitControls(camera, canvas);
  canvas.style.touchAction = 'pan-y'; // a finger must still be able to scroll the page past the 3D view
  Object.assign(controls, {
    enablePan: false, enableDamping: !still.matches, dampingFactor: 0.08, rotateSpeed: 0.45, zoomSpeed: 0.6,
    minPolarAngle: 0.45, maxPolarAngle: 1.3, minAzimuthAngle: VIEW.azimuth - 0.75, maxAzimuthAngle: VIEW.azimuth + 1.35,
  });

  let W = 1, H = 1, dirty = true, frame = 0, onScreen = true, dead = false, glide = null, touched = false, settled = false;
  const view = new THREE.Matrix4(), tops = all.filter((m) => m.kg >= 300).map((m) => new THREE.Vector3(m.x, m.d.R + 0.8, m.z));
  const labels = createLabels(layer), tip = document.createElement('div');
  tip.style.cssText = PILL + ';visibility:hidden;z-index:2;border-color:#8b8b90';
  layer.append(tip);

  const v = new THREE.Vector3();
  const project = (p) => { v.copy(p).project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H, front: v.z < 1 }; };
  const topPoint = (m) => new THREE.Vector3(m.x, m.top - 0.1, m.z);

  function frameView() {
    // Narrow containers step back so the hall still spans the width.
    const dist = VIEW.distance * Math.max(1, VIEW.aspect / (W / H));
    controls.minDistance = dist * 0.28;
    controls.maxDistance = dist * 1.25;
    if (touched) return;
    controls.target.copy(VIEW.target);
    camera.position.setFromSphericalCoords(dist, Math.PI / 2 - VIEW.elevation, VIEW.azimuth).add(VIEW.target);
    controls.update();
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (dead || !w || !h) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    frameView();
    labels.remeasure();
    settled = false;
    dirty = true;
  }

  const spinParts = () => {
    all.forEach((m, i) => at(rotors, i, m.x + m.pump[0], m.pump[1], m.z + m.pump[2] + 0.13 * m.d.s, 0, 0, m.spin, S.setScalar(m.d.s * 1.05)));
    big.forEach((m, i) => { const [, y, z] = reelAt(m.d); at(reels, i, m.x, y, m.z + z, m.reelSpin, 0, 0, S.set((m.d.L - m.d.R * 0.45) * 1, m.d.s, m.d.s)); });
    rotors.instanceMatrix.needsUpdate = reels.instanceMatrix.needsUpdate = true;
  };
  spinParts();

  /** Above the machine, or on whichever other side is free of callouts. */
  function placeTip() {
    const p = project(topPoint(hovered)), foot = project(new THREE.Vector3(hovered.x, 0, hovered.z + 1)), w = tip.offsetWidth, h = tip.offsetHeight, mid = (p.y + foot.y - h) / 2;
    const spots = [[p.x - w / 2, p.y - h - 8], [p.x - w / 2, foot.y + 8], [p.x + 40, mid], [p.x - w - 40, mid]]
      .map(([x, y]) => ({ x: Math.min(Math.max(x, 6), W - w - 6), y: Math.min(Math.max(y, 6), H - h - 6), w, h }));
    const spot = spots.find((s) => labels.isFree(s)) ?? spots[0];
    tip.style.transform = `translate(${spot.x}px,${spot.y}px)`;
  }

  let last = 0;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (glide) {
      glide.t = still.matches ? 1 : Math.min(1, glide.t + dt / 0.9);
      const k = glide.t * glide.t * (3 - 2 * glide.t), step = v.lerpVectors(glide.from, glide.to, k).sub(controls.target).clone();
      controls.target.add(step);
      camera.position.add(step);
      if (glide.t === 1) glide = null;
      dirty = true;
    }
    controls.update();
    if (!still.matches) {
      for (const m of all) { m.spin -= dt * m.hz * 0.16; if (m.status === 'running') m.reelSpin += dt * 0.9; }
      spinParts();
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    // Haze starts just past the point in view, however far back a narrow container pushes the camera.
    const reach = Math.max(VIEW.distance, camera.position.distanceTo(controls.target));
    scene.fog.near = reach * 0.94;
    scene.fog.far = reach * 2.45;
    renderer.render(scene, camera);
    if (hovered) placeTip();
    // The parts turn every frame; the callouts only need placing again when the view or their content changes.
    if (settled && view.equals(camera.matrixWorld)) return;
    view.copy(camera.matrixWorld);
    let clear = null;
    if (selected) {
      const { x, z, d } = selected, p = project(topPoint(selected)), foot = project(new THREE.Vector3(x, 0, z + 1)), end = project(new THREE.Vector3(x + d.L / 2, 1, z));
      const half = Math.abs(end.x - p.x);
      clear = { x: p.x - half, y: p.y + 6, w: half * 2, h: Math.max(0, foot.y - p.y - 6) };
    }
    settled = !labels.layout(project, W, H, still.matches, clear, [...runs, ...tops].map(project));
    if (!settled) dirty = true;
  }
  function schedule() {
    const run = onScreen && !document.hidden && !dead;
    if (run && !frame) { last = performance.now(); dirty = true; frame = requestAnimationFrame(tick); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  const caster = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const pick = (e) => {
    const box = canvas.getBoundingClientRect();
    caster.setFromCamera(mouse.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const hit = caster.intersectObject(picker)[0];
    return hit ? all[hit.instanceId] : null;
  };
  const hover = (m) => {
    if (m === hovered) return;
    for (const [q, tint] of [[hovered, 1], [m, 1.25]]) if (q) { q.body.setColorAt(q.i, col.setScalar(tint)); q.body.instanceColor.needsUpdate = true; }
    hovered = m;
    canvas.style.cursor = m ? 'pointer' : 'grab';
    tip.style.visibility = m ? '' : 'hidden';
    if (m) tip.textContent = `Machine ${m.no}, ${m.kg.toLocaleString('en-US')} kg`;
    dirty = true;
  };
  let down = null;
  const events = new AbortController(), on = (t, f, target = canvas) => target.addEventListener(t, f, { signal: events.signal });
  on('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  on('pointermove', (e) => { if (!e.buttons) hover(pick(e)); });
  on('pointerleave', () => hover(null));
  on('click', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const m = pick(e);
    if (m) { select(m.id); onSelect?.(m.id); }
  });
  on('visibilitychange', schedule, document);
  on('change', () => { dirty = true; }, still);
  controls.addEventListener('change', () => { dirty = true; });
  controls.addEventListener('start', () => { touched = true; glide = null; });

  function select(id) {
    const m = placed.get(id);
    if (!m || m === selected) return;
    const first = !selected;
    selected = m;
    pointAt(m);
    settled = false;
    dirty = true;
    if (first) return;
    // Slide the view only as far as it takes to bring the machine inside the middle of the frame.
    const spot = new THREE.Vector3(m.x, 1.5, m.z), cam = camera.clone(), aim = controls.target;
    for (let k = 0; k <= 1; k += 0.05) {
      const to = aim.clone().lerp(new THREE.Vector3(m.x, aim.y, m.z), k);
      cam.position.copy(camera.position).add(to).sub(aim);
      cam.updateMatrixWorld();
      const p = spot.clone().project(cam);
      if (Math.abs(p.x) < 0.72 && Math.abs(p.y) < 0.66) { if (k) { glide = { from: aim.clone(), to, t: 0 }; touched = true; } break; }
    }
  }

  function update(states) {
    for (const m of all) {
      const s = states.get(m.id);
      if (!s) continue;
      m.hz = s.hz || 0;
      m.status = s.status;
      const key = `${s.status}${s.shadeHex}${!!s.alert}`;
      if (key === m.key) continue;
      m.key = key;
      const dye = new THREE.Color(s.shadeHex || '#8a8c8f');
      if (m.cart) { m.cart.load.setColorAt(m.cart.i, dye); m.cart.load.instanceColor.needsUpdate = true; }
      col.copy(dye);
      if (s.status === 'waiting') col.set('#5a5c60');
      if (s.status === 'filling') col.lerp(WHITE, 0.16);
      if (s.status === 'washing') col.lerp(WHITE, 0.4);
      m.shade.setColorAt(m.i, col);
      m.shade.instanceColor.needsUpdate = true;
      lamps.setColorAt(m.all, col.set(s.alert ? C.orange : s.status === 'waiting' ? '#55575b' : '#e8e8e5'));
      at(lamps, m.all, m.x + m.lamp[0], m.lamp[1], m.z + m.lamp[2], 0, 0, 0, S.setScalar(s.alert ? 1.9 : 1));
      lamps.instanceColor.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    }
    dirty = true;
  }

  const sizeWatch = new ResizeObserver(resize), seenWatch = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; schedule(); });
  sizeWatch.observe(container);
  seenWatch.observe(container);
  document.fonts?.ready.then(() => { labels.remeasure(); settled = false; dirty = true; });
  canvas.style.cursor = 'grab';
  resize();
  select(heroId);
  schedule();

  return {
    update,
    select,
    setCallouts(list) {
      labels.set(list, (target) => {
        const m = placed.get(target);
        if (m) return topPoint(m);
        return Object.hasOwn(ZONES, target) ? new THREE.Vector3(...ZONES[target]) : null;
      });
      settled = false;
      dirty = true;
    },
    resize,
    destroy() {
      if (dead) return;
      dead = true;
      schedule();
      events.abort();
      sizeWatch.disconnect();
      seenWatch.disconnect();
      controls.dispose();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
      picker.geometry.dispose();
      picker.material.dispose();
      picker.dispose();
      env.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      layer.remove();
    },
  };
}
