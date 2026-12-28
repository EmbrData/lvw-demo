import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ORANGE = new THREE.Color('#f2a04a');
const BLUE = new THREE.Color('#8fb7ff');
const GREIGE = new THREE.Color('#ece8dd');
const WARM_STEEL = new THREE.Color('#ebe2c8');
const PALE_BATH = new THREE.Color('#cfe0ea');
const FALLBACK = new URL('../../img/machine-fallback.png', import.meta.url).href;
const { PI } = Math;
const TAU = PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Main dimensions, in metres. x runs along the vessel, z points to the operator side.
const VES = { r: 0.78, y: 1.82, half: 1.55, head: 0.34 };
const REEL = { x: 1.0, y: 2.98, r: 0.25 };
const TUBE_Y = 3.29;
const NOZ_X = 0.33;
const PUMP = { x: 0.25, y: 0.62, z: 0.84 };
const DISCHARGE_Z = PUMP.z + 0.36;
const EX = { x: 2.45, r: 0.27 };
const SUMP_X = -1.2;
const DOSE = { x: -2.5, z: -0.3 };
const SENSOR = { x: -1.98, y: 1.12, z: 0.62 };

const ANCHORS = {
  fabric: V(-0.35, 1.9, 0.3), nozzle: V(NOZ_X, TUBE_Y, 0.24), pump: V(0.18, PUMP.y + 0.2, PUMP.z + 0.1),
  exchanger: V(EX.x, 1.75, EX.r), bath: V(-1.52, 1.5, 0.5), reel: V(REEL.x, REEL.y, 0.42),
  sensor: V(SENSOR.x - 0.05, SENSOR.y + 0.11, SENSOR.z + 0.09), dosing: V(DOSE.x, 1.12, DOSE.z + 0.26),
};
// Rough boxes [min, max] of the model, used to frame the camera.
const BOXES = [
  [V(-1.9, 1.04, -0.6), V(1.9, 2.55, 0.6)], [V(0.5, 2.5, -0.35), V(1.48, 3.45, 0.45)],
  [V(-1.45, 2.6, -0.18), V(0.6, 3.5, 0.2)], [V(2.15, 0.5, -0.28), V(2.75, 2.7, 0.28)],
  [V(0.25, 3.62, -0.08), V(2.53, 3.82, 0.08)], [V(-1.3, 0.2, 0.6), V(2.1, 1.2, 1.15)],
  [V(-2.82, 0.1, -0.6), V(-2.2, 1.62, 0.02)], [V(2.88, 0.1, 0.05), V(3.3, 1.78, 0.52)], [V(-2.83, -0.1, -0.78), V(3.47, 0.1, 1.32)],
];
// What people look at. Labels stay off these if they can.
const FOCUS = [
  [V(-1.1, 1.15, -0.3), V(1.1, 2.0, 0.3)], [V(-0.9, 0.35, 0.65), V(1.5, 1.05, 1.25)], [V(1.74, 0.5, 0.85), V(2.1, 1.0, 1.08)],
  [V(0.5, 2.5, 0.35), V(1.48, 3.45, 0.45)], [V(0.06, 3.05, -0.2), V(0.6, 3.55, 0.25)], [V(-2.1, 0.97, 0.55), V(-1.87, 1.27, 0.72)],
];
const VIEWS = {
  whole: { yaw: -28, pitch: 12.5, fov: 24, pad: 0.95, fit: BOXES },
  pump: { yaw: -34, pitch: 8, fov: 56, pad: 0.99, fit: [[V(-1.75, 0.25, 0.8), V(2.2, 1.1, 1.1)], [V(0.05, 3.0, 0), V(1.0, 3.56, 0.2)]] },
};

function roundPath(pts, radii) {
  const path = new THREE.CurvePath();
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const r = Array.isArray(radii) ? radii[i - 1] : radii;
    const a = pts[i].clone().lerp(pts[i - 1], r / pts[i].distanceTo(pts[i - 1]));
    const b = pts[i].clone().lerp(pts[i + 1], r / pts[i].distanceTo(pts[i + 1]));
    if (from.distanceTo(a) > 1e-4) path.add(new THREE.LineCurve3(from, a));
    path.add(new THREE.CubicBezierCurve3(a, a.clone().lerp(pts[i], 0.5523), b.clone().lerp(pts[i], 0.5523), b));
    from = b;
  }
  path.add(new THREE.LineCurve3(from, pts.at(-1)));
  return path;
}

const pipe = (pts, r, bend = 0.16, radial = 20) => {
  const path = roundPath(pts, bend);
  return new THREE.TubeGeometry(path, Math.ceil(path.getLength() * 26), r, radial);
};
const cyl = (r1, r2, h, seg = 40, open = false) => new THREE.CylinderGeometry(r1, r2, h, seg, 1, open);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

/** Collects geometry per part and material, then merges it so each part is one or two draw calls. */
class Kit {
  constructor(parent, mats) { this.parent = parent; this.mats = mats; this.buckets = new Map(); }
  add(part, mat, geo, pos = [0, 0, 0], rot = [0, 0, 0]) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1)));
    const key = `${part}|${mat}`;
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key).push(g);
    return this;
  }
  // Flange with a ring of bolts, axis along x, y or z.
  flange(part, r, t, pos, axis = 'x', bolts = 10) {
    const rot = axis === 'x' ? [0, 0, PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0];
    this.add(part, 'flange', cyl(r, r, t), pos, rot);
    for (let i = 0; i < bolts; i++) {
      const a = (i / bolts) * TAU, u = Math.cos(a) * r * 0.84, v = Math.sin(a) * r * 0.84;
      const off = axis === 'x' ? [0, u, v] : axis === 'z' ? [u, v, 0] : [u, 0, v];
      this.add(part, 'dark', cyl(r * 0.055, r * 0.055, t * 1.7, 6), pos.map((p, k) => p + off[k]), rot);
    }
    return this;
  }
  build() {
    for (const [key, list] of this.buckets) {
      const [part, name] = key.split('|');
      const geo = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      const glass = name.startsWith('glass');
      for (const side of glass ? [THREE.BackSide, THREE.FrontSide] : [THREE.FrontSide]) {
        const mesh = new THREE.Mesh(geo, this.mats.get(part, name, side));
        mesh.castShadow = !glass;
        mesh.receiveShadow = !glass;
        mesh.renderOrder = glass ? (side === THREE.BackSide ? 1 : 5) : 0;
        this.parent.add(mesh);
      }
    }
  }
}

const LOOKS = {
  steel: { color: '#c6c8c8', roughness: 0.36, metalness: 0.5 },
  hot: { color: '#d9dad9', roughness: 0.42, metalness: 0.1, temp: true },
  flange: { color: '#85898e', roughness: 0.45, metalness: 0.45 },
  dark: { color: '#4a4c50', roughness: 0.7, metalness: 0.1 },
  motor: { color: '#a4a8ad', roughness: 0.5, metalness: 0.25 },
  pale: { color: '#dfe2e5', roughness: 0.45, metalness: 0.1 },
  plate: { color: '#858a92', roughness: 0.8, metalness: 0.05 },
  vane: { color: '#c3d6f7', roughness: 0.4, metalness: 0.05 },
  port: { color: '#54687a', roughness: 0.15, metalness: 0.2 },
  light: { color: '#8fb7ff', roughness: 0.4, metalness: 0, emissive: '#8fb7ff', emissiveIntensity: 0.55 },
  glass: { color: '#c9ccd0', roughness: 0.35, metalness: 0.1, opacity: 0.17 },
  glassPipe: { color: '#d4d7da', roughness: 0.3, metalness: 0.1, opacity: 0.36 },
  glassHot: { color: '#d4d7da', roughness: 0.4, metalness: 0, opacity: 0.8, temp: true },
};

function materialStore() {
  const all = new Map();
  return {
    all,
    get(part, name, side) {
      const key = `${part}|${name}|${side}`;
      if (all.has(key)) return all.get(key);
      const { temp, opacity, ...look } = LOOKS[name];
      const m = new THREE.MeshStandardMaterial({ ...look, side });
      if (opacity) {
        Object.assign(m, { transparent: true, opacity, depthWrite: false });
        // Edges of thin steel and glass read denser than the face, as in a cutaway drawing.
        m.onBeforeCompile = (s) => {
          s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2);
            diffuseColor.a = mix(diffuseColor.a, min(0.85, diffuseColor.a * 3.2), rim);`);
        };
      }
      m.userData = { part, temp, base: new THREE.Color(look.color) };
      all.set(key, m);
      return m;
    },
  };
}

const dish = (r, half, head, n = 14) => {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, Math.sin(a) * r), -half - Math.cos(a) * head)); }
  for (let i = n; i >= 0; i--) { const a = (i / n) * PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, Math.sin(a) * r), half + Math.cos(a) * head)); }
  return new THREE.LatheGeometry(pts, 72);
};

function buildStatic(kit) {
  const k = kit;
  // Base plate and plinth
  k.add('base', 'plate', box(6.3, 0.1, 2.1), [0.32, -0.05, 0.27]).add('base', 'plate', box(6.04, 0.1, 1.86), [0.32, 0.05, 0.27]);

  // Control cabinet at the end of the machine
  k.add('cabinet', 'motor', box(0.38, 1.62, 0.42), [3.08, 0.93, 0.3]).add('cabinet', 'flange', box(0.42, 0.03, 0.46), [3.08, 1.755, 0.3]).add('cabinet', 'dark', box(0.4, 0.06, 0.44), [3.08, 0.13, 0.3]);
  k.add('cabinet', 'dark', box(0.27, 0.3, 0.014), [3.08, 1.5, 0.512]).add('cabinet', 'light', box(0.17, 0.09, 0.014), [3.08, 1.55, 0.516]).add('cabinet', 'pale', box(0.27, 0.32, 0.012), [3.08, 1.12, 0.512]);
  for (let i = 0; i < 12; i++) k.add('cabinet', 'dark', cyl(0.013, 0.013, 0.02, 12), [2.99 + (i % 4) * 0.06, 1.21 - Math.floor(i / 4) * 0.08, 0.52], [PI / 2, 0, 0]);

  // Vessel, weld bands and saddles
  k.add('vessel', 'glass', dish(VES.r, VES.half, VES.head), [0, VES.y, 0], [0, 0, PI / 2]);
  for (const x of [-VES.half, -0.52, 0.52, VES.half]) {
    const edge = Math.abs(x) > 1;
    k.add('vessel', edge ? 'flange' : 'steel', new THREE.TorusGeometry(VES.r + 0.004, edge ? 0.022 : 0.008, 8, 90), [x, VES.y, 0], [0, PI / 2, 0]);
  }
  for (const x of [-0.92, 1.3]) {
    k.add('vessel', 'dark', new THREE.TorusGeometry(VES.r + 0.03, 0.04, 8, 40, PI * 0.62), [x, VES.y, 0], [0, PI / 2, PI * 1.19]);
    for (const z of [-0.52, 0.52]) {
      k.add('vessel', 'dark', box(0.12, 1.14, 0.1), [x, 0.67, z]).add('vessel', 'dark', box(0.24, 0.035, 0.2), [x, 0.117, z]);
    }
    k.add('vessel', 'dark', box(0.07, 0.08, 1.0), [x, 0.62, 0]);
  }

  // Reel housing, its neck and the front door with a round sight glass
  k.add('reel', 'glassPipe', cyl(0.46, 0.46, 0.7, 64, true), [REEL.x, REEL.y, 0], [PI / 2, 0, 0]);
  k.add('reel', 'steel', cyl(0.46, 0.46, 0.02, 64), [REEL.x, REEL.y, -0.35], [PI / 2, 0, 0]);
  k.add('reel', 'glassPipe', cyl(0.37, 0.4, 0.3, 48, true), [REEL.x, 2.56, 0]);
  k.add('reel', 'steel', new THREE.TorusGeometry(0.4, 0.022, 8, 60), [REEL.x, 2.47, 0], [PI / 2, 0, 0]);
  k.add('reel', 'glass', new THREE.CircleGeometry(0.44, 56), [REEL.x, REEL.y, 0.37]);
  k.add('reel', 'steel', new THREE.TorusGeometry(0.46, 0.028, 10, 72), [REEL.x, REEL.y, 0.36]);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; k.add('reel', 'dark', cyl(0.013, 0.013, 0.03, 6), [REEL.x + Math.cos(a) * 0.46, REEL.y + Math.sin(a) * 0.46, 0.385], [PI / 2, 0, 0]); }

  // Four loading doors on the upper front, each with a round sight glass and star clamps
  const tilt = 0.72, doorAt = (x, u, v, d) => {
    const c = Math.cos(tilt), n = Math.sin(tilt), out = VES.r + 0.03 + d;
    return [x + u, VES.y + n * out + c * v, c * out - n * v];
  };
  for (const x of [-0.69, -0.23, 0.23, 0.69]) {
    const face = [PI / 2 - tilt, 0, 0], ringRot = [-tilt, 0, 0];
    k.add('door', 'steel', cyl(0.185, 0.185, 0.14, 40, true), doorAt(x, 0, 0, 0), face);
    k.add('door', 'flange', cyl(0.205, 0.205, 0.03, 40), doorAt(x, 0, 0, 0.075), face);
    k.add('door', 'steel', new THREE.SphereGeometry(0.3, 40, 10, 0, TAU, 0, 0.7).translate(0, -0.23, 0), doorAt(x, 0, 0, 0.09), face);
    k.add('door', 'flange', cyl(0.088, 0.088, 0.05, 32), doorAt(x, 0, 0, 0.155), face).add('door', 'port', cyl(0.06, 0.06, 0.012, 28), doorAt(x, 0, 0, 0.18), face);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2, cu = Math.cos(a), cv = Math.sin(a);
      k.add('door', 'dark', new THREE.TorusGeometry(0.012, 0.01, 6, 10), doorAt(x, cu * 0.2, cv * 0.2, 0.09), ringRot);
      for (let j = 0; j < 3; j++) k.add('door', 'dark', new THREE.BoxGeometry(0.075, 0.014, 0.014).rotateZ((j * PI) / 3), doorAt(x, cu * 0.222, cv * 0.222, 0.105), ringRot);
    }
  }
  // Flat gauge plate above the doors
  k.add('door', 'steel', box(1.5, 0.4, 0.05), [-0.24, 2.74, 0.12]);
  for (const x of [-0.72, 0.24]) k.add('door', 'flange', cyl(0.062, 0.062, 0.03, 28), [x, 2.78, 0.155], [PI / 2, 0, 0]).add('door', 'pale', cyl(0.05, 0.05, 0.034, 28), [x, 2.78, 0.156], [PI / 2, 0, 0]).add('door', 'dark', box(0.006, 0.04, 0.004), [x - 0.008, 2.79, 0.175], [0, 0, 0.6]);
  // Reel gear motor on the back
  k.add('reel', 'motor', cyl(0.11, 0.11, 0.34, 28), [REEL.x, REEL.y, -0.56], [PI / 2, 0, 0]).add('reel', 'dark', box(0.26, 0.26, 0.09), [REEL.x, REEL.y, -0.4]);

  // Transport nozzle: outer chamber, converging cone, flanges
  k.flange('nozzle', 0.27, 0.045, [0.58, TUBE_Y, 0]).flange('nozzle', 0.27, 0.045, [0.08, TUBE_Y, 0]);
  k.add('nozzle', 'glassPipe', cyl(0.23, 0.23, 0.46, 40, true), [NOZ_X, TUBE_Y, 0], [0, 0, PI / 2]);
  k.add('nozzle', 'pale', cyl(0.205, 0.125, 0.2, 40, true), [0.45, TUBE_Y, 0], [0, 0, -PI / 2]);
  k.add('nozzle', 'pale', new THREE.TorusGeometry(0.127, 0.014, 8, 40), [0.35, TUBE_Y, 0], [0, PI / 2, 0]);
  k.add('nozzle', 'pale', cyl(0.165, 0.2, 0.1, 40, true), [0.16, TUBE_Y, 0], [0, 0, PI / 2]);

  // Transport tube down into the vessel
  k.add('tube', 'glassPipe', pipe([V(0.06, TUBE_Y, 0), V(-1.25, TUBE_Y, 0), V(-1.25, 2.3, 0)], 0.17, 0.45, 32));
  k.flange('tube', 0.23, 0.035, [-0.72, TUBE_Y, 0]).flange('tube', 0.24, 0.04, [-1.25, 2.62, 0], 'y');
  k.add('tube', 'dark', box(0.05, 0.56, 0.05), [-0.42, 2.84, 0.04]).add('tube', 'dark', new THREE.TorusGeometry(0.178, 0.016, 8, 48), [-0.42, TUBE_Y, 0], [0, PI / 2, 0]);

  // Sump and suction line
  k.add('suction', 'steel', cyl(0.2, 0.1, 0.16, 32), [SUMP_X, 1.02, 0]).flange('suction', 0.16, 0.035, [SUMP_X, 0.92, 0], 'y', 8);
  k.add('suction', 'steel', pipe([V(SUMP_X, 0.92, 0), V(SUMP_X, PUMP.y, 0), V(SUMP_X, PUMP.y, PUMP.z), V(-0.86, PUMP.y, PUMP.z)], 0.1, 0.15));
  // Filter housing with a basket inside
  k.flange('filter', 0.22, 0.045, [-0.86, PUMP.y, PUMP.z]).flange('filter', 0.22, 0.045, [-0.34, PUMP.y, PUMP.z]);
  k.add('filter', 'glassPipe', cyl(0.185, 0.185, 0.5, 40, true), [-0.6, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  for (let i = 0; i < 9; i++) k.add('filter', 'pale', new THREE.TorusGeometry(0.06 + i * 0.0105, 0.0055, 5, 32), [-0.8 + i * 0.05, PUMP.y, PUMP.z], [0, PI / 2, 0]);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    k.add('filter', 'pale', new THREE.TubeGeometry(new THREE.LineCurve3(V(-0.8, PUMP.y + Math.cos(a) * 0.06, PUMP.z + Math.sin(a) * 0.06), V(-0.38, PUMP.y + Math.cos(a) * 0.15, PUMP.z + Math.sin(a) * 0.15)), 1, 0.005, 4));
  }
  k.add('filter', 'dark', box(0.1, 0.32, 0.16), [-0.6, 0.23, PUMP.z]);
  k.add('suction', 'steel', pipe([V(-0.34, PUMP.y, PUMP.z), V(-0.1, PUMP.y, PUMP.z), V(0.13, PUMP.y, PUMP.z)], 0.1, 0.05));

  // Pump: spiral volute, see-through cover, bearing frame, coupling, motor
  const spiral = [], radii = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU, c = 0.335 + 0.025 * (i / 48);
    spiral.push(V(PUMP.x, PUMP.y - Math.sin(a) * c, PUMP.z + Math.cos(a) * c));
    radii.push(0.045 + 0.05 * (i / 48));
  }
  k.add('pump', 'glass', sweep(spiral, radii));
  k.add('pump', 'glass', cyl(0.335, 0.335, 0.15, 56), [PUMP.x, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  k.flange('pump', 0.155, 0.04, [0.115, PUMP.y, PUMP.z], 'x', 8).flange('pump', 0.33, 0.04, [0.37, PUMP.y, PUMP.z], 'x', 14);
  k.add('pump', 'steel', cyl(0.1, 0.17, 0.2, 32), [0.48, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  k.add('pump', 'pale', cyl(0.035, 0.035, 0.36, 16), [0.68, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  k.add('pump', 'flange', cyl(0.075, 0.075, 0.05, 24), [0.655, PUMP.y, PUMP.z], [0, 0, PI / 2]).add('pump', 'flange', cyl(0.075, 0.075, 0.05, 24), [0.715, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  k.add('pump', 'motor', cyl(0.235, 0.235, 0.56, 48), [1.08, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  k.add('pump', 'flange', cyl(0.262, 0.262, 0.035, 40), [0.8, PUMP.y, PUMP.z], [0, 0, PI / 2]).add('pump', 'flange', cyl(0.245, 0.258, 0.12, 40), [1.41, PUMP.y, PUMP.z], [0, 0, PI / 2]);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    k.add('pump', 'motor', box(0.5, 0.05, 0.012), [1.08, PUMP.y + Math.sin(a) * 0.243, PUMP.z + Math.cos(a) * 0.243], [-a, 0, 0]);
  }
  k.add('pump', 'dark', box(0.2, 0.1, 0.16), [1.02, PUMP.y + 0.3, PUMP.z]);
  k.add('pump', 'dark', box(0.16, 0.3, 0.3), [0.42, 0.24, PUMP.z]).add('pump', 'dark', box(0.46, 0.32, 0.34), [1.08, 0.26, PUMP.z]);

  // Inverter on its stand, with a cable to the motor
  k.add('pump', 'dark', box(0.06, 0.5, 0.06), [1.92, 0.35, 0.94]).add('pump', 'dark', box(0.22, 0.03, 0.2), [1.92, 0.115, 0.94]);
  k.add('pump', 'pale', box(0.32, 0.46, 0.17), [1.92, 0.76, 0.98]).add('pump', 'dark', box(0.26, 0.16, 0.012), [1.92, 0.87, 1.069]);
  for (let i = 0; i < 5; i++) k.add('pump', 'dark', box(0.2, 0.012, 0.01), [1.92, 0.58 + i * 0.03, 1.067]);
  k.add('pump', 'dark', pipe([V(1.1, 0.93, PUMP.z), V(1.62, 0.93, PUMP.z), V(1.62, 0.6, 0.96), V(1.8, 0.6, 0.96)], 0.016, 0.1, 8));

  // Discharge up to the exchanger
  const dz = DISCHARGE_Z;
  k.add('discharge', 'glassPipe', pipe([V(0.25, PUMP.y, dz), V(0.25, 1.12, dz), V(EX.x, 1.12, dz), V(EX.x, 1.12, 0.2)], 0.085, 0.17));
  k.flange('discharge', 0.145, 0.035, [0.25, 0.84, dz], 'y', 8).flange('discharge', 0.145, 0.035, [1.25, 1.12, dz], 'x', 8).flange('exchanger', 0.145, 0.035, [EX.x, 1.12, 0.34], 'z', 8);

  // Shell-and-tube exchanger, then the hot line over the reel to the nozzle
  k.add('exchanger', 'steel', cyl(EX.r, EX.r, 0.3, 48), [EX.x, 1.12, 0]).add('exchanger', 'steel', dish(EX.r, 0.001, 0.1), [EX.x, 0.97, 0]);
  k.add('exchanger', 'steel', cyl(EX.r, EX.r, 0.1, 48), [EX.x, 2.5, 0]).add('exchanger', 'steel', dish(EX.r, 0.001, 0.13), [EX.x, 2.55, 0]);
  k.flange('exchanger', 0.33, 0.05, [EX.x, 1.3, 0], 'y', 14).flange('exchanger', 0.33, 0.05, [EX.x, 2.42, 0], 'y', 14);
  k.add('exchanger', 'glassPipe', cyl(EX.r, EX.r, 1.08, 48, true), [EX.x, 1.86, 0]);
  for (let i = 0; i < 13; i++) {
    const a = (i < 5 ? i / 5 : (i - 5) / 8) * TAU, r = i < 5 ? 0.075 : 0.175;
    k.add('exchanger', 'hot', cyl(0.027, 0.027, 1.08, 12), [EX.x + Math.cos(a) * r, 1.86, Math.sin(a) * r]);
  }
  for (let i = 0; i < 4; i++) k.add('exchanger', 'flange', cyl(0.255, 0.255, 0.012, 40, false), [EX.x, 1.52 + i * 0.23, 0]);
  for (const y of [1.45, 2.24]) k.add('exchanger', 'steel', cyl(0.045, 0.045, 0.2, 16), [EX.x + 0.33, y, 0], [0, 0, PI / 2]).flange('exchanger', 0.08, 0.025, [EX.x + 0.43, y, 0], 'x', 6);
  for (const x of [-0.2, 0.2]) k.add('exchanger', 'dark', box(0.07, 0.92, 0.2), [EX.x + x, 0.56, 0]).add('exchanger', 'dark', box(0.16, 0.03, 0.3), [EX.x + x, 0.115, 0]);
  k.add('exchanger', 'glassHot', pipe([V(EX.x, 2.66, 0), V(EX.x, 3.74, 0), V(NOZ_X, 3.74, 0), V(NOZ_X, 3.5, 0)], 0.085, 0.17));
  k.flange('exchanger', 0.145, 0.035, [EX.x, 2.76, 0], 'y', 8).flange('nozzle', 0.13, 0.03, [NOZ_X, 3.54, 0], 'y', 8).flange('exchanger', 0.145, 0.035, [1.45, 3.74, 0], 'x', 8);

  // Bypass line with the clip-on optical sensor
  const { x: sx, y: sy, z: sz } = SENSOR;
  k.add('bypass', 'steel', pipe([V(-1.66, 1.55, 0.5), V(sx, 1.55, sz), V(sx, PUMP.y, sz), V(SUMP_X, PUMP.y, sz)], 0.03, 0.09, 12));
  k.add('sensor', 'pale', box(0.19, 0.27, 0.075), [sx, sy, sz + 0.048]).add('sensor', 'pale', box(0.19, 0.27, 0.06), [sx, sy, sz - 0.045]);
  k.add('sensor', 'dark', box(0.2, 0.025, 0.17), [sx, sy + 0.085, sz]).add('sensor', 'dark', box(0.2, 0.025, 0.17), [sx, sy - 0.085, sz]);
  k.add('sensor', 'light', cyl(0.038, 0.038, 0.02, 24), [sx, sy, sz + 0.092], [PI / 2, 0, 0]);

  // Dosing tank, legs, stirrer drive and line
  k.add('dosing', 'glassPipe', cyl(0.28, 0.28, 0.62, 48, true), [DOSE.x, 1.0, DOSE.z]).add('dosing', 'glassPipe', cyl(0.28, 0.05, 0.2, 48, true), [DOSE.x, 0.59, DOSE.z]);
  k.add('dosing', 'steel', new THREE.TorusGeometry(0.285, 0.017, 8, 56), [DOSE.x, 1.31, DOSE.z], [PI / 2, 0, 0]).add('dosing', 'steel', new THREE.TorusGeometry(0.285, 0.012, 8, 56), [DOSE.x, 0.69, DOSE.z], [PI / 2, 0, 0]);
  k.add('dosing', 'dark', box(0.62, 0.035, 0.09), [DOSE.x, 1.335, DOSE.z]).add('dosing', 'motor', cyl(0.075, 0.075, 0.2, 24), [DOSE.x, 1.47, DOSE.z]).add('dosing', 'flange', cyl(0.08, 0.08, 0.025, 24), [DOSE.x, 1.58, DOSE.z]);
  for (let i = 0; i < 3; i++) { const a = PI / 6 + (i * TAU) / 3; k.add('dosing', 'dark', box(0.045, 0.62, 0.045), [DOSE.x + Math.cos(a) * 0.275, 0.4, DOSE.z + Math.sin(a) * 0.275]); }
  k.add('dosing', 'steel', pipe([V(DOSE.x, 0.52, DOSE.z), V(DOSE.x, 0.26, DOSE.z), V(DOSE.x, 0.26, PUMP.z), V(-0.99, 0.26, PUMP.z), V(-0.99, PUMP.y - 0.08, PUMP.z)], 0.026, 0.09, 12));
}

/** Tube with its own radius at each point. */
function sweep(points, radii, radial = 20) {
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length - 1, 1, radial);
  const p = geo.attributes.position, n = geo.attributes.normal, curve = geo.parameters.path;
  for (let i = 0; i < points.length; i++) {
    const c = curve.getPointAt(i / (points.length - 1));
    for (let j = 0; j <= radial; j++) {
      const q = i * (radial + 1) + j;
      p.setXYZ(q, c.x + n.getX(q) * radii[i], c.y + n.getY(q) * radii[i], c.z + n.getZ(q) * radii[i]);
    }
  }
  return geo;
}

function buildReel(kit) {
  for (const z of [-0.25, 0.25]) kit.add('reel', 'flange', new THREE.TorusGeometry(REEL.r - 0.02, 0.022, 8, 48), [0, 0, z]).add('reel', 'flange', cyl(0.07, 0.07, 0.05, 20), [0, 0, z], [PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; kit.add('reel', 'pale', cyl(0.02, 0.02, 0.5, 8), [Math.cos(a) * (REEL.r - 0.02), Math.sin(a) * (REEL.r - 0.02), 0], [PI / 2, 0, 0]); }
  for (let i = 0; i < 3; i++) for (const z of [-0.25, 0.25]) kit.add('reel', 'flange', box(0.44, 0.032, 0.014), [0, 0, z], [0, 0, (i * PI) / 3]);
  kit.build();
}

function buildImpeller(kit) {
  kit.add('pump', 'vane', cyl(0.225, 0.225, 0.016, 48), [0.05, 0, 0], [0, 0, PI / 2]).add('pump', 'vane', cyl(0.03, 0.065, 0.13, 24), [-0.01, 0, 0], [0, 0, PI / 2]);
  for (let i = 0; i < 7; i++) {
    const vane = new THREE.Shape();
    const edge = (off) => Array.from({ length: 10 }, (_, j) => { const r = 0.055 + j * 0.0185, a = -j * 0.105 + off / r; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
    vane.setFromPoints([...edge(0.007), ...edge(-0.007).reverse()]);
    kit.add('pump', 'vane', new THREE.ExtrudeGeometry(vane, { depth: 0.1, bevelEnabled: false }).rotateZ((i / 7) * TAU).rotateY(-PI / 2), [0.045, 0, 0]);
  }
  kit.build();
}

function buildStirrer(kit) {
  kit.add('dosing', 'pale', cyl(0.014, 0.014, 0.75, 10), [0, 0.3, 0]);
  for (let i = 0; i < 3; i++) kit.add('dosing', 'pale', box(0.17, 0.05, 0.012), [Math.cos((i * TAU) / 3) * 0.09, 0, -Math.sin((i * TAU) / 3) * 0.09], [0.5, (i * TAU) / 3, 0]);
  kit.build();
}

/** The endless rope: pulled from the pile, over the reel, through nozzle and tube, then plaited into the bath. */
function createFabric() {
  const RADIAL = 16, LIFT = 170, FOLD = 22, PITCH = 0.17, X0 = -1.02, X1 = 1.06, YC = 1.55, AMP = 0.37;
  const folds = (X1 - X0) / PITCH, PILE = Math.round(folds * FOLD), RINGS = LIFT + PILE;
  const FOLD_LEN = AMP * 4 + PITCH;
  const lift = roundPath([V(X1, YC, 0), V(REEL.x + 0.31, YC, 0), V(REEL.x + 0.31, TUBE_Y, 0), V(-1.25, TUBE_Y, 0), V(-1.25, YC, 0), V(X0, YC, 0)], [0.2, 0.31, 0.45, 0.2]);
  const len = lift.getLength();
  const liftPts = lift.getSpacedPoints(LIFT);
  const reelAt = 0.05 + (REEL.y - YC) + 0.31 * 0.78;
  const c = new Float32Array(RINGS * 3), ab = new Float32Array(RINGS * 2), mat = new Float32Array(RINGS);
  const n = RINGS * RADIAL;
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos).setAttribute('normal', nor).setAttribute('color', col);
  const idx = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < RADIAL; j++) {
    const a = i * RADIAL + j, b = i * RADIAL + (j + 1) % RADIAL, d = ((i + 1) % RINGS) * RADIAL + j, e = ((i + 1) % RINGS) * RADIAL + (j + 1) % RADIAL;
    idx.push(a, b, d, b, e, d);
  }
  geo.setIndex(idx);
  const cs = Array.from({ length: RADIAL }, (_, j) => [Math.cos((j / RADIAL) * TAU), Math.sin((j / RADIAL) * TAU), (j / RADIAL) * TAU]);

  function update(dist) {
    for (let i = 0; i < LIFT; i++) {
      const s = (i / LIFT) * len, onReel = Math.exp(-(((s - reelAt) / 0.3) ** 2)), low = 1 - smooth(0, 0.7, s), end = smooth(len - 0.75, len, s);
      c.set([liftPts[i].x, liftPts[i].y, 0], i * 3);
      ab[i * 2] = 0.085 - 0.04 * onReel - 0.035 * Math.max(low, end);
      ab[i * 2 + 1] = 0.098 + 0.085 * onReel + 0.17 * Math.max(low, end);
      mat[i] = s - dist;
    }
    for (let i = 0; i < PILE; i++) {
      const q = i / PILE, x = X0 + q * (X1 - X0), r = LIFT + i;
      const ph = (x / PITCH) * TAU - (dist / FOLD_LEN) * TAU;
      const env = smooth(0, 0.07, q) * (1 - smooth(0.9, 1, q));
      const k = Math.sin(ph * 0.31) * 0.05 + Math.sin(ph * 0.17 + 1) * 0.04;
      c[r * 3] = x - env * (0.024 * Math.sin(2 * ph) - 0.05 * Math.sin(ph));
      c[r * 3 + 1] = YC + env * (AMP + k) * Math.sin(ph) + env * 0.03;
      c[r * 3 + 2] = env * 0.03 * Math.sin(ph * 0.5 + 0.6);
      ab[r * 2] = 0.037;
      ab[r * 2 + 1] = 0.268 + env * 0.03 * Math.sin(ph * 0.43);
      mat[r] = len + ((x - X0) / PITCH) * FOLD_LEN - dist;
    }
    const P = pos.array, N = nor.array, C = col.array;
    for (let i = 0; i < RINGS; i++) {
      const p = ((i + RINGS - 1) % RINGS) * 3, q = ((i + 1) % RINGS) * 3, m = mat[i], a = ab[i * 2], b = ab[i * 2 + 1];
      const tx = c[q] - c[p], ty = c[q + 1] - c[p + 1], tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
      const pile = i >= LIFT;
      for (let j = 0; j < RADIAL; j++) {
        const [cj, sj, th] = cs[j], o = (i * RADIAL + j) * 3;
        const w = 0.55 * Math.sin(4 * th + m * 5.1 + Math.sin(m * 2.3)) + 0.45 * Math.sin(7 * th - m * 8.3 + 1.7);
        const f = 1 + 0.13 * w, drape = pile ? 0.012 * Math.sin(sj * 7 + m * 3.1) : 0;
        const u = a * cj * f + drape, v = b * sj * (1 + 0.05 * w);
        P[o] = c[i * 3] + nx * u; P[o + 1] = c[i * 3 + 1] + ny * u; P[o + 2] = c[i * 3 + 2] + v;
        const shade = (0.86 + 0.14 * w) * (pile ? 0.72 + 0.28 * Math.abs(sj) ** 0.6 : 1);
        C[o] = C[o + 1] = C[o + 2] = shade;
      }
    }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < RADIAL; j++) {
      const o = (i * RADIAL + j) * 3, a = (i * RADIAL + (j + 1) % RADIAL) * 3, b = (i * RADIAL + (j + RADIAL - 1) % RADIAL) * 3;
      const d = (((i + 1) % RINGS) * RADIAL + j) * 3, e = (((i + RINGS - 1) % RINGS) * RADIAL + j) * 3;
      const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2], vx = P[d] - P[e], vy = P[d + 1] - P[e + 1], vz = P[d + 2] - P[e + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      N[o] = x / l; N[o + 1] = y / l; N[o + 2] = z / l;
    }
    pos.needsUpdate = nor.needsUpdate = col.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, envMapIntensity: 0.35 }));
  mesh.material.userData = { part: 'fabric', base: new THREE.Color() };
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, update };
}

/** Liquid cut flat at the level, inside the vessel. */
function createBath() {
  const r = VES.r * 0.965, N = 40, group = new THREE.Group();
  const plane = new THREE.Plane(V(0, -1, 0), 0);
  const mk = (extra) => {
    const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.25, metalness: 0, ...extra });
    m.userData = { part: 'bath', base: new THREE.Color() };
    return m;
  };
  const body = new THREE.Mesh(dish(r, VES.half, VES.head * 0.95).rotateZ(PI / 2).translate(0, VES.y, 0), mk({ clippingPlanes: [plane] }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((N + 1) * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const idx = [];
  for (let i = 0; i < N; i++) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  geo.setIndex(idx);
  const top = new THREE.Mesh(geo, mk({ side: THREE.DoubleSide, roughness: 0.15 }));
  top.frustumCulled = false;
  top.renderOrder = 2;
  body.renderOrder = 3;
  group.add(body, top);
  return {
    group, mats: [body.material, top.material],
    setLevel(level) {
      const d = clamp(-r + level * 2 * r, -r * 0.98, r * 0.98), w = Math.sqrt(r * r - d * d), p = geo.attributes.position;
      plane.constant = VES.y + d;
      for (let i = 0; i <= N; i++) {
        const z = -w + (2 * w * i) / N, x = VES.half + VES.head * 0.95 * Math.sqrt(Math.max(0, 1 - (d * d + z * z) / (r * r)));
        p.setXYZ(2 * i, -x, VES.y + d, z);
        p.setXYZ(2 * i + 1, x, VES.y + d, z);
      }
      p.needsUpdate = true;
    },
  };
}

function createFlow() {
  const dz = DISCHARGE_Z, COUNT = 92;
  const path = roundPath([V(SUMP_X, 1.2, 0), V(SUMP_X, PUMP.y, 0), V(SUMP_X, PUMP.y, PUMP.z), V(PUMP.x, PUMP.y, PUMP.z), V(PUMP.x, PUMP.y, dz), V(PUMP.x, 1.12, dz), V(EX.x, 1.12, dz),
    V(EX.x, 1.12, 0), V(EX.x, 3.74, 0), V(NOZ_X, 3.74, 0), V(NOZ_X, TUBE_Y + 0.13, 0), V(-1.25, TUBE_Y + 0.12, 0), V(-1.25, 2.0, 0)], [0.15, 0.15, 0.1, 0.1, 0.17, 0.17, 0.17, 0.17, 0.1, 0.12, 0.4]);
  const len = path.getLength(), pts = path.getSpacedPoints(500);
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), COUNT);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), p = V();
  return {
    mesh,
    update(dist) {
      for (let i = 0; i < COUNT; i++) {
        const f = ((((i + 0.35 * Math.sin(i * 7.3)) / COUNT + dist / len) % 1 + 1) % 1) * 500, k = Math.floor(f);
        p.lerpVectors(pts[k], pts[k + 1] ?? pts[k], f - k);
        const a = i * 2.4;
        m.makeTranslation(p.x + Math.cos(a) * 0.028, p.y + Math.sin(a) * 0.036, p.z + Math.sin(a * 1.7) * 0.036);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** HTML labels with leader lines, laid out clear of each other, the frame edge and (where it can) the model. */
function createLabels(host, labels) {
  const layer = document.createElement('div');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  svg.setAttribute('aria-hidden', 'true');
  layer.append(svg);
  host.append(layer);
  const items = labels.filter((l) => ANCHORS[l.part]).map((l) => {
    const el = document.createElement('div'), alert = l.tone === 'alert';
    String(l.text).split('\n').forEach((line, i, all) => {
      const row = document.createElement('div');
      row.textContent = line;
      if (alert && i === 0) row.style.color = '#f2a04a';
      if (i === 0 && (alert || all.length > 1)) row.className = 'lead';
      el.append(row);
    });
    const line = document.createElementNS(svg.namespaceURI, 'line'), dot = document.createElementNS(svg.namespaceURI, 'circle');
    line.setAttribute('stroke', alert ? '#f2a04a' : '#8b8b90');
    dot.setAttribute('fill', alert ? '#f2a04a' : '#ffffff');
    svg.append(line, dot);
    layer.append(el);
    return { el, line, dot, alert, anchor: ANCHORS[l.part], a: { x: 0, y: 0 }, laid: null, x: 0, y: 0, w: 0, h: 0 };
  });
  let plain = false;
  const area = (l, x, y, r, g = 0) => Math.max(0, Math.min(x + l.w + g, r[2]) - Math.max(x - g, r[0])) * Math.max(0, Math.min(y + l.h + g, r[3]) - Math.max(y - g, r[1]));
  const near = (l, x = l.x, y = l.y) => [clamp(l.a.x, x, x + l.w), clamp(l.a.y, y, y + l.h)];
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const cross = (a, b, c, d) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
  const hits = (p, q, l) => [0.15, 0.35, 0.55, 0.75, 0.95].some((t) => { const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t; return x > l.x - 3 && x < l.x + l.w + 3 && y > l.y - 3 && y < l.y + l.h + 3; });

  function layout(W, H, rects, covered) {
    const m = plain ? 7 : 12, step = plain ? 4 : 9, gap = plain ? 5 : 8;
    for (const l of items) l.laid = null;
    for (let pass = 0; pass < 3; pass++) for (const l of items) {
      let best = Infinity, bx = m, by = m;
      for (let y = m; y <= H - m - l.h; y += step) for (let x = m; x <= W - m - l.w; x += step) {
        const e = near(l, x, y), a = [l.a.x, l.a.y], d = Math.hypot(e[0] - a[0], e[1] - a[1]);
        let cost = d + (d < (plain ? 3 : 16) ? 120 : 0);
        cost += covered(x - 6, y - 2, x + l.w + 6, y + l.h + 2) * (plain ? 600 : 170);
        for (const r of rects) cost += (area(l, x, y, r) / (l.w * l.h)) * 110;
        if (cost >= best) continue;
        for (const o of items) {
          if (o === l) continue;
          if (o.a.x > x - 5 && o.a.x < x + l.w + 5 && o.a.y > y - 5 && o.a.y < y + l.h + 5) cost += 150;
          if (!o.laid) continue;
          if (area(l, x, y, [o.x, o.y, o.x + o.w, o.y + o.h], gap) > 0) cost += 1e4;
          const oe = near(o), oa = [o.a.x, o.a.y];
          if (cross(a, e, oa, oe)) cost += 200;
          if (hits(a, e, o) || hits(oa, oe, { x, y, w: l.w, h: l.h })) cost += 200;
        }
        if (cost < best) { best = cost; bx = x; by = y; }
      }
      l.x = bx; l.y = by; l.laid = { ...l.a };
    }
    for (const l of items) l.el.style.transform = `translate(${l.x}px,${l.y}px)`;
  }

  return {
    layer,
    measure(W) {
      plain = W < 420;
      for (const l of items) {
        l.el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;color:#f4f4f2;line-height:1.35;' + (plain
          ? `font-size:.66rem;text-shadow:0 0 3px #0b0b0c,0 0 2px #0b0b0c;${l.alert ? 'color:#f2a04a;' : ''}`
          : `font-size:.78rem;font-weight:500;padding:.3rem .6rem;background:#0b0b0c;border:1px solid ${l.alert ? '#f2a04a' : '#3a3a3d'};border-radius:.4rem;transition:transform .35s ease;`);
        const lead = l.el.querySelector('.lead');
        if (lead) lead.style.fontWeight = plain ? '' : '600';
        l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; l.laid = null;
      }
    },
    draw(project, W, H, rects, silhouette) {
      let stale = false;
      for (const l of items) {
        const q = project(l.anchor);
        l.a.x = q[0]; l.a.y = q[1];
        stale ||= !l.laid || Math.hypot(l.a.x - l.laid.x, l.a.y - l.laid.y) > 26;
      }
      if (stale) layout(W, H, rects(), silhouette());
      for (const l of items) {
        const [x, y] = near(l), show = !plain || Math.hypot(x - l.a.x, y - l.a.y) > 9;
        for (const [k, v] of Object.entries({ x1: x, y1: y, x2: l.a.x, y2: l.a.y, 'stroke-width': plain ? 0.75 : 1 })) l.line.setAttribute(k, v);
        for (const [k, v] of Object.entries({ cx: l.a.x, cy: l.a.y, r: plain ? 1.5 : 3 })) l.dot.setAttribute(k, v);
        l.line.style.display = l.dot.style.display = show ? '' : 'none';
      }
    },
  };
}

// Dye darkens cloth and water by absorbing light, so mix in log space. A straight mix goes muddy grey.
const absorb = (from, to, t) => new THREE.Color(...['r', 'g', 'b'].map((k) => from[k] ** (1 - t) * Math.max(to[k], 0.004) ** t));

function fallback(container) {
  const img = document.createElement('img');
  img.src = FALLBACK;
  img.alt = 'Cutaway of a fabric dyeing machine';
  img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
  container.append(img);
  return { update() {}, resize() {}, destroy() { img.remove(); } };
}

export function createMachine(container, { labels = [], view = 'whole', background = null } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return fallback(container);
  }
  const V0 = VIEWS[view] ?? VIEWS.whole;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const host = document.createElement('div');
  host.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Cutaway of a fabric dyeing machine');
  host.append(renderer.domElement);
  container.append(host);

  const scene = new THREE.Scene();
  if (background) scene.background = new THREE.Color(background);
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight('#ffffff', 2.3);
  key.position.set(-3.6, 7.5, 5.2);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(view === 'pump' ? 2048 : 1024);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -3.8, right: 3.8, top: 3.6, bottom: -3.2, near: 1, far: 16 });
  const fill = new THREE.DirectionalLight('#dfe6f2', 0.55);
  fill.position.set(5, 2.5, 4);
  scene.add(key, fill, new THREE.HemisphereLight('#ffffff', '#3a3b40', 0.3));

  const root = new THREE.Group(), reel = new THREE.Group(), impeller = new THREE.Group(), stirrer = new THREE.Group();
  reel.position.set(REEL.x, REEL.y, 0);
  impeller.position.set(PUMP.x, PUMP.y, PUMP.z);
  impeller.scale.set(1, 1.28, 1.28);
  stirrer.position.set(DOSE.x, 0.72, DOSE.z);
  const mats = materialStore(), kit = new Kit(root, mats);
  buildStatic(kit);
  kit.build();
  buildReel(new Kit(reel, mats));
  buildImpeller(new Kit(impeller, mats));
  buildStirrer(new Kit(stirrer, mats));
  const fabric = createFabric(), bath = createBath(), flow = createFlow();
  const tank = new THREE.Mesh(cyl(0.262, 0.262, 0.42, 40).translate(DOSE.x, 0.9, DOSE.z), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.6, depthWrite: false, roughness: 0.3 }));
  tank.material.userData = { part: 'dosing', base: new THREE.Color() };
  tank.renderOrder = 2;
  root.add(reel, impeller, stirrer, fabric.mesh, bath.group, flow.mesh, tank);
  scene.add(root);

  const camera = new THREE.PerspectiveCamera(V0.fov, 1, 0.1, 60);
  let controls = null;
  if (view === 'pump') {
    controls = new OrbitControls(camera, renderer.domElement);
    Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: !still, dampingFactor: 0.08, rotateSpeed: 0.45 });
    renderer.domElement.style.touchAction = 'pan-y';
    renderer.domElement.style.cursor = 'grab';
  }

  const pins = createLabels(host, labels);
  const state = { shadeHex: '#1f2a4d', exhaustion: 0.6, level: 0.45, hz: 38, running: true, temp: 60, alertPart: null };
  let W = 0, H = 0, raf = 0, last = 0, clock = 0, cloth = 0, water = 0, onScreen = true, dead = false;

  const corners = ([a, b]) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => V(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z));
  const fitPts = V0.fit.flatMap(corners);
  function frameCamera() {
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const yaw = THREE.MathUtils.degToRad(V0.yaw), pitch = THREE.MathUtils.degToRad(V0.pitch);
    const dir = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), target = V(0, 1.7, 0.3);
    const right = V(), up = V(), p = V();
    let dist = 12;
    for (let i = 0; i < 14; i++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const q of fitPts) { p.copy(q).project(camera); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      camera.matrixWorld.extractBasis(right, up, p);
      const h = dist * Math.tan(THREE.MathUtils.degToRad(V0.fov / 2));
      target.addScaledVector(right, ((x0 + x1) / 2) * h * camera.aspect).addScaledVector(up, ((y0 + y1) / 2) * h);
      dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / V0.pad;
    }
    if (controls) {
      controls.target.copy(target);
      Object.assign(controls, { minAzimuthAngle: yaw - 0.55, maxAzimuthAngle: yaw + 0.75, minPolarAngle: PI / 2 - pitch - 0.35, maxPolarAngle: PI / 2 - pitch + 0.16 });
      controls.update();
    }
  }

  const tmp = V();
  const project = (v) => { tmp.copy(v).applyMatrix4(root.matrixWorld).project(camera); return [(tmp.x * 0.5 + 0.5) * W, (0.5 - tmp.y * 0.5) * H]; };
  const rects = () => FOCUS.map((b) => {
    const ps = corners(b).map(project);
    return [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
  });

  // Small offscreen render of the model outline. Returns how much of a rectangle the model fills, 0 to 1.
  function silhouette() {
    const S = 4, w = Math.ceil(W / S), h = Math.ceil(H / S), rt = new THREE.WebGLRenderTarget(w, h), px = new Uint8Array(w * h * 4), bg = scene.background;
    scene.background = null;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    renderer.setRenderTarget(null);
    scene.background = bg;
    rt.dispose();
    const sum = new Uint32Array((w + 1) * (h + 1)), at = (x, y) => sum[clamp(Math.round(y / S), 0, h) * (w + 1) + clamp(Math.round(x / S), 0, w)];
    for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
      row += px[((h - 1 - y) * w + x) * 4 + 3] > 20 ? 1 : 0;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
    return (x0, y0, x1, y1) => ((at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) * S * S) / ((x1 - x0) * (y1 - y0));
  }

  function paint() {
    const shade = new THREE.Color(state.shadeHex), ex = clamp(state.exhaustion, 0, 1), cool = clamp((55 - state.temp) / 25, 0, 1), heat = clamp((state.temp - 55) / 43, 0, 1);
    const dyed = absorb(GREIGE, shade, 0.1 + 0.9 * ex ** 0.8);
    // Very dark cloth keeps a little light so its folds stay readable on the dark card.
    const lum = 0.2126 * dyed.r + 0.7152 * dyed.g + 0.0722 * dyed.b;
    if (lum < 0.035) dyed.lerp(new THREE.Color('#8a8f9c'), (0.035 - lum) * 2.6);
    fabric.mesh.material.userData.base.copy(dyed);
    const liquor = absorb(PALE_BATH, shade, 0.95 - 0.85 * ex ** 0.8);
    for (const m of bath.mats) m.userData.base.copy(liquor);
    bath.mats[0].opacity = 0.7 - 0.42 * ex;
    bath.mats[1].opacity = 0.85 - 0.4 * ex;
    tank.material.userData.base.copy(absorb(PALE_BATH, shade, 0.9));
    const pipeTint = WARM_STEEL.clone().lerp(BLUE, cool).lerp(ORANGE, heat ** 0.4);
    for (const m of [...mats.all.values(), fabric.mesh.material, ...bath.mats, tank.material]) {
      const { part, base, temp } = m.userData;
      m.color.copy(temp ? pipeTint : base);
      if (part === state.alertPart) m.color.lerp(ORANGE, 0.78);
    }
    bath.setLevel(clamp(state.level, 0, 1));
  }

  function render() {
    root.rotation.y = still ? 0 : Math.sin(clock * 0.32) * 0.045;
    root.updateMatrixWorld();
    fabric.update(cloth);
    flow.update(water);
    renderer.render(scene, camera);
    pins.draw(project, W, H, rects, silhouette);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000 || 0), speed = state.running ? clamp(state.hz, 0, 50) / 50 : 0;
    last = now;
    clock += dt;
    if (state.running) {
      const v = speed > 0 ? 0.25 + 0.75 * speed : 0;
      cloth += v * dt;
      water += speed * 1.5 * dt;
      reel.rotation.z += (v * dt) / (REEL.r + 0.05);
      impeller.rotation.x += speed * 13 * dt;
      stirrer.rotation.y += 2.4 * dt;
    }
    controls?.update();
    render();
  }
  function sync() {
    const go = !dead && !still && onScreen && !document.hidden && W > 0 && H > 0;
    if (go && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (dead || (w === W && h === H)) return;
    W = w; H = h;
    if (W && H) {
      renderer.setSize(W, H, false);
      frameCamera();
      pins.measure(W);
      render();
    }
    sync();
  }

  const ro = new ResizeObserver(resize);
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
  if (still) controls?.addEventListener('change', render);
  document.addEventListener('visibilitychange', sync);
  paint();
  resize();
  ro.observe(host);
  io.observe(host);

  return {
    update(next = {}) {
      if (dead) return;
      for (const k of Object.keys(state)) if (next[k] !== undefined) state[k] = next[k];
      paint();
      if (!raf && W && H) render();
    },
    resize,
    destroy() {
      if (dead) return;
      dead = true;
      sync();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
      controls?.dispose();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
      key.shadow.dispose();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.remove();
    },
  };
}
