// Holiday looks for the 3D fighters: something to wear and something in the air, switched on by the date. A Santa hat and
// snow through December, a party hat and fireworks at New Year, bunny ears and whiskers over Easter, and a look for
// seven more days of the year (the list is just below). Everything here is built in code (no model files, nothing
// to download) and fitted to each fighter's own helmet, which is measured when the fighter is dressed.
//
// `lookFor(date)` says which look is on, `dress(model, look, …)` puts it on a fighter and `weather(scene, look, …)` adds
// what falls from the sky or lies on the floor. Each returns `{ update(dt), show(on), dispose() }`.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, Curve, CylinderGeometry, DoubleSide, Euler, ExtrudeGeometry,
  Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, PointsMaterial, Quaternion, RepeatWrapping,
  Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3
} from "three";

// ---------- The calendar ----------

const on = (y, m, d) => new Date(y, m - 1, d);
const plus = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
/** Easter Sunday (the Western date) for a year. */
export function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return on(y, Math.floor(n / 31), (n % 31) + 1);
}

/** The n-th Monday of a month (Thanksgiving is the second Monday of October, Heritage Day the first of August). */
const monday = (y, m, n) => on(y, m, 1 + ((8 - on(y, m, 1).getDay()) % 7) + (n - 1) * 7);
/** Victoria Day: the Monday before May 25. */
const victoriaDay = y => { const d = on(y, 5, 24); return plus(d, -((d.getDay() + 6) % 7)); };
/** The week that ends on a day. */
const weekTo = day => [[plus(day, -6), day]];

// Each look: what it is called on the page, the days it is on (first day, last day) in a given year, and for some the
// colours of the bits that fall over the fighters' homepage (`bits`). The first look in the list that is on wins.
// Remembrance Day (November 11) and the National Day for Truth and Reconciliation (September 30) are left out on
// purpose: the fighters stay as they are on those days.
export const LOOKS = [
  { id: "christmas", name: "Santa hat and snow", days: y => [[on(y, 12, 1), on(y, 12, 30)]] },
  { id: "newyear", name: "Party hat and fireworks", bits: ["#f6c646", "#7630be", "#e84a24", "#7ad1ff", "#fff6e0"], days: y => [[on(y, 1, 1), on(y, 1, 1)], [on(y, 12, 31), on(y, 12, 31)]] },
  { id: "easter", name: "Bunny ears and whiskers", days: y => { const e = easterSunday(y); return [[plus(e, -7), plus(e, 1)]]; } },
  { id: "valentines", name: "Heart boppers and hearts", bits: ["#e0243c", "#ff5c8a", "#ffd1dc", "#fff6e0"], days: y => weekTo(on(y, 2, 14)) },
  { id: "stpatricks", name: "Green hat and shamrocks", bits: ["#1f8a3c", "#57c96c", "#f6c646", "#fff6e0"], days: y => weekTo(on(y, 3, 17)) },
  { id: "victoria", name: "Crown and fireworks", bits: ["#f6c646", "#7630be", "#c8102e", "#fff6e0"], days: y => weekTo(victoriaDay(y)) },
  { id: "canada", name: "Plume and maple leaves", bits: ["#d8232f", "#ffffff", "#d8232f"], days: y => weekTo(on(y, 7, 1)) },
  { id: "heritage", name: "Cowboy hat", days: y => weekTo(monday(y, 8, 1)) },
  { id: "thanksgiving", name: "Leaf crown and pumpkins", bits: ["#e2711d", "#f2b632", "#b5341f", "#8a4b1c"], days: y => weekTo(monday(y, 10, 2)) },
  { id: "halloween", name: "Witch hat and bats", bits: ["#f07a1c", "#8a5fd0", "#8fd14f", "#fff6e0"], days: y => weekTo(on(y, 10, 31)) }
];
export const lookById = id => LOOKS.find(l => l.id === id) || null;
/** The look that is on for a date (the visitor's own calendar day), or null. */
export function lookFor(date = new Date()) {
  const day = on(date.getFullYear(), date.getMonth() + 1, date.getDate()).getTime(), y = date.getFullYear();
  return LOOKS.find(l => l.days(y).some(([a, b]) => day >= a.getTime() && day <= b.getTime())) || null;
}

// ---------- Small tools ----------

const UP = new Vector3(0, 1, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** A stream of numbers from 0 to 1 that is the same every time for the same seed (so a hat looks the same on every visit). */
function stream(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = t => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const cloth = (color, more = {}) => new MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...more });
const metal = (color, more = {}) => new MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.9, ...more });
/** Roughen a shape a little so it reads as fur or wool, not plastic. Corners that share a place move together, so no gaps open. */
function fluff(geometry, by, seed = 7) {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position, nor = geometry.attributes.normal, rnd = stream(seed), v = new Vector3(), places = new Map(), of = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${Math.round(v.x * 4000)},${Math.round(v.y * 4000)},${Math.round(v.z * 4000)}`;
    let place = places.get(key);
    if (!place) { place = { n: new Vector3(), push: (rnd() - 0.35) * by }; places.set(key, place); }
    place.n.add(v.fromBufferAttribute(nor, i));
    of.push(place);
  }
  for (const place of places.values()) place.n.normalize();
  for (let i = 0; i < pos.count; i++) { const { n, push } = of[i]; pos.setXYZ(i, pos.getX(i) + n.x * push, pos.getY(i) + n.y * push, pos.getZ(i) + n.z * push); }
  // Shade it by the same shared directions, so it stays soft.
  for (let i = 0; i < pos.count; i++) { const { n } = of[i]; nor.setXYZ(i, n.x, n.y, n.z); }
  return geometry;
}
/**
 * Bends the part of a shape above `y0` over toward `dir` (a flat direction, x and z), more and more the higher it goes,
 * until the very top (at height `top`) has turned through `angle`. Returns where the top ends up and the way it points.
 */
function bend(pos, rest, y0, top, angle, dir, power = 1.5) {
  const N = 40, span = Math.max(top - y0, 1e-4), ds = span / N, cu = [0], cy = [0];
  for (let i = 1; i <= N; i++) { const phi = angle * Math.pow(((i - 0.5) * ds) / span, power); cu[i] = cu[i - 1] + Math.sin(phi) * ds; cy[i] = cy[i - 1] + Math.cos(phi) * ds; }
  for (let i = 0; i < pos.count; i++) {
    const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
    if (y <= y0) { pos.setXYZ(i, x, y, z); continue; }
    const s = Math.min(y - y0, span), t = s / ds, j = Math.min(N - 1, Math.floor(t)), fr = t - j;
    const phi = angle * Math.pow(s / span, power), over = y - y0 - s;
    const u = x * dir.x + z * dir.y, w = -x * dir.y + z * dir.x;
    const nu = cu[j] + (cu[j + 1] - cu[j]) * fr + u * Math.cos(phi) + over * Math.sin(phi);
    const ny = y0 + cy[j] + (cy[j + 1] - cy[j]) * fr - u * Math.sin(phi) + over * Math.cos(phi);
    pos.setXYZ(i, nu * dir.x - w * dir.y, ny, nu * dir.y + w * dir.x);
  }
  pos.needsUpdate = true;
  return { at: new Vector3(cu[N] * dir.x, y0 + cy[N], cu[N] * dir.y), way: new Vector3(Math.sin(angle) * dir.x, Math.cos(angle), Math.sin(angle) * dir.y) };
}

// ---------- Flat shapes ----------

/** A heart about one across with its point at the bottom, turned by `turn`. `lift` moves it up first (half lifts the point to the middle, for a clover leaf). */
function heartShape(turn = 0, size = 1, lift = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), shape = new Shape();
  const P = [[0, -0.5], [-0.95, 0.1], [-0.5, 0.85], [0, 0.28], [0.5, 0.85], [0.95, 0.1], [0, -0.5]].map(([x, y]) => [(x * c - (y + lift) * s) * size, (x * s + (y + lift) * c) * size]);
  shape.moveTo(...P[0]); shape.bezierCurveTo(...P[1], ...P[2], ...P[3]); shape.bezierCurveTo(...P[4], ...P[5], ...P[6]);
  return shape;
}
/** A plump heart, `width` across. */
function puffyHeart(width) {
  const geo = new ExtrudeGeometry(heartShape(), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.13, bevelSize: 0.1, bevelSegments: 4, curveSegments: 14 }).center(), k = width / 1.25;
  return geo.scale(k, k, k);
}
/** A shamrock about one across: three heart-shaped leaves and a stalk. */
function shamrockGeometry() {
  const stalk = new Shape();
  stalk.moveTo(-0.035, 0); stalk.quadraticCurveTo(0, -0.3, 0.14, -0.6); stalk.lineTo(0.2, -0.56); stalk.quadraticCurveTo(0.07, -0.3, 0.035, 0);
  return new ShapeGeometry([0, 2.094, -2.094].map(turn => heartShape(turn, 0.5, 0.5)).concat(stalk), 10).translate(0, 0.06, 0);
}
/** A maple leaf as it grows on the tree, about one tall (not the eleven-point leaf of the flag, which is a protected mark). */
function mapleShape() {
  const half = [[0.03, -0.6], [0.03, -0.34], [0.2, -0.38], [0.4, -0.3], [0.33, -0.2], [0.62, -0.02], [0.52, 0.04], [0.74, 0.2], [0.56, 0.24], [0.6, 0.4], [0.4, 0.3], [0.22, 0.2], [0.3, 0.52], [0.17, 0.46], [0.2, 0.7], [0.09, 0.64]];
  const shape = new Shape();
  shape.moveTo(...half[0]);
  for (const p of half.slice(1)) shape.lineTo(...p);
  shape.lineTo(0, 0.9);
  for (const [x, y] of half.slice().reverse()) shape.lineTo(-x, y);
  return shape;
}
/** A plain pointed leaf, one long. */
function leafShape() {
  const s = new Shape();
  s.moveTo(0, -0.5); s.quadraticCurveTo(0.42, -0.05, 0, 0.5); s.quadraticCurveTo(-0.42, -0.05, 0, -0.5);
  return s;
}
/** A bat's wing, one long, out along x from where it joins the body. */
function wingShape() {
  const s = new Shape();
  s.moveTo(0, 0.1); s.lineTo(0.42, 0.34); s.lineTo(1, 0.1);
  s.quadraticCurveTo(0.8, 0.14, 0.7, -0.08); s.quadraticCurveTo(0.5, 0.1, 0.38, -0.14); s.quadraticCurveTo(0.2, 0.04, 0, -0.12);
  return s;
}

// ---------- Measuring the helmet ----------

/**
 * Measures the fighter's helmet where it stands (in its rest pose, facing `forward`). Everything is in metres from the head
 * bone, x to the fighter's left, y up, z the way the fighter faces: the top, the level a hat band sits at (`band`, the
 * highest place the helmet is nearly as wide as it gets), the helmet's outline there (an ellipse: cx, cz, rx, rz) and how
 * the helmet narrows above it (`dome`, one number per centimetre: the share of that outline the helmet still fills).
 */
function measure(model, head, hip, unit, forward) {
  model.updateMatrixWorld(true);
  const f = forward.clone().setY(0).normalize(), left = new Vector3().crossVectors(UP, f);
  const gather = (bone, least) => {
    const origin = bone.getWorldPosition(new Vector3()), pts = [], p = new Vector3();
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const at = mesh.skeleton.bones.indexOf(bone), g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (at < 0 || !si || !sw) return;
      const count = g.attributes.position.count, stride = Math.max(1, Math.floor(count / 150000));
      for (let v = 0; v < count; v += stride) {
        let w = 0;
        for (let c = 0; c < 4; c++) if (si.getComponent(v, c) === at) w += sw.getComponent(v, c);
        if (w < least) continue;
        mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld).sub(origin);
        pts.push(p.dot(left) / unit, p.y / unit, p.dot(f) / unit);
      }
    });
    return { origin, pts };
  };
  const { origin, pts } = gather(head, 0.6);
  if (pts.length < 900) return null;
  let top = -Infinity, low = Infinity;
  for (let i = 1; i < pts.length; i += 3) { top = Math.max(top, pts[i]); low = Math.min(low, pts[i]); }
  const STEP = 0.01, n = Math.min(36, Math.ceil((top - low) / STEP));
  const slabs = Array.from({ length: n }, () => ({ x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }));
  for (let i = 0; i < pts.length; i += 3) {
    const s = slabs[Math.floor((top - pts[i + 1]) / STEP)];
    if (!s) continue;
    s.x0 = Math.min(s.x0, pts[i]); s.x1 = Math.max(s.x1, pts[i]); s.z0 = Math.min(s.z0, pts[i + 2]); s.z1 = Math.max(s.z1, pts[i + 2]);
  }
  const wide = s => (s.x1 > s.x0 ? (s.x1 - s.x0) / 2 : 0);
  // The skull of the helmet is the upper part; below that come the visor, the cheeks and the collar, which a hat does not go round.
  const skull = Math.max(6, Math.min(n - 1, Math.round(clamp((top - low) * 0.55, 0.1, 0.2) / STEP)));
  let most = 0;
  for (let i = 0; i <= skull; i++) most = Math.max(most, wide(slabs[i]));
  let at = skull;
  for (let i = 1; i <= skull; i++) if (wide(slabs[i]) >= most * 0.95) { at = i; break; }
  at = Math.min(n - 1, Math.max(at, 5));
  const b = slabs[at], above = slabs[Math.max(1, at - 3)];
  // Front to back the helmet is measured from its back and from the middle of the dome just above, so a visor that
  // sticks out in front at this level does not push the hat forward.
  const mid = (above.z0 + above.z1) / 2, back = mid - b.z0, front = Math.min(b.z1 - mid, back * 1.12);
  const fit = {
    origin, left, up: UP.clone(), forward: f, unit, top, low, band: top - (at + 0.5) * STEP,
    cx: (b.x0 + b.x1) / 2, rx: (b.x1 - b.x0) / 2, cz: (b.z0 + mid + front) / 2, rz: (mid + front - b.z0) / 2, dome: []
  };
  fit.r = (fit.rx + fit.rz) / 2;
  const dome = new Array(at + 1).fill(0);
  for (let i = 0; i < pts.length; i += 3) {
    const j = Math.floor((top - pts[i + 1]) / STEP);
    if (j < 0 || j > at) continue;
    dome[j] = Math.max(dome[j], Math.hypot((pts[i] - fit.cx) / fit.rx, (pts[i + 2] - fit.cz) / fit.rz));
  }
  // dome[0] is the centimetre just above the band, the last one the very top.
  fit.dome = dome.reverse().map(v => Math.min(v, 1.1));
  fit.rise = top - fit.band;
  /** The front of the helmet at a height, a little to one side of the middle (x): how far forward it reaches. */
  fit.front = (y, x = fit.cx, half = 0.014) => {
    let z = -Infinity;
    for (let i = 0; i < pts.length; i += 3) if (Math.abs(pts[i + 1] - y) < 0.012 && Math.abs(pts[i] - x) < half) z = Math.max(z, pts[i + 2]);
    return Number.isFinite(z) ? z : fit.cz + fit.rz;
  };
  /** The side of the helmet at a height: how far out it reaches to the left (1) or the right (-1). */
  fit.side = (y, s) => {
    const j = clamp(Math.floor((top - y) / STEP), 0, n - 1), slab = slabs[j];
    return Number.isFinite(slab.x0) ? (s > 0 ? slab.x1 : slab.x0) : fit.cx;
  };
  if (hip) {
    // The small of the back, for a tail: whatever of the armour is rearmost just below the hips, on any bone.
    const origin = hip.getWorldPosition(new Vector3()), p = new Vector3();
    let z = Infinity;
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const count = mesh.geometry.attributes.position.count, stride = Math.max(1, Math.floor(count / 60000));
      for (let v = 0; v < count; v += stride) {
        mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld).sub(origin);
        if (Math.abs(p.dot(left)) < 0.05 * unit && Math.abs(p.y + 0.02 * unit) < 0.05 * unit) z = Math.min(z, p.dot(f) / unit);
      }
    });
    if (Number.isFinite(z)) fit.tail = { origin, z };
  }
  return fit;
}

/** A place to hang things on a bone: metres, x to the fighter's left, y up, z forward, starting at `origin` (a world point). */
function holderOn(bone, fit, origin) {
  const g = new Group();
  const m = new Matrix4().makeBasis(fit.left, fit.up, fit.forward).scale(new Vector3(fit.unit, fit.unit, fit.unit)).setPosition(origin);
  g.matrix.copy(bone.matrixWorld).invert().multiply(m);
  g.matrix.decompose(g.position, g.quaternion, g.scale);
  bone.add(g);
  return g;
}

/**
 * Something that swings on the fighter: follows the head a moment late. `read()` gives the place it hangs from (world),
 * the answer is how far it lags to the side and to the front (in the wearer's own directions), settling back to nothing.
 */
function swing(holder, { stiff = 13, damp = 0.22, give = 0.03, most = 0.5 } = {}) {
  const was = new Vector3(), vel = new Vector3(), now = new Vector3(), acc = new Vector3(), q = new Quaternion();
  const lag = new Vector2(), rate = new Vector2();
  let started = false;
  return {
    lag,
    update(dt) {
      if (dt <= 0) return;
      holder.updateWorldMatrix(true, false);
      holder.getWorldPosition(now);
      if (!started) { was.copy(now); started = true; }
      const v = now.clone().sub(was).divideScalar(dt);
      was.copy(now);
      // In metres a second, a second, whatever the scene's own units are.
      acc.copy(v).sub(vel).divideScalar(dt * (holder.matrixWorld.getMaxScaleOnAxis() || 1)); vel.copy(v);
      if (acc.lengthSq() > 3600) acc.setLength(60);
      // The pull, seen from the wearer: x to the left, z to the front.
      acc.applyQuaternion(holder.getWorldQuaternion(q).invert());
      const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        rate.x += (-stiff * stiff * lag.x - 2 * damp * stiff * rate.x - give * acc.x * stiff) * h;
        rate.y += (-stiff * stiff * lag.y - 2 * damp * stiff * rate.y - give * acc.z * stiff) * h;
        lag.x = clamp(lag.x + rate.x * h, -most, most); lag.y = clamp(lag.y + rate.y * h, -most, most);
      }
    }
  };
}

// ---------- Things to wear ----------

/** A cap that fits the helmet at the band and goes on up over it: `shape(y)` is how wide it wants to be (1 is the band). */
function capProfile(fit, height, shape, clear = 0.07) {
  const pts = [], STEP = 0.0125, wide = capWidth(fit, shape, clear);
  for (let y = -0.012; y < height + 1e-6; y += STEP) pts.push(new Vector2(wide(y), y));
  return pts;
}
/** How wide (metres) such a cap is at a height above the band: what it wants to be, or what clears the helmet, whichever is more. */
function capWidth(fit, shape, clear = 0.07) {
  return y => {
    const j = Math.floor(y / 0.01), helmet = y < 0 ? 1 : j < fit.dome.length ? Math.max(fit.dome[j], fit.dome[Math.min(j + 1, fit.dome.length - 1)]) + clear : 0;
    return Math.max(shape(Math.max(y, 0)), helmet) * fit.r;
  };
}
/** A holder at the hat band, drawn out to the helmet's own outline there (a helmet is longer front to back than it is wide). */
function atBand(fit) {
  const g = new Group();
  g.position.set(fit.cx, fit.band, fit.cz);
  g.scale.set(fit.rx / fit.r, 1, fit.rz / fit.r);
  return g;
}
/** A hat brim: a ring from `inner` to `outer` (metres). `lift(x, z, t)` raises each place on it (t is 0 at the crown, 1 at the edge). */
function brim(inner, outer, lift, thick = 0.006) {
  const N = 10, pts = [];
  for (let i = 0; i <= N; i++) pts.push(new Vector2(inner + (outer - inner) * (i / N), thick / 2));
  pts.push(new Vector2(outer + thick * 0.5, 0));
  for (let i = N; i >= 0; i--) pts.push(new Vector2(inner + (outer - inner) * (i / N), -thick / 2));
  // The join of the shape goes to the back, where it is not looked at.
  const geo = new LatheGeometry(pts, 48).rotateY(Math.PI), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, pos.getY(i) + lift(x, z, clamp((Math.hypot(x, z) - inner) / (outer - inner), 0, 1))); }
  geo.computeVertexNormals();
  return geo;
}
/** A band round a hat from one height to another, lying on the hat (`wide(y)` is the hat's own width there). */
function hatBand(wide, y0, y1, material, out = 0.003) {
  const pts = [];
  for (let i = 0; i <= 4; i++) { const y = y0 + (y1 - y0) * (i / 4); pts.push(new Vector2(wide(y) + out, y)); }
  return new Mesh(new LatheGeometry(pts, 40), material);
}
/** A band over the helmet from one side to the other, following the helmet: what ears or boppers stand on. */
function overBand(fit, material) {
  const levels = [], pieces = [];
  for (let y = fit.band + 0.012; y < fit.top - 0.004; y += 0.012) levels.push(y);
  const path = [...levels.map(y => new Vector3(fit.side(y, 1) + 0.006, y, fit.cz)), new Vector3(fit.cx, fit.top + 0.005, fit.cz), ...levels.reverse().map(y => new Vector3(fit.side(y, -1) - 0.006, y, fit.cz))];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], piece = new Mesh(new CylinderGeometry(0.008, 0.008, a.distanceTo(b) + 0.006, 8), material);
    piece.position.copy(a).add(b).multiplyScalar(0.5);
    piece.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    pieces.push(piece);
  }
  return pieces;
}

function santaHat(fit) {
  const g = new Group(), H = Math.max(0.43, fit.rise + 0.3), flare = 1.045;
  g.position.set(fit.cx, fit.band, fit.cz);
  g.scale.set(fit.rx / fit.r, 1, fit.rz / fit.r);
  const profile = capProfile(fit, H, y => (y < 0.02 ? flare : Math.max(0.05, flare * Math.pow(1 - (y - 0.02) / (H - 0.02), 1.2))));
  profile.push(new Vector2(0, H + 0.004));
  const cone = new LatheGeometry(profile, 30);
  const hat = new Mesh(cone, cloth(0xb80f1a));
  const rest = Float32Array.from(cone.attributes.position.array);
  const band = new Mesh(fluff(new TorusGeometry(fit.r * 1.06, 0.027, 12, 44).rotateX(Math.PI / 2), 0.012, 3), cloth(0xf6f1e7, { roughness: 1 }));
  band.position.y = 0.012;
  const pom = new Mesh(fluff(new IcosahedronGeometry(0.04, 3), 0.014, 5), cloth(0xf6f1e7, { roughness: 1 }));
  g.add(hat, band, pom);
  // The top flops over to the wearer's right (so it shows from the front, where the page first looks from) and swings
  // when the head moves.
  const y0 = Math.max(fit.rise + 0.012, H * 0.3), droop = new Vector2(-0.98, 0.2).multiplyScalar(2.75), sway = swing(g, { stiff: 11, damp: 0.2, give: 0.12, most: 0.7 });
  const lay = () => {
    const a = droop.clone().add(sway.lag), angle = a.length(), tip = bend(cone.attributes.position, rest, y0, H, angle, a.divideScalar(angle || 1), 0.9);
    cone.computeVertexNormals();
    pom.position.copy(tip.at).addScaledVector(tip.way, 0.022);
  };
  lay();
  return { object: g, update(dt) { sway.update(dt); if (sway.lag.lengthSq() > 1e-7 || dt === 0) lay(); } };
}

function bunny(fit, tailOn) {
  const g = new Group(), parts = [], white = cloth(0xf7f4ee, { roughness: 1 }), pink = cloth(0xf3a6ba, { roughness: 0.85 });
  g.add(...overBand(fit, white));
  // Two ears, the right one with its top folded forward.
  for (const s of [1, -1]) {
    const y = fit.band + fit.rise * 0.62, root = new Vector3(fit.side(y, s) * 0.62 + fit.cx * 0.38, y + (fit.top - y) * 0.45, fit.cz);
    const ear = new Group(), L = 0.215;
    ear.position.copy(root);
    const outer = new SphereGeometry(1, 22, 16).scale(0.034, L / 2, 0.013).translate(0, L / 2 - 0.012, 0);
    const inner = new SphereGeometry(1, 18, 12).scale(0.02, L * 0.39, 0.006).translate(0, L / 2 - 0.004, 0.0095);
    if (s < 0) for (const geo of [outer, inner]) { bend(geo.attributes.position, Float32Array.from(geo.attributes.position.array), L * 0.48, L, 2.0, new Vector2(-0.8, 0.6), 1.1); geo.computeVertexNormals(); }
    ear.add(new Mesh(fluff(outer, 0.004, 11 + s), white), new Mesh(inner, pink));
    ear.rotation.z = -s * 0.2;
    g.add(ear);
    const sway = swing(ear, { stiff: 15, damp: 0.16, give: 0.09, most: 0.45 }), lean = -s * 0.2;
    parts.push(dt => { sway.update(dt); ear.rotation.set(-sway.lag.y, 0, lean + sway.lag.x); });
  }
  // A pink nose, two cheeks and three whiskers a side on the front of the helmet.
  const yN = clamp(0.078, fit.low + 0.05, fit.band - 0.03), zN = fit.front(yN);
  const nose = new Mesh(new SphereGeometry(0.017, 16, 12).scale(1.15, 0.85, 0.8), pink);
  nose.position.set(fit.cx, yN + 0.012, zN + 0.008);
  g.add(nose);
  const hair = new MeshBasicMaterial({ color: 0xfffaf0 });
  for (const s of [1, -1]) {
    const x = fit.cx + s * 0.03, z = fit.front(yN - 0.012, x), cheek = new Mesh(fluff(new IcosahedronGeometry(0.024, 2).scale(1.1, 0.9, 0.7), 0.004, 20 + s), white);
    cheek.position.set(x, yN - 0.014, z + 0.004);
    g.add(cheek);
    for (const tilt of [0.34, 0.02, -0.3]) {
      const way = new Vector3(s * Math.cos(tilt) * 0.93, Math.sin(tilt), 0.36).normalize(), len = 0.125;
      const w = new Mesh(new CylinderGeometry(0.0016, 0.0034, len, 6), hair);
      w.position.copy(cheek.position).addScaledVector(way, len / 2 + 0.012);
      w.quaternion.setFromUnitVectors(UP, way);
      g.add(w);
    }
  }
  let tail = null;
  if (fit.tail && tailOn) {
    tail = tailOn(fit.tail.origin);
    const puff = new Mesh(fluff(new IcosahedronGeometry(0.062, 3), 0.02, 31), white);
    puff.position.set(0, -0.02, fit.tail.z - 0.03);
    tail.add(puff);
  }
  return { object: g, extra: tail, update(dt) { for (const p of parts) p(dt); } };
}

/** Foil with bright stripes that go round and up, for a party hat. It joins up with itself round the hat. */
function stripedFoil() {
  const W = 256, H = 256, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), img = x.createImageData(W, H), d = img.data;
  const inks = [[246, 198, 70], [118, 48, 190], [246, 198, 70], [232, 74, 36]];
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const s = ((px / W) * 4 + (py / H) * 3) % 4, k = Math.floor(s), e = s - k, ink = e < 0.07 || e > 0.93 ? [255, 246, 224] : inks[k], i = (py * W + px) * 4;
    d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2]; d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.wrapS = RepeatWrapping;
  return t;
}

/** A striped cone perched on the dome of the helmet, a tinsel frill round its rim and a spray of tinsel out of the top. */
function partyHat(fit) {
  const g = new Group(), WIDE = 0.64, TALL = 0.25, CLEAR = 0.06;
  g.position.set(fit.cx, fit.band, fit.cz);
  g.scale.set(fit.rx / fit.r, 1, fit.rz / fit.r);
  // Its rim sits a little below where the helmet has narrowed to the width of the hat (so it is pressed on, not balanced
  // on top), or on the very top of a helmet that never narrows that far.
  let at = fit.dome.findIndex(v => v + CLEAR <= WIDE);
  if (at < 0) at = fit.dome.length;
  const y0 = Math.max(0, at * 0.01 - 0.02), top = y0 + TALL, pts = [];
  const helmet = y => { const j = Math.max(0, Math.floor(y / 0.01)); return j < fit.dome.length ? Math.max(fit.dome[j], fit.dome[Math.min(j + 1, fit.dome.length - 1)]) + CLEAR : 0; };
  for (let y = y0 - 0.008; y < top + 1e-6; y += 0.0125) pts.push(new Vector2(Math.max(WIDE * (1 - (Math.max(y, y0) - y0) / TALL), helmet(y), 0.03) * fit.r, y));
  pts.push(new Vector2(0.0005, top + 0.003));
  const foil = new MeshStandardMaterial({ map: stripedFoil(), roughness: 0.36, metalness: 0.45 });
  const tinsel = [new MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.3, metalness: 0.85 }), new MeshStandardMaterial({ color: 0xf6c646, roughness: 0.3, metalness: 0.85 })];
  const frill = new Mesh(fluff(new TorusGeometry(pts[0].x + 0.004, 0.013, 10, 44).rotateX(Math.PI / 2), 0.009, 17), tinsel[0]);
  frill.position.y = y0 - 0.004;
  // A floor inside the rim, so that from below the hat is not seen to be hollow round a narrow helmet.
  const floor = new Mesh(new CircleGeometry(pts[0].x, 36).rotateX(Math.PI / 2), cloth(0x8a6a1c));
  floor.position.y = y0 - 0.006;
  g.add(new Mesh(new LatheGeometry(pts, 36), foil), frill, floor);
  // The spray: thin strands fanning out of the point, which nod when the head moves.
  const spray = new Group(), rnd = stream(1231);
  spray.position.y = top - 0.004;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rnd() * 0.3, out = 0.35 + rnd() * 0.75, len = 0.06 + rnd() * 0.045;
    const way = new Vector3(Math.cos(a) * out, 1, Math.sin(a) * out).normalize(), strand = new Mesh(new CylinderGeometry(0.0022, 0.0028, len, 5), tinsel[i % 2]);
    strand.position.copy(way).multiplyScalar(len / 2);
    strand.quaternion.setFromUnitVectors(UP, way);
    spray.add(strand);
  }
  g.add(spray);
  const sway = swing(spray, { stiff: 16, damp: 0.14, give: 0.1, most: 0.6 });
  return { object: g, update(dt) { sway.update(dt); spray.rotation.set(-sway.lag.y, 0, sway.lag.x); } };
}

/** A coil of wire standing up from where it is fixed. */
class Coil extends Curve {
  constructor(radius, height, turns) { super(); this.radius = radius; this.height = height; this.turns = turns; }
  getPoint(t, target = new Vector3()) { const a = t * this.turns * Math.PI * 2; return target.set(Math.cos(a) * this.radius, t * this.height, Math.sin(a) * this.radius); }
}

/** Heart boppers: a band over the helmet with a heart on a spring either side, which bounce as the head moves. */
function boppers(fit) {
  const g = new Group(), parts = [], red = new MeshStandardMaterial({ color: 0xe0243c, roughness: 0.3, metalness: 0.15 }), wire = metal(0xdfe3ea);
  g.add(...overBand(fit, cloth(0xe0243c)));
  for (const s of [1, -1]) {
    const y = fit.band + fit.rise * 0.62, root = new Vector3(fit.side(y, s) * 0.62 + fit.cx * 0.38, y + (fit.top - y) * 0.45, fit.cz);
    const stalk = new Group(), L = 0.13;
    stalk.position.copy(root);
    stalk.add(new Mesh(new TubeGeometry(new Coil(0.011, L, 6), 90, 0.0028, 6), wire));
    const heart = new Mesh(puffyHeart(0.09), red);
    heart.position.y = L + 0.032;
    stalk.add(heart);
    g.add(stalk);
    const sway = swing(stalk, { stiff: 12, damp: 0.07, give: 0.12, most: 0.55 }), lean = -s * 0.32;
    parts.push(dt => { sway.update(dt); stalk.rotation.set(-sway.lag.y, 0, lean + sway.lag.x); });
  }
  return { object: g, update(dt) { for (const p of parts) p(dt); } };
}

/** A square buckle for the front of a hat band. */
function buckle(z, y, size = 0.02) {
  const b = new Mesh(new TorusGeometry(size, size * 0.24, 6, 4).rotateZ(Math.PI / 4), metal(0xf2c14e));
  b.position.set(0, y, z);
  return b;
}

/** A tall green hat with a buckle on its band and a shamrock tucked in at the side. */
function topHat(fit) {
  const g = atBand(fit), H = fit.rise + 0.1, wide = capWidth(fit, y => 1.045 + 0.1 * (y / H)), profile = capProfile(fit, H, y => 1.045 + 0.1 * (y / H));
  const rTop = profile[profile.length - 1].x;
  profile.push(new Vector2(rTop * 0.97, H + 0.006), new Vector2(0, H + 0.008));
  g.add(new Mesh(new LatheGeometry(profile, 40), cloth(0x1f8a3c)));
  g.add(new Mesh(brim(fit.r * 1.02, fit.r * 1.62, (x, z, t) => 0.014 * t * t), cloth(0x1b7a35)));
  g.add(hatBand(wide, 0.008, 0.046, cloth(0x15171a)), buckle(wide(0.027) + 0.005, 0.027));
  const leaf = new Mesh(shamrockGeometry().scale(0.075, 0.075, 0.075), new MeshStandardMaterial({ color: 0x57c96c, roughness: 0.7, side: DoubleSide }));
  const a = 0.95, out = wide(0.075) + 0.004;
  leaf.position.set(Math.sin(a) * out, 0.085, Math.cos(a) * out);
  leaf.rotation.set(0.12, a, -0.3, "YXZ");
  g.add(leaf);
  return { object: g };
}

/** A gold crown round the helmet: tall and short points by turns, a pearl on each tall one, jewels round the band. */
function crown(fit) {
  const g = atBand(fit), gold = metal(0xf2c14e, { roughness: 0.25, metalness: 1 }), R = fit.r * 1.07, LOW = -0.008, HIGH = 0.036;
  g.add(new Mesh(new LatheGeometry([new Vector2(R - 0.004, LOW), new Vector2(R, LOW), new Vector2(R, HIGH), new Vector2(R - 0.004, HIGH), new Vector2(R - 0.004, LOW)], 48), gold));
  for (const y of [LOW + 0.003, HIGH - 0.002]) { const rim = new Mesh(new TorusGeometry(R, 0.0048, 8, 48).rotateX(Math.PI / 2), gold); rim.position.y = y; g.add(rim); }
  const point = h => {
    const s = new Shape();
    s.moveTo(-0.017, 0); s.quadraticCurveTo(-0.024, h * 0.55, 0, h); s.quadraticCurveTo(0.024, h * 0.55, 0.017, 0);
    return new ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.0025);
  };
  const tall = point(0.075), short = point(0.04), pearl = new SphereGeometry(0.0085, 12, 10), stone = new SphereGeometry(0.008, 12, 10).scale(1, 1, 0.6);
  const white = new MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.25, metalness: 0.1 });
  const gems = [0xc8102e, 0x1f4fd8, 0x12a150].map(c => new MeshStandardMaterial({ color: c, roughness: 0.15, metalness: 0.2, emissive: c, emissiveIntensity: 0.3 }));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, high = i % 2 === 0, plate = new Mesh(high ? tall : short, gold), sx = Math.sin(a), cz = Math.cos(a);
    plate.position.set(sx * (R - 0.002), HIGH - 0.003, cz * (R - 0.002));
    plate.rotation.set(0.16, a, 0, "YXZ");
    g.add(plate);
    if (!high) continue;
    const top = new Mesh(pearl, white);
    top.position.set(sx * (R + 0.011), HIGH + 0.079, cz * (R + 0.011));
    const gem = new Mesh(stone, gems[(i / 2) % 3]);
    gem.position.set(sx * (R + 0.001), (LOW + HIGH) / 2, cz * (R + 0.001));
    gem.rotation.y = a;
    g.add(top, gem);
  }
  return { object: g };
}

/** Three tall feathers, red, white and red, in a gold holder on top of the helmet. They lean back and nod as the head moves. */
function plume(fit) {
  const g = new Group(), parts = [], root = new Vector3(fit.cx, fit.top - 0.014, fit.cz - fit.rz * 0.15);
  const holder = new Mesh(new CylinderGeometry(0.013, 0.019, 0.045, 12), metal(0xf2c14e));
  holder.position.copy(root).y += 0.012;
  g.add(holder);
  for (const [fan, L, color, seed, back] of [[0, 0.36, 0xf7f4ee, 41, 0], [0.44, 0.31, 0xd8232f, 42, 0.014], [-0.44, 0.31, 0xd8232f, 43, 0.014]]) {
    const geo = new SphereGeometry(1, 20, 96), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // 0 at the quill end, 1 at the tip; the feather is widest about two fifths of the way up. Its edges are cut into
      // barbs and curl back a little, the way an ostrich feather's do.
      const u = (pos.getY(i) + 1) / 2, across = pos.getX(i), edge = Math.abs(across) ** 3, wide = 0.052 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.6) + 0.004;
      pos.setXYZ(i, across * wide * (1 + 0.13 * edge * Math.sin(u * 150 + seed)), u * L, pos.getZ(i) * 0.012 - 0.022 * across * across - back);
    }
    fluff(geo, 0.005, seed);
    bend(pos, Float32Array.from(pos.array), L * 0.25, L, 1.5, new Vector2(0, -1), 1.4);
    geo.computeVertexNormals();
    const pivot = new Group(), lean = -0.22;
    pivot.position.copy(root).y += 0.02;
    pivot.add(new Mesh(geo, cloth(color, { roughness: 1, side: DoubleSide })));
    g.add(pivot);
    const sway = swing(pivot, { stiff: 9, damp: 0.16, give: 0.1, most: 0.5 });
    const lay = () => pivot.rotation.set(lean - sway.lag.y, 0, fan + sway.lag.x);
    lay();
    parts.push(dt => { sway.update(dt); lay(); });
  }
  return { object: g, update(dt) { for (const p of parts) p(dt); } };
}

/** A cowboy hat: a creased crown, a wide brim rolled up at the sides, and a band with a silver buckle. */
function cowboyHat(fit) {
  const g = atBand(fit), H = fit.rise + 0.07, felt = cloth(0xb5895a), wide = capWidth(fit, y => 1.06 - 0.12 * (y / H)), pts = [];
  for (let y = -0.012; y < H + 1e-6; y += 0.0125) pts.push(new Vector2(wide(y), y));
  const rTop = pts[pts.length - 1].x;
  for (const [k, up] of [[0.93, 0.012], [0.75, 0.02], [0.45, 0.025], [0, 0.027]]) pts.push(new Vector2(rTop * k, H + up));
  // The join of the shape goes to the back, where it is not looked at.
  const top = new LatheGeometry(pts, 44).rotateY(Math.PI), pos = top.attributes.position;
  // The crease: a dip along the top from front to back, a little deeper at the front.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), high = smooth((y - H * 0.6) / (H * 0.4));
    if (high > 0) pos.setY(i, y - high * 0.034 * Math.exp(-((x / (rTop * 0.42)) ** 2)) * (0.75 + 0.25 * z / rTop));
  }
  top.computeVertexNormals();
  const OUT = fit.r * 2;
  g.add(new Mesh(top, felt), new Mesh(brim(fit.r * 1.03, OUT, (x, z, t) => (0.085 * Math.pow(Math.abs(x) / OUT, 2.2) - 0.02 * (z / OUT) ** 2) * t), felt));
  g.add(hatBand(wide, 0.006, 0.03, cloth(0x4a2c17)));
  const disc = new Mesh(new CylinderGeometry(0.012, 0.012, 0.004, 14).rotateX(Math.PI / 2), metal(0xd9dde3)), a = 0.5, out = wide(0.018) + 0.004;
  disc.position.set(Math.sin(a) * out, 0.018, Math.cos(a) * out);
  disc.rotation.y = a;
  g.add(disc);
  return { object: g };
}

const AUTUMN = [0xe2711d, 0xb5341f, 0xf2b632, 0x8a4b1c, 0xd9531e, 0xc9a227];

/** A wreath of autumn leaves round the helmet, with a few red berries in it. */
function leafCrown(fit) {
  const g = new Group(), rnd = stream(1014), shapes = [new ShapeGeometry(leafShape(), 8), new ShapeGeometry(mapleShape())];
  const inks = AUTUMN.map(c => new MeshStandardMaterial({ color: c, roughness: 0.8, side: DoubleSide }));
  const twig = atBand(fit);
  twig.add(new Mesh(new TorusGeometry(fit.r * 1.035, 0.006, 8, 48).rotateX(Math.PI / 2), cloth(0x5a3a1c)));
  twig.position.y += 0.014;
  g.add(twig);
  const x = new Vector3(), y = new Vector3(), n = new Vector3(), m = new Matrix4(), N = 30;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + rnd() * 0.08, out = 1.05 + rnd() * 0.03, size = 0.075 + rnd() * 0.03, up = 0.45 + rnd() * 0.75, way = i % 2 ? 1 : -1;
    const leaf = new Mesh(shapes[i % 3 === 2 ? 1 : 0], inks[Math.floor(rnd() * inks.length)]);
    // The leaf lies against the helmet, its length along the wreath and up, its tip standing a little clear.
    n.set(Math.sin(a) / fit.rx, 0, Math.cos(a) / fit.rz).normalize();
    y.set(Math.cos(a) * way * Math.cos(up), Math.sin(up), -Math.sin(a) * way * Math.cos(up)).addScaledVector(n, 0.3).normalize();
    x.crossVectors(y, n).normalize(); n.crossVectors(x, y);
    leaf.quaternion.setFromRotationMatrix(m.makeBasis(x, y, n));
    leaf.scale.setScalar(size);
    leaf.position.set(fit.cx + fit.rx * out * Math.sin(a), fit.band + 0.008 + rnd() * 0.02, fit.cz + fit.rz * out * Math.cos(a)).addScaledVector(y, size * 0.42);
    g.add(leaf);
  }
  const berry = new SphereGeometry(0.0095, 10, 8), red = new MeshStandardMaterial({ color: 0xc21f2b, roughness: 0.35 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rnd() * 0.5, b = new Mesh(berry, red);
    b.position.set(fit.cx + fit.rx * 1.09 * Math.sin(a), fit.band + 0.012 + rnd() * 0.012, fit.cz + fit.rz * 1.09 * Math.cos(a));
    g.add(b);
  }
  return { object: g };
}

/** A witch's hat: a wide wavy brim, a tall point that leans over, and an orange band with a buckle. It is violet, not black, so it shows against a dark page. */
function witchHat(fit) {
  const g = atBand(fit), H = Math.max(0.44, fit.rise + 0.32), felt = cloth(0x53308f), shape = y => Math.max(0.035, 1.06 * Math.pow(1 - y / H, 1.1)), wide = capWidth(fit, shape);
  const profile = capProfile(fit, H, shape);
  profile.push(new Vector2(0, H + 0.006));
  const cone = new LatheGeometry(profile, 36), rest = Float32Array.from(cone.attributes.position.array), OUT = fit.r * 2.05;
  g.add(new Mesh(cone, felt), new Mesh(brim(fit.r * 1.03, OUT, (x, z, t) => -0.035 * t * t + 0.014 * t * Math.sin(Math.atan2(x, z) * 3 + 0.6)), cloth(0x4a2a82)));
  g.add(hatBand(wide, 0.008, 0.05, cloth(0xf07a1c)), buckle(wide(0.029) + 0.005, 0.029, 0.022));
  // The point leans over to the wearer's left and back, and gives a little when the head moves.
  const y0 = Math.max(fit.rise + 0.03, H * 0.42), lean = new Vector2(0.75, -0.66).multiplyScalar(1.15), sway = swing(g, { stiff: 14, damp: 0.25, give: 0.05, most: 0.3 });
  const lay = () => { const a = lean.clone().add(sway.lag), angle = a.length(); bend(cone.attributes.position, rest, y0, H, angle, a.divideScalar(angle || 1), 1.3); cone.computeVertexNormals(); };
  lay();
  return { object: g, update(dt) { sway.update(dt); if (sway.lag.lengthSq() > 1e-7 || dt === 0) lay(); } };
}

const WEAR = { christmas: santaHat, newyear: partyHat, easter: bunny, valentines: boppers, stpatricks: topHat, victoria: crown, canada: plume, heritage: cowboyHat, thanksgiving: leafCrown, halloween: witchHat };

/**
 * Puts a look on a fighter. Call it while the fighter stands in its rest pose; `forward` is the way it faces and `unit`
 * how many of the scene's units make a metre. Returns null when the fighter has no head bone or the look has nothing to wear.
 */
export function dress(model, look, { unit = 1, forward = new Vector3(0, 0, 1) } = {}) {
  const make = look && WEAR[look.id], head = model.getObjectByName("Head");
  if (!make || !head) return null;
  const hip = model.getObjectByName("Pelvis") || model.getObjectByName("Hip") || null;
  const fit = measure(model, head, hip, unit, forward);
  if (!fit) return null;
  const holder = holderOn(head, fit, fit.origin);
  const worn = make(fit, origin => holderOn(hip, fit, origin));
  holder.add(worn.object);
  const roots = [holder, worn.extra].filter(Boolean);
  for (const r of roots) r.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  return {
    info: fit,
    update(dt) { if (holder.visible && worn.update) worn.update(dt); },
    show(yes) { for (const r of roots) r.visible = yes; },
    dispose() { for (const r of roots) { r.removeFromParent(); r.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); } }
  };
}

// ---------- In the air and on the floor ----------

function softDot() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,0.85)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** Snow: flakes drifting down round the fighter, and a dusting on the floor. Lengths in metres, `unit` scene units to a metre. */
function snow(scene, { unit, radius, height, lite, still, camera }) {
  const root = new Group(), dot = softDot(), rnd = stream(2412), layers = [];
  root.scale.setScalar(unit);
  // A point's size is its width on screen from one unit away with a right-angle lens: a narrow lens needs it larger.
  const lens = 1 / Math.tan(((camera ? camera.fov : 32) * Math.PI) / 360);
  for (const [share, size, fall] of still ? [] : [[0.5, 0.02, 0.42], [0.35, 0.032, 0.55], [0.15, 0.046, 0.7]]) {
    const count = Math.round((lite ? 300 : 560) * share * (radius / 2.4) ** 2), at = new Float32Array(count * 3), how = [];
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
      at[i * 3] = Math.cos(a) * r; at[i * 3 + 1] = rnd() * height; at[i * 3 + 2] = Math.sin(a) * r;
      how.push({ fall: fall * (0.75 + rnd() * 0.5), drift: 0.06 + rnd() * 0.14, pace: 0.5 + rnd() * 0.9, phase: rnd() * 6.28 });
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(at, 3));
    const flakes = new Points(geo, new PointsMaterial({ map: dot, size: size * lens * unit, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0.92, color: 0xffffff, toneMapped: false }));
    flakes.frustumCulled = false;
    root.add(flakes);
    layers.push({ geo, at, how });
  }
  const patch = document.createElement("canvas"); patch.width = patch.height = 128;
  {
    const x = patch.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(0.55, "rgba(246,249,255,0.6)"); g.addColorStop(1, "rgba(240,246,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }
  const ground = new Mesh(new CircleGeometry(radius * 0.8, 48), new MeshBasicMaterial({ map: new CanvasTexture(patch), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.55 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.004; ground.renderOrder = -1;
  root.add(ground);
  scene.add(root);
  let t = 0;
  return {
    object: root,
    update(dt) {
      if (still) return;
      t += dt;
      for (const { geo, at, how } of layers) {
        for (let i = 0; i < how.length; i++) {
          const h = how[i], j = i * 3;
          at[j] += Math.sin(t * h.pace + h.phase) * h.drift * dt; at[j + 2] += Math.cos(t * h.pace * 0.8 + h.phase) * h.drift * dt;
          at[j + 1] -= h.fall * dt;
          if (at[j + 1] < 0) at[j + 1] += height;
        }
        geo.attributes.position.needsUpdate = true;
      }
    }
  };
}

/** Painted eggs on the floor in a ring round the fighter, clear of the feet. */
function eggs(scene, { unit, ring }) {
  const root = new Group(), rnd = stream(328);
  root.scale.setScalar(unit);
  const paints = [[0xf08fb4, 0xfff3d6], [0x6fc3ea, 0xffe066], [0x8fd67f, 0xf47fa6], [0xffd24d, 0x62b8e8], [0xb693e6, 0xfff3d6], [0xff9d5c, 0x8fd67f]].map(pair => pair.map(c => new Color(c)));
  const count = Math.max(6, Math.round(ring[0] * 9));
  for (let i = 0; i < count; i++) {
    const [base, stripe] = paints[i % paints.length], tall = 0.13 + rnd() * 0.04;
    // An egg: a ball drawn out at the top.
    const geo = new SphereGeometry(1, 20, 16), pos = geo.attributes.position, tint = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v), slim = 1 - 0.2 * Math.max(0, y), band = Math.abs(y - 0.1) < 0.16 || Math.abs(y + 0.45) < 0.07 || Math.abs(y - 0.62) < 0.06;
      pos.setXYZ(v, pos.getX(v) * slim * 0.38 * tall, (y * 0.5 + 0.5) * tall, pos.getZ(v) * slim * 0.38 * tall);
      const c = band ? stripe : base;
      tint[v * 3] = c.r; tint[v * 3 + 1] = c.g; tint[v * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new BufferAttribute(tint, 3));
    geo.computeVertexNormals();
    const egg = new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    const a = (i + 0.2 + rnd() * 0.6) * ((Math.PI * 2) / count), r = ring[0] + rnd() * (ring[1] - ring[0]);
    egg.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    // Lying a little over on its side, any way round.
    egg.rotation.set((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5);
    egg.castShadow = true; egg.receiveShadow = true;
    root.add(egg);
  }
  scene.add(root);
  return { object: root, update() {} };
}

/**
 * Fireworks: rockets go up behind the fighter and burst there. Each is aimed at a place in the picture as it is being
 * looked at (to one side of the fighter, a few metres beyond), so they show on a tall phone screen as well as a wide
 * one, and the fighter stays in clear view. One set of points does it all. A spark dims by becoming see-through, not
 * by going dark: the picture has no background of its own, and a dark spark would show as a black mark on the page.
 */
function fireworks(scene, { unit, radius, height, lite, still, camera }) {
  const root = new Group(), rnd = stream(3112), lens = 1 / Math.tan(((camera ? camera.fov : 32) * Math.PI) / 360);
  root.scale.setScalar(unit);
  // Each spark is drawn three times, the second and third a moment behind the first, so it leaves a short streak.
  const SHELLS = lite ? 5 : 7, SPARKS = lite ? 64 : 120, STREAK = 3, TAIL = 8, EACH = SPARKS * STREAK + TAIL, N = SHELLS * EACH;
  const at = new Float32Array(N * 3), tint = new Float32Array(N * 4), geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(at, 3));
  geo.setAttribute("color", new BufferAttribute(tint, 4));
  const sparks = new Points(geo, new PointsMaterial({ map: softDot(), size: 0.04 * lens * unit, sizeAttenuation: true, transparent: true, depthWrite: false, vertexColors: true, blending: AdditiveBlending, toneMapped: false }));
  sparks.frustumCulled = false;
  root.add(sparks);
  scene.add(root);
  const INKS = [0xffd27a, 0xff5a3c, 0x7ad1ff, 0xb98cff, 0x8dffb0, 0xffffff, 0xff8fd0].map(c => new Color(c)), GOLD = new Color(0xffc978);
  const eye = new Vector3(), spot = new Vector3();
  let side = 1;
  const load = (s, wait) => {
    const a = rnd() * Math.PI * 2, r = radius * (0.7 + rnd() * 0.7);
    s.x = Math.cos(a) * r; s.z = Math.sin(a) * r; s.top = height * (0.6 + rnd() * 0.3);
    if (camera) {
      // A place in the picture, left and right by turns and clear of the fighter in the middle of it (who is about as
      // wide as half the picture is high), then out along that line of sight to beyond the fighter.
      camera.updateMatrixWorld();
      camera.getWorldPosition(eye);
      side = -side;
      spot.set(side * Math.min(0.92, (0.5 + rnd() * 0.5) / (camera.aspect || 1)), 0.05 + rnd() * 0.7, 0.5).unproject(camera).sub(eye).normalize();
      spot.multiplyScalar(eye.length() + (1.2 + rnd() * 2.6) * unit).add(eye);
      s.x = spot.x / unit; s.z = spot.z / unit; s.top = Math.max(1.35 + rnd() * 0.4, spot.y / unit);
    }
    s.rise = 0.7 + rnd() * 0.35; s.life = 1.5 + rnd() * 0.7; s.size = 0.5 + rnd() * 0.35; s.age = -wait;
    s.ink = INKS[Math.floor(rnd() * INKS.length)]; s.ink2 = rnd() < 0.4 ? INKS[Math.floor(rnd() * INKS.length)] : s.ink;
    for (let i = 0; i < SPARKS; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), reach = 0.78 + rnd() * 0.3;
      s.dirs[i * 3] = q * Math.cos(th) * reach; s.dirs[i * 3 + 1] = u * reach; s.dirs[i * 3 + 2] = q * Math.sin(th) * reach;
    }
  };
  const shells = Array.from({ length: SHELLS }, () => ({ dirs: new Float32Array(SPARKS * 3), age: -1, rise: 1, life: 1 }));
  const put = (i, x, y, z, ink, b) => { at[i * 3] = x; at[i * 3 + 1] = y; at[i * 3 + 2] = z; tint[i * 4] = ink.r; tint[i * 4 + 1] = ink.g; tint[i * 4 + 2] = ink.b; tint[i * 4 + 3] = b; };
  const hide = i => { tint[i * 4 + 3] = 0; };
  const draw = () => {
    shells.forEach((s, n) => {
      const first = n * EACH, t = s.age, tau = t - s.rise;
      // The rocket on its way up: a bright head and a tail that fades.
      for (let i = 0; i < TAIL; i++) {
        const u = (t - i * 0.035) / s.rise;
        if (t < 0 || t >= s.rise || u < 0) hide(first + SPARKS * STREAK + i);
        else put(first + SPARKS * STREAK + i, s.x, 0.15 + (s.top - 0.15) * (1 - (1 - u) * (1 - u)), s.z, GOLD, (1 - i / TAIL) * 0.7);
      }
      // The burst: out fast, slowing in the air, then sinking and twinkling as it dies.
      for (let i = 0; i < SPARKS; i++) for (let k = 0; k < STREAK; k++) {
        const j = first + i * STREAK + k, was = tau - k * 0.04;
        if (tau < 0 || tau > s.life || was < 0) { hide(j); continue; }
        const out = s.size * (1 - Math.exp(-3.2 * was)), fade = Math.min(1, (1 - tau / s.life) * 1.8), twinkle = tau > s.life * 0.45 ? 0.6 + 0.4 * Math.sin(tau * 38 + i * 1.7) : 1;
        put(j, s.x + s.dirs[i * 3] * out, s.top + s.dirs[i * 3 + 1] * out - 0.16 * was * was, s.z + s.dirs[i * 3 + 2] * out, i % 3 === 0 ? s.ink2 : s.ink, fade * twinkle * (1 - k * 0.3));
      }
    });
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  };
  let steps = 0;
  return {
    object: root,
    update(dt) {
      if (steps < 2) {
        // The first rockets are aimed on the second step, not when the look is put on: only by then has the page given
        // the picture its shape and turned the camera to look at the fighter.
        if (++steps < 2) return;
        shells.forEach((s, n) => load(s, n * 0.45 + rnd() * 0.3));
        // Where nothing is to move, three bursts hang in the sky.
        if (still) { shells.forEach((s, n) => { s.age = n < 3 ? s.rise + s.life * 0.28 : -1; }); draw(); }
      }
      if (still) return;
      for (const s of shells) { s.age += dt; if (s.age > s.rise + s.life) load(s, 0.1 + rnd() * 0.8); }
      draw();
    }
  };
}

/**
 * Pieces adrift in the air round the fighter (not through it): leaves that fall and tumble, or, with `rise`, hearts
 * that float up and sway. One shape drawn many times over, each its own size and colour. Where nothing is to move they hang still.
 */
function adrift(scene, { unit, radius, height, lite, still }, { geometry, material, inks, count, size, seed, rise = false, top = height }) {
  const root = new Group(), rnd = stream(seed), n = Math.round(count * (lite ? 0.65 : 1)), NEAR = 0.5, FAR = Math.min(radius, 1.9), TOP = Math.min(top, height);
  root.scale.setScalar(unit);
  const mesh = new InstancedMesh(geometry, material, n), how = [], ink = new Color();
  mesh.frustumCulled = false;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = NEAR + Math.sqrt(rnd()) * (FAR - NEAR);
    how.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r, y: rnd() * TOP, size: size[0] + rnd() * (size[1] - size[0]), speed: (rise ? 0.16 : 0.34) * (0.75 + rnd() * 0.6),
      sway: 0.05 + rnd() * 0.1, pace: 0.6 + rnd() * 0.9, phase: rnd() * 6.28, turn: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28], spin: [(rnd() - 0.5) * 3.4, (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 3.4]
    });
    mesh.setColorAt(i, ink.set(inks[Math.floor(rnd() * inks.length)]));
  }
  root.add(mesh);
  scene.add(root);
  const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), e = new Euler(), s = new Vector3();
  let t = 0;
  const lay = () => {
    for (let i = 0; i < n; i++) {
      const h = how[i], gone = (h.y + h.speed * t) % TOP, y = rise ? gone : TOP - gone, wave = t * h.pace + h.phase;
      p.set(h.x + Math.sin(wave) * h.sway, y, h.z + Math.cos(wave * 0.8) * h.sway);
      // A heart stays upright, rocks a little and turns slowly; a leaf tumbles every way.
      if (rise) e.set(Math.sin(wave * 1.3) * 0.18, h.turn[1] + t * h.spin[1] * 0.5, Math.sin(wave) * 0.22);
      else e.set(h.turn[0] + t * h.spin[0], h.turn[1] + t * h.spin[1], h.turn[2] + t * h.spin[2]);
      // Each grows out of nothing where it sets off and shrinks to nothing where it ends, so none pops in or out.
      m.compose(p, q.setFromEuler(e), s.setScalar(h.size * smooth(gone / 0.3) * smooth((TOP - gone) / (rise ? 0.5 : 0.14))));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  lay();
  return { object: root, update(dt) { if (still) return; t += dt; lay(); } };
}
const paper = () => new MeshStandardMaterial({ roughness: 0.75, side: DoubleSide });
const hearts = (scene, o) => adrift(scene, o, { geometry: puffyHeart(1), material: new MeshStandardMaterial({ roughness: 0.35 }), inks: [0xe0243c, 0xff5c8a, 0xff9ab5, 0xffd1dc, 0xe0243c], count: 34, size: [0.06, 0.12], seed: 214, rise: true, top: 2.7 });
const shamrocks = (scene, o) => adrift(scene, o, { geometry: shamrockGeometry(), material: paper(), inks: [0x1f8a3c, 0x35a853, 0x57c96c, 0x2f9c4a], count: 56, size: [0.07, 0.11], seed: 317 });
const mapleLeaves = (scene, o) => adrift(scene, o, { geometry: new ShapeGeometry(mapleShape()), material: paper(), inks: [0xd8232f, 0xd8232f, 0xf7f4ee], count: 50, size: [0.08, 0.12], seed: 701 });
const autumnLeaves = (scene, o) => adrift(scene, o, { geometry: new ShapeGeometry(mapleShape()), material: paper(), inks: AUTUMN, count: 50, size: [0.08, 0.12], seed: 1012 });

/**
 * Bats circling overhead, wings beating. Each is a flat cut-out that always faces the picture, so it reads as a bat
 * from wherever it is looked at (a bat built in the round shows only the edge of its wings from the side). They are
 * violet, not black, so they show against a dark page.
 */
function bats(scene, { unit, lite, still, camera }) {
  const root = new Group(), rnd = stream(1031), skin = new MeshBasicMaterial({ color: 0x8a5fd0, side: DoubleSide }), eye = new MeshBasicMaterial({ color: 0xffd84a });
  root.scale.setScalar(unit);
  const SPAN = 0.19, wing = new ShapeGeometry(wingShape(), 6).scale(SPAN, SPAN, SPAN), dot = new CircleGeometry(0.0045, 8).translate(0, 0, 0.002), flock = [];
  // The body: a round belly, a head and two pointed ears, in one piece.
  const body = new Shape();
  body.moveTo(0, -0.05); body.quadraticCurveTo(0.034, -0.04, 0.03, 0.005); body.quadraticCurveTo(0.034, 0.02, 0.026, 0.034); body.lineTo(0.03, 0.066); body.lineTo(0.01, 0.046);
  body.lineTo(-0.01, 0.046); body.lineTo(-0.03, 0.066); body.lineTo(-0.026, 0.034); body.quadraticCurveTo(-0.034, 0.02, -0.03, 0.005); body.quadraticCurveTo(-0.034, -0.04, 0, -0.05);
  const trunk = new ShapeGeometry(body, 6);
  for (let i = 0; i < (lite ? 5 : 8); i++) {
    const bat = new Group(), wings = [1, -1].map(s => { const w = new Mesh(wing, skin); w.scale.x = s; w.position.set(s * 0.018, 0.004, 0); return w; });
    bat.add(new Mesh(trunk, skin), ...wings);
    for (const s of [1, -1]) { const d = new Mesh(dot, eye); d.position.set(s * 0.011, 0.03, 0); bat.add(d); }
    root.add(bat);
    flock.push({ bat, wings, r: 0.75 + rnd() * 0.95, y: 1.5 + rnd() * 0.95, pace: (0.7 + rnd() * 0.6) * (i % 2 ? 1 : -1), phase: rnd() * 6.28, beat: 13 + rnd() * 5 });
  }
  scene.add(root);
  const tip = new Quaternion(), ALONG = new Vector3(0, 0, 1);
  let t = 0;
  const lay = () => {
    for (const f of flock) {
      const a = f.phase + f.pace * t, flap = Math.sin(t * f.beat + f.phase);
      f.bat.position.set(Math.sin(a) * f.r, f.y + Math.sin(t * 1.7 + f.phase) * 0.1, Math.cos(a) * f.r);
      // Facing the picture, rocking a little as it goes.
      if (camera) f.bat.quaternion.copy(camera.quaternion);
      f.bat.quaternion.multiply(tip.setFromAxisAngle(ALONG, Math.sin(t * 2.3 + f.phase) * 0.22));
      // The wings beat up and down, and draw in as they come up.
      for (const [n, w] of f.wings.entries()) { const s = n ? -1 : 1; w.rotation.z = s * (0.12 + flap * 0.5); w.scale.x = s * (0.82 + 0.18 * Math.cos(t * f.beat + f.phase)); }
    }
  };
  lay();
  return { object: root, update(dt) { if (!still) t += dt; lay(); } };
}

/** Pumpkins on the floor round the fighter, clear of the feet. With `carved` each has a lit face that looks outward. */
function pumpkins(scene, { unit, ring }, carved) {
  const root = new Group(), rnd = stream(carved ? 1031 : 1012), light = new MeshBasicMaterial({ color: 0xffe36e, toneMapped: false }), dark = new MeshBasicMaterial({ color: 0x3a1a06 }), count = 5;
  root.scale.setScalar(unit);
  for (let i = 0; i < count; i++) {
    const w = 0.095 + rnd() * 0.05, squat = 0.72 + rnd() * 0.14, RIBS = 10, geo = new SphereGeometry(1, 40, 20), pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v), flat = Math.hypot(x, z), rib = 0.91 + 0.09 * Math.pow(Math.abs(Math.cos((Math.atan2(z, x) * RIBS) / 2)), 0.5);
      pos.setXYZ(v, x * rib * w, y * (1 - 0.22 * Math.exp(-((flat / 0.35) ** 2))) * squat * w, z * rib * w);
    }
    geo.computeVertexNormals();
    const mid = 0.78 * squat * w, pale = !carved && i === 3, body = new Mesh(geo, new MeshStandardMaterial({ color: pale ? 0xf0e2c2 : [0xd9600f, 0xe2701a, 0xcf560c][i % 3], roughness: 0.6 }));
    body.position.y = mid;
    const stalk = new Mesh(new CylinderGeometry(w * 0.09, w * 0.15, w * 0.5, 7), cloth(0x5d6b2a));
    stalk.position.y = mid * 2 + w * 0.12; stalk.rotation.set((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5);
    const one = new Group();
    one.add(body, stalk);
    if (carved) {
      // Eyes, a nose and a mouth with teeth, laid onto the round of the pumpkin: each lit from inside, with a dark
      // edge round it (the same shape a little larger, underneath) so it shows on a pumpkin in full light.
      const tri = pts => { const s = new Shape(); s.moveTo(...pts[0]); for (const p of pts.slice(1)) s.lineTo(...p); return s; };
      const grown = (pts, by) => { const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length; return pts.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / d) * by, y + ((y - cy) / d) * by]; }); };
      const up = x => -0.17 - 0.03 * (1 - (x / 0.52) ** 2), low = x => -0.17 - 0.29 * (1 - (x / 0.52) ** 2);
      const mouth = [
        ...[-0.52, -0.39, -0.26].map(x => [x, up(x)]), [-0.26, up(-0.26) - 0.09], [-0.12, up(-0.12) - 0.09], [-0.12, up(-0.12)], [0, up(0)], [0.12, up(0.12)], [0.12, up(0.12) - 0.09], [0.26, up(0.26) - 0.09],
        ...[0.26, 0.39, 0.52].map(x => [x, up(x)]), ...[0.39, 0.26, 0.13, 0.07].map(x => [x, low(x)]), [0.07, low(0.07) + 0.09], [-0.07, low(-0.07) + 0.09], ...[-0.07, -0.13, -0.26, -0.39].map(x => [x, low(x)])
      ];
      const holes = [[[-0.46, 0.1], [-0.14, 0.15], [-0.3, 0.4]], [[0.46, 0.1], [0.3, 0.4], [0.14, 0.15]], [[-0.08, -0.05], [0.08, -0.05], [0, 0.09]]];
      const smile = [...[-0.56, -0.3, 0, 0.3, 0.56].map(x => [x, up(x) + 0.035]), ...[0.44, 0.22, 0, -0.22, -0.44].map(x => [x, low(x) - 0.04])];
      for (const [shapes, ink, out] of [[[...holes.map(h => tri(grown(h, 0.035))), tri(smile)], dark, 1.012], [[...holes.map(tri), tri(mouth)], light, 1.022]]) {
        const face = new ShapeGeometry(shapes), at = face.attributes.position;
        for (let v = 0; v < at.count; v++) {
          const x = at.getX(v), y = at.getY(v);
          at.setXYZ(v, x * w * out, mid + y * w * out, Math.sqrt(Math.max(0, 1 - x * x - (y / squat) ** 2)) * w * out);
        }
        one.add(new Mesh(face, ink));
      }
    }
    const a = (i + 0.25 + rnd() * 0.5) * ((Math.PI * 2) / count) + 0.5, r = ring[0] + 0.06 + rnd() * (ring[1] - ring[0]) * 0.7;
    one.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    // The face (and the join of the shape behind it) looks out from the middle, a little to one side.
    one.rotation.y = a + (rnd() - 0.5) * 0.7;
    one.traverse(o => { if (o.isMesh && o.material !== light && o.material !== dark) { o.castShadow = true; o.receiveShadow = true; } });
    root.add(one);
  }
  scene.add(root);
  return { object: root, update() {} };
}

const AIR = {
  christmas: [snow], newyear: [fireworks], easter: [eggs], valentines: [hearts], stpatricks: [shamrocks], victoria: [fireworks], canada: [mapleLeaves],
  thanksgiving: [autumnLeaves, (scene, o) => pumpkins(scene, o, false)], halloween: [bats, (scene, o) => pumpkins(scene, o, true)]
};

/**
 * Adds what a look puts in the scene. `opts`: unit (scene units to a metre), radius and height (metres: how far out and
 * how high the air is filled), ring ([nearest, furthest] metres from the middle for things that lie on the floor),
 * lite (fewer pieces, for phones), still (nothing moves), camera (for the size of the flakes).
 */
export function weather(scene, look, opts = {}) {
  const makes = look && AIR[look.id];
  if (!makes) return null;
  const o = { unit: 1, radius: 2.4, height: 3.2, ring: [0.85, 1.15], lite: false, still: false, camera: null, ...opts };
  const all = makes.map(make => make(scene, o));
  return {
    update(dt) { for (const a of all) if (a.object.visible) a.update(dt); },
    show(yes) { for (const a of all) a.object.visible = yes; },
    dispose() {
      for (const a of all) {
        a.object.removeFromParent();
        a.object.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) { if (x.material.map) x.material.map.dispose(); x.material.dispose(); } });
      }
    }
  };
}
