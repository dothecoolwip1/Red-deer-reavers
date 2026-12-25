// One fighter in a duel (the fight simulator, fight3d.src.js): the fighting stance and the feet, the trunk, and the arms as
// they strike, block and parry. Nothing here is a recorded move. The legs, the trunk and the arms are placed every frame:
// the feet stay planted and step when the body moves, the blade is swung from a wind-up to the exact place it lands on the
// other fighter (a point on the armour, the rim of the shield, the other blade), and a shield or a blade is brought across
// to meet a blow that is going to be stopped. rig.src.js builds the fighter and holds the gear; this file drives it.
import { Group, Quaternion, Vector3 } from "three";
import { attach, createFighter } from "./rig.src.js";

const UP = new Vector3(0, 1, 0);
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const easeOut = x => { x = clamp(x, 0, 1); return 1 - (1 - x) * (1 - x); };
const yawQ = a => new Quaternion().setFromAxisAngle(UP, a);
const turned = (v, axis, angle) => v.clone().applyAxisAngle(axis, angle);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** From one direction to another along the short way round. */
function slerpDir(a, b, t) {
  const dot = clamp(a.dot(b), -1, 1), w = Math.acos(dot);
  if (w < 1e-3) return a.clone().lerp(b, t).normalize();
  if (Math.PI - w < 0.05) { const side = V().crossVectors(a, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); return turned(a, side.normalize(), w * t); }
  const s = Math.sin(w);
  return a.clone().multiplyScalar(Math.sin((1 - t) * w) / s).addScaledVector(b, Math.sin(t * w) / s).normalize();
}
/** A curve from a to b that is drawn toward c on the way: for points, and for directions. */
const bend = (a, c, b, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(b, t * t);
const bendDir = (a, c, b, t) => slerpDir(slerpDir(a, c, t), slerpDir(c, b, t), t);
/** How far apart two line pieces are at their nearest (p1 to q1, and p2 to q2). */
function apart(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s = 0, t = 0;
  if (a > 1e-9 && e > 1e-9) {
    const c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b;
    s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  } else if (a > 1e-9) s = clamp(-d1.dot(r) / a, 0, 1);
  else if (e > 1e-9) t = clamp(f / e, 0, 1);
  return d1.multiplyScalar(s).add(p1).distanceTo(d2.multiplyScalar(t).add(p2));
}
/** Whether the line from p to q passes through the box (all in the box's own frame). */
function crosses(p, q, min, max, pad = 0) {
  let t0 = 0, t1 = 1;
  for (const ax of ["x", "y", "z"]) {
    const d = q[ax] - p[ax], lo = min[ax] - pad, hi = max[ax] + pad;
    if (Math.abs(d) < 1e-9) { if (p[ax] < lo || p[ax] > hi) return null; continue; }
    let a = (lo - p[ax]) / d, b = (hi - p[ax]) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return (t0 + t1) / 2;
}

// How long each part of a blow takes (seconds), and how far the arm is stretched when it lands (1 is dead straight).
const TEMPO = {
  one: { wind: 0.3, swing: 0.15, rebound: 0.1, recover: 0.32, reach: 0.92, sweet: 0.8, half: 0.022 },
  blade: { wind: 0.32, swing: 0.17, rebound: 0.1, recover: 0.34, reach: 0.8, sweet: 0.74, half: 0.022 },
  polearm: { wind: 0.42, swing: 0.21, rebound: 0.12, recover: 0.42, reach: 0.78, sweet: 0.86, half: 0.05 }
};
// Where the fist likes to be when a blow lands (`hand`), as [to the weapon side, up, forward] from the weapon shoulder in
// arm lengths, and `fall`, the way the blade is moving when it meets a shield rim or another blade (a blow on the armour
// arrives square to the armour instead). `fore` blows come from the weapon side, `back` blows from across the body.
//
// A one-handed sword beside a shield is thrown the way the sword-and-heater manuals teach it (docs/3D_FIGHTERS.md, "How a
// blow is swung"). Every blow starts from the sword cocked by the helmet: `at` is where the fist is drawn to, from the
// middle of the helmet in metres on a 1.8 m fighter, and `point` the way the blade points there. A forehand goes out
// round the weapon side. A backhand is thrown in front of the face and comes over the top of the fighter's own shield,
// which drops `lower` (of a 1.8 m fighter's metres) to let it over.
//
// Two-handed weapons are thrown from the shoulder guards the same way: the hands by the weapon shoulder for a forehand,
// by the other shoulder for a backhand, the weapon up and back over that shoulder.
//
// A polearm is long behind the leading fist as well, and its butt has to go somewhere that is not the fighter. So a blow
// is placed by its other hand: `hand` is where that hand ends up as the blow lands, as [to the weapon side, up] in metres
// on a 1.8 m fighter from the middle of the chest at shoulder height. A forehand brings the head round the weapon side
// and the butt round the other, to beside the leading hip; a backhand the other way, the butt to the weapon-side ribs,
// above the rear thigh. Between blows it is carried across the body, head up by the weapon shoulder, butt outside the
// leading hip.
const BLOWS = {
  one: {
    fore: { high: { at: [0.25, -0.02, -0.06], point: [0.35, 0.62, -0.7], hand: [0.05, 0.22, 1], fall: [-0.55, -0.75, 0.35] }, mid: { at: [0.29, -0.1, -0.08], point: [0.5, 0.5, -0.7], hand: [0.2, -0.1, 1], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.29, -0.1, -0.08], point: [0.5, 0.55, -0.67], hand: [0.3, -0.6, 0.75], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.02, 0.02, 0.21], point: [-0.6, 0.75, -0.28], hand: [-0.1, 0.32, 1], fall: [0.55, -0.75, 0.35], lower: 0.1 }, mid: { at: [-0.02, 0, 0.21], point: [-0.62, 0.74, -0.25], hand: [-0.12, 0.25, 1], fall: [0.7, -0.6, 0.35], lower: 0.18 }, low: { at: [-0.02, 0, 0.21], point: [-0.62, 0.74, -0.25], hand: [-0.05, 0.02, 1], fall: [0.7, -0.6, 0.35], lower: 0.25 } }
  },
  blade: {
    fore: { high: { at: [0.2, -0.16, 0.06], point: [0.3, 0.82, -0.48], hand: [-0.25, 0.15, 0.95], fall: [-0.55, -0.75, 0.35] }, mid: { at: [0.22, -0.18, 0.04], point: [0.45, 0.74, -0.5], hand: [-0.2, -0.1, 0.95], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.22, -0.18, 0.04], point: [0.45, 0.74, -0.5], hand: [-0.1, -0.62, 0.75], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.18, -0.14, 0.14], point: [-0.35, 0.82, -0.45], hand: [-0.22, -0.12, 0.95], fall: [0.55, -0.75, 0.35] }, mid: { at: [-0.2, -0.16, 0.14], point: [-0.5, 0.74, -0.45], hand: [-0.45, -0.1, 0.95], fall: [0.9, -0.2, 0.35] }, low: { at: [-0.2, -0.16, 0.14], point: [-0.5, 0.74, -0.45], hand: [-0.3, -0.62, 0.78], fall: [0.7, -0.6, 0.35] } }
  },
  polearm: {
    fore: { high: { at: [0.24, -0.2, 0.02], point: [0.55, 0.6, -0.58], hand: [-0.2, -0.3], fall: [-0.45, -0.8, 0.35] }, mid: { at: [0.24, -0.22, 0.02], point: [0.7, 0.45, -0.55], hand: [-0.2, -0.3], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.24, -0.2, 0.02], point: [0.6, 0.6, -0.53], hand: [-0.2, -0.18], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.16, -0.2, 0.14], point: [-0.5, 0.65, -0.57], hand: [0.24, -0.24], fall: [0.45, -0.8, 0.35] }, mid: { at: [-0.16, -0.22, 0.14], point: [-0.68, 0.48, -0.55], hand: [0.24, -0.3], fall: [0.9, -0.2, 0.35] }, low: { at: [-0.16, -0.2, 0.14], point: [-0.55, 0.62, -0.56], hand: [0.24, -0.18], fall: [0.7, -0.6, 0.35] } }
  }
};
// At the ready. The one-handed sword: cocked over the weapon shoulder, the fist by the cheek, the blade up and back. The
// polearm: carried across the body, the leading fist in front of the weapon-side chest, the head up past that shoulder.
const READY = { one: { at: [0.25, -0.1, 0], point: [0.3, 0.8, -0.52] }, polearm: { at: [0.2, -0.34, 0.26], point: [0.7, 0.68, -0.05] } };
const LEVEL = { head: "high", torso: "mid", arms: "mid", hands: "mid", legs: "low", neck: "high", knee: "low", groin: "low", foot: "low", thrust: "mid" };
// The fighting stance: how far the body is turned (the weapon shoulder back), where the feet stand as [forward, to the
// shield side] in leg lengths, and how far the knees are bent (of the fighter's height).
const STANCE = {
  one: { yaw: -0.42, lead: [0.3, 0.2], rear: [-0.3, -0.2], crouch: 0.05 },
  blade: { yaw: -0.3, lead: [0.28, 0.18], rear: [-0.3, -0.2], crouch: 0.045 },
  polearm: { yaw: -0.5, lead: [0.32, 0.18], rear: [-0.32, -0.22], crouch: 0.05 }
};
// Where a blow lands, measured once on the armour itself: the middle of the part, and the way the armour faces there as
// [up, toward the side the blow comes from, toward the other fighter].
const ZONES = {
  head: [0.62, 0.72, 0.12], torso: [0.2, 0.8, 0.55], arms: [0.7, 0.45, 0.35], legs: [0.55, 0.7, 0.3], hands: [0.8, 0.35, 0.3],
  neck: [0.15, 0.9, 0.35], knee: [0.1, 0.9, -0.3], groin: [-0.1, 0.15, 0.98], foot: [0.9, 0.2, 0.35], thrust: [0, 0.1, 1]
};

/**
 * Builds a fighter for a duel. `opts`: scene, metres (the fighter's height), girth (how much wider than usual, 1 is usual),
 * kit ({ right, left } gear items), style ("one", "blade" or "polearm"). Resolves once the gear is in hand and measured.
 */
export async function createDuellist(gltf, opts) {
  const pawn = new Group(), core = new Group();
  opts.scene.add(pawn); pawn.add(core);
  const fighter = createFighter(gltf, { scene: opts.scene, parent: core, metres: opts.metres });
  const { model, state, arms, tools, clips } = fighter;
  const { wq, wp, setWorld, reach, setHand, handQuat } = tools;
  const k = opts.metres / 1.8, style = opts.style, tempo = TEMPO[style], stance = STANCE[style];
  const named = name => model.getObjectByName(name);
  const B = {
    hip: named("Hip"), waist: named("Waist"), spine1: named("Spine01"), spine2: named("Spine02"), head: named("Head"),
    thigh: [named("L_Thigh"), named("R_Thigh")], calf: [named("L_Calf"), named("R_Calf")], foot: [named("L_Foot"), named("R_Foot")],
    clav: [named("L_Clavicle"), named("R_Clavicle")]
  };
  const lead = arms.right, off = arms.left;
  if (!lead || !off || [B.hip, B.waist, B.spine1, B.spine2, B.head, ...B.thigh, ...B.calf, ...B.foot].some(b => !b)) throw new Error("This fighter's skeleton cannot fight yet.");
  const neck = B.head.parent && B.head.parent.isBone && B.head.parent !== B.spine2 ? B.head.parent : null;

  // Everything below is measured with the fighter standing at rest at the middle of the floor, facing +Z.
  state.rest.apply();
  pawn.updateMatrixWorld(true);
  { const at = wp(B.hip); model.position.x -= at.x; model.position.z -= at.z; model.updateMatrixWorld(true); }
  const F0 = V(0, 0, 1);
  // A holiday look (festive.src.js) is measured onto the helmet now, while the fighter stands at rest.
  const outfit = opts.dress ? opts.dress(model) : null;
  const legs = [0, 1].map(i => {
    const down = wp(B.calf[i]).sub(wp(B.thigh[i])).normalize();
    const L = tools.limb(B.thigh[i], B.calf[i], B.foot[i], V().crossVectors(F0, down));
    return Object.assign(L, { footRest: wq(B.foot[i]), ankle: wp(B.foot[i]).y, len: L.L1 + L.L2 });
  });
  const leg = (legs[0].len + legs[1].len) / 2, a = lead.L1 + lead.L2;
  const headFwd = F0.clone().applyQuaternion(wq(B.head).invert());
  const spine = [[B.waist, 0.34], [B.spine1, 0.33], [B.spine2, 0.33]];

  const me = {
    pawn, core, fighter, k, style, tempo, girth: opts.girth || 1, opponent: null, now: 0,
    twist: 0, hips: 0, lean: 0, dip: 0, rock: null, want: null, aim: null, act: null, guard: null, name: opts.name || ""
  };

  // ---------- The feet ----------
  const feet = [
    { at: V(), yaw: 0, home: stance.lead, turn: 0.15, step: null, lift: 0 },
    { at: V(), yaw: 0, home: stance.rear, turn: -0.7, step: null, lift: 0 }
  ];
  const facing = () => V(Math.sin(pawn.rotation.y), 0, Math.cos(pawn.rotation.y));
  const homeOf = (f, to = V()) => {
    const fw = facing();
    return to.copy(pawn.position).addScaledVector(fw, f.home[0] * leg).addScaledVector(V(fw.z, 0, -fw.x), f.home[1] * leg).setY(0);
  };
  me.place = (x, z, yaw) => {
    pawn.position.set(x, 0, z); pawn.rotation.y = yaw;
    for (const f of feet) { homeOf(f, f.at); f.yaw = yaw + f.turn; f.step = null; f.lift = 0; }
    me.was = pawn.position.clone(); me.still = 0;
  };
  const stepFeet = dt => {
    const vel = pawn.position.clone().sub(me.was).divideScalar(Math.max(dt, 1e-3)); me.was.copy(pawn.position);
    const speed = vel.length();
    me.still = speed < 0.08 ? me.still + dt : 0;
    const home = V();
    let moving = null;
    for (const f of feet) {
      if (!f.step) continue;
      moving = f;
      f.step.t += dt;
      const u = f.step.t / f.step.T, e = smooth(u);
      homeOf(f, home).addScaledVector(vel, Math.min(0.12, 0.14 * k / Math.max(speed, 1e-3)));
      f.at.lerpVectors(f.step.from, home, e);
      f.yaw = f.step.yaw + wrap(pawn.rotation.y + f.turn - f.step.yaw) * e;
      f.lift = Math.sin(Math.PI * clamp(u, 0, 1)) * 0.055 * k;
      if (u >= 1) { f.step = null; f.lift = 0; me.stepped = me.now; }
    }
    if (moving) return;
    let worst = null, most = 0;
    for (const f of feet) {
      homeOf(f, home);
      const off = home.distanceTo(f.at) + Math.abs(wrap(pawn.rotation.y + f.turn - f.yaw)) * 0.12 * k;
      // The foot that is ahead in the way the body is going steps first.
      const score = off + 0.03 * k * Math.sign(vel.dot(home.clone().sub(pawn.position)) || 0) * (speed > 0.1 ? 1 : 0);
      if (off > (me.still > 0.5 ? 0.045 : 0.11) * k && score > most) { most = score; worst = f; }
    }
    if (worst) worst.step = { from: worst.at.clone(), yaw: worst.yaw, t: 0, T: clamp(0.17 + most * 0.25 - speed * 0.05, 0.13, 0.26) };
  };

  // ---------- The trunk and the legs (run by the fighter each frame, before the arms that hold something) ----------
  const hs = 1; // right-handed
  state.pose = () => {
    const fw = facing(), over = V().crossVectors(UP, fw);
    for (const [b, share] of spine) {
      let q = yawQ(hs * me.twist * 0.7 * share).multiply(wq(b));
      if (me.lean) q = new Quaternion().setFromAxisAngle(over, me.lean * 0.7 * share).multiply(q);
      setWorld(b, q);
    }
    // A blow that lands rocks the body away from it.
    if (me.rock) {
      const r = me.rock, t = me.now - r.t, w = r.size * Math.exp(-t / 0.16) * Math.sin(Math.min(Math.PI, t * 16));
      if (t > 0.7) me.rock = null;
      else for (const [b, share] of r.head ? [[B.spine2, 0.3], [B.head, 0.7]] : [[B.spine1, 0.5], [B.spine2, 0.5]]) setWorld(b, new Quaternion().setFromAxisAngle(r.axis, w * share).multiply(wq(b)));
    }
    // The helmet keeps looking at the other fighter whatever the shoulders do.
    {
      const look = headFwd.clone().applyQuaternion(wq(B.head));
      const d = wrap(pawn.rotation.y - Math.atan2(look.x, look.z)) * 0.85;
      if (neck) { setWorld(neck, yawQ(d / 2).multiply(wq(neck))); setWorld(B.head, yawQ(d / 2).multiply(wq(B.head))); } else setWorld(B.head, yawQ(d).multiply(wq(B.head)));
    }
    // The legs: each ankle goes to its planted foot, the knee out over the toes.
    let need = 0;
    legs.forEach((L, i) => {
      const f = feet[i], at = V(f.at.x, L.ankle + f.lift, f.at.z), hip = wp(L.upper);
      let flat = Math.hypot(at.x - hip.x, at.z - hip.z);
      const far = L.len * 0.955, most = Math.sqrt(Math.max((L.len * 0.99) ** 2 - (hip.y - at.y) ** 2, 0.0004));
      if (flat > most) { const pull = most / flat; f.at.x = at.x = hip.x + (at.x - hip.x) * pull; f.at.z = at.z = hip.z + (at.z - hip.z) * pull; flat = most; }
      need = Math.max(need, (hip.y - at.y) - Math.sqrt(Math.max(far * far - flat * flat, 0.01)));
      reach(L, at, V(Math.sin(f.yaw), 0.15, Math.cos(f.yaw)));
      setWorld(L.hand, yawQ(f.yaw).multiply(L.footRest));
    });
    me.sink = need;
  };

  // ---------- Where things are ----------
  // Weight shows as a wider or narrower body, laid on only when the picture is drawn. `seen` is where a point of this
  // fighter is drawn, `unseen` the other way round; what one fighter aims at on the other goes through both.
  me.seen = p => V(pawn.position.x + (p.x - pawn.position.x) * me.girth, p.y, pawn.position.z + (p.z - pawn.position.z) * me.girth);
  me.unseen = p => V(pawn.position.x + (p.x - pawn.position.x) / me.girth, p.y, pawn.position.z + (p.z - pawn.position.z) / me.girth);
  me.from = (other, p) => me.unseen(other.seen(p));
  const slotW = state.slots.right, slotS = state.slots.left;
  const frame = () => { const f = facing(); return { S: wp(lead.upper), f, r: V().crossVectors(f, UP).multiplyScalar(hs) }; };
  const toF = (F, p) => { const d = p.clone().sub(F.S); return V(d.dot(F.r), d.y, d.dot(F.f)).divideScalar(a); };
  const fromF = (F, v) => F.S.clone().addScaledVector(F.r, v.x * a).addScaledVector(UP, v.y * a).addScaledVector(F.f, v.z * a);
  const dirF = (F, d) => V(d.dot(F.r), d.y, d.dot(F.f));
  const dirW = (F, v) => V().addScaledVector(F.r, v.x).addScaledVector(UP, v.y).addScaledVector(F.f, v.z);
  const weaponNow = () => {
    const h = slotW.object; h.updateWorldMatrix(true, false);
    const q = h.getWorldQuaternion(new Quaternion());
    return { G: h.getWorldPosition(V()), d: V(0, 1, 0).applyQuaternion(q), edge: V(0, 0, 1).applyQuaternion(q) };
  };
  me.blade = () => ({ ...weaponNow(), tip: me.tip });
  /** A point on this fighter's blade, `part` of the way from the fist to the tip. */
  me.bladePoint = part => { const h = slotW.object; h.updateWorldMatrix(true, false); return h.localToWorld(V(0, me.tip * part, 0)); };

  // ---------- Gear ----------
  await attach(state, "right", opts.kit.right || null);
  await attach(state, "left", opts.kit.left || null);
  me.tip = slotW.box ? slotW.box.max.y : 0.8;
  const two = () => tools.two;
  // A polearm reaches back past the leading fist: its other hand holds it `handsAt` along (minus), and the butt ends at
  // `butt`. A sword's pommel is in the other hand, so it has no butt to look after.
  const handsAt = two() ? two().gap : 0, butt = slotW.box ? slotW.box.min.y : 0, shaft = !!two() && butt < handsAt - 0.12;
  const span = wp(lead.upper).distanceTo(wp(off.upper));
  // The shield's rim, measured on the shield itself: eight places round it, each a little in from the edge, and its middle.
  let rim = null;
  if (slotS.object && slotS.outline) {
    const h = slotS.object; h.updateWorldMatrix(true, true);
    const pts = [], p = V();
    h.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i++) pts.push(h.worldToLocal(p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).clone()); });
    const box = slotS.box, c = V((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z);
    rim = { box, centre: c, at: [], skin: pts.filter((_, i) => i % Math.ceil(pts.length / 320) === 0) };
    for (let j = 0; j < 8; j++) {
      const w = j * Math.PI / 4, dir = V(Math.sin(w), Math.cos(w), 0);
      let best = null, far = -Infinity;
      for (const q of pts) { const s = (q.x - c.x) * dir.x + (q.y - c.y) * dir.y; if (s > far) { far = s; best = q; } }
      rim.at.push({ dir, p: V(c.x + dir.x * (far - 0.04), c.y + dir.y * (far - 0.04), best.z + 0.012) });
    }
    let near = Infinity;
    for (const q of pts) { const s = Math.hypot(q.x - c.x, q.y - c.y) - q.z * 0.2; if (s < near) { near = s; rim.centre = V(c.x, c.y, q.z + 0.01); } }
    // The shield's own shape, for keeping a blade out of it: across its face in small squares, how far back and how far
    // forward the shield reaches in each (nothing where there is no shield).
    const N = 16, M = 22, lo = new Float32Array(N * M).fill(Infinity), hi = new Float32Array(N * M).fill(-Infinity);
    for (const q of pts) {
      const i = clamp(Math.floor((q.x - box.min.x) / (box.max.x - box.min.x) * N), 0, N - 1), j = clamp(Math.floor((q.y - box.min.y) / (box.max.y - box.min.y) * M), 0, M - 1);
      lo[j * N + i] = Math.min(lo[j * N + i], q.z); hi[j * N + i] = Math.max(hi[j * N + i], q.z);
    }
    // A square in the middle of the face with no corner of the mesh in it is as thick as its neighbours along the row.
    for (let j = 0; j < M; j++) {
      let last = -1;
      for (let i = 0; i < N; i++) {
        if (lo[j * N + i] === Infinity) continue;
        for (let m = last + 1; last >= 0 && m < i; m++) { lo[j * N + m] = Math.min(lo[j * N + last], lo[j * N + i]); hi[j * N + m] = Math.max(hi[j * N + last], hi[j * N + i]); }
        last = i;
      }
    }
    rim.slab = { N, M, lo, hi };
  }

  // ---------- Standing ready ----------
  const idle = clips.find(c => c.name === opts.idle) || clips.find(c => /idle/i.test(c.name)) || clips[0];
  if (idle) fighter.play(idle, false);
  me.blocks = !!rim;
  const small = !!(opts.kit.left && opts.kit.left.kind === "buckler");
  /** The middle of the chest. */
  me.chest = () => wp(B.spine2);
  me.settle = dt => {
    core.rotation.set(me.lean * 0.3, hs * (stance.yaw + me.hips * 0.3), 0);
    const base = stance.crouch * opts.metres + me.dip;
    me.crouch += clamp(clamp(me.sink || 0, base, base + 0.06 * k) - me.crouch, -dt * 0.5, dt * 0.9);
    core.position.y = -me.crouch + Math.sin(me.now * 2.1 + me.phase) * 0.004 * k;
    core.position.z = me.push;
    stepFeet(dt);
  };
  me.crouch = stance.crouch * opts.metres; me.phase = opts.phase || 0; me.push = 0;
  me.place(0, 0, 0);
  me.settle(0);
  fighter.update(0); me.settle(0); fighter.update(0);

  // ---------- Where a blow lands on this fighter ----------
  const zones = new Map();
  let helm = null;
  {
    pawn.updateMatrixWorld(true);
    const up = UP, left = V(1, 0, 0), fwd = F0, mid = (x, y, t) => wp(x).lerp(wp(y), t);
    const armOf = s => (opts.kit.left && s > 0 ? arms.right : s > 0 ? arms.left : arms.right);
    const rays = [];
    for (const s of [1, -1]) {
      const A = armOf(s), sh = s > 0 ? arms.left : arms.right, i = s > 0 ? 0 : 1;
      const want = {
        head: [B.head, wp(B.head).addScaledVector(up, 0.105 * k)],
        // The body: the ribs under the arm, well below the chin, so a blow there cannot be mistaken for one to the helmet.
        torso: [B.spine2, wp(sh.upper).lerp(V(0, wp(sh.upper).y, wp(B.spine2).z), 0.4).addScaledVector(up, -0.2 * k)],
        arms: [A.upper, mid(A.upper, A.fore, 0.55)],
        legs: [B.thigh[0], mid(B.thigh[0], B.calf[0], 0.62)],
        hands: [lead.hand, wp(lead.hand)],
        neck: [neck || B.head, wp(B.head).addScaledVector(up, -0.035 * k)],
        knee: [B.calf[0], wp(B.calf[0])],
        groin: [B.hip, wp(B.hip).addScaledVector(up, -0.1 * k)],
        foot: [B.foot[0], wp(B.foot[0]).addScaledVector(fwd, 0.08 * k)],
        thrust: [B.spine2, wp(B.spine2)]
      };
      for (const [key, [bone, c]] of Object.entries(want)) {
        const z = ZONES[key], n = V().addScaledVector(up, z[0]).addScaledVector(left, z[1] * s).addScaledVector(fwd, z[2]).normalize();
        rays.push({ key: `${key}${s}`, bone, c, n, out: 0.07 * k });
      }
    }
    const p = V(), d = V();
    // The helmet, measured the same way: everything above the chin within a hand of the neck.
    const chin = wp(B.head).addScaledVector(up, 0.05 * k), hat = { lo: V(Infinity, Infinity, Infinity), hi: V(-Infinity, -Infinity, -Infinity) };
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const count = mesh.geometry.attributes.position.count, stride = Math.max(1, Math.floor(count / 70000));
      for (let v = 0; v < count; v += stride) {
        mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
        if (p.y > chin.y && Math.hypot(p.x - chin.x, p.z - chin.z) < 0.2 * k) { hat.lo.min(p); hat.hi.max(p); }
        for (const ray of rays) {
          d.subVectors(p, ray.c);
          const t = d.dot(ray.n);
          if (t <= ray.out || t > 0.3 * k) continue;
          if (d.addScaledVector(ray.n, -t).lengthSq() < (0.035 * k) ** 2) ray.out = t;
        }
      }
    });
    {
      const r = clamp(Math.max(hat.hi.x - hat.lo.x, hat.hi.z - hat.lo.z) / 2, 0.09 * k, 0.14 * k), x = (hat.lo.x + hat.hi.x) / 2, z = (hat.lo.z + hat.hi.z) / 2;
      const low = chin.y + r * 0.45, high = Math.max(low, hat.hi.y - r);
      B.head.updateWorldMatrix(true, false);
      helm = { r, low: B.head.worldToLocal(V(x, low, z)), high: B.head.worldToLocal(V(x, high, z)), mid: B.head.worldToLocal(V(x, Math.min((low + high) / 2, low + 0.06 * k), z)) };
    }
    for (const ray of rays) {
      ray.bone.updateWorldMatrix(true, false);
      // A place on an arm faces the way it does whatever the arm is doing, so it is kept by the body's facing, not the bone's.
      if (/^(arms|hands)/.test(ray.key)) zones.set(ray.key, { bone: ray.bone, p: ray.bone.worldToLocal(ray.c.clone()), out: Math.min(ray.out, 0.075 * k), n: ray.n.clone(), free: true });
      else zones.set(ray.key, { bone: ray.bone, p: ray.bone.worldToLocal(ray.c.clone().addScaledVector(ray.n, ray.out)), n: ray.n.clone().applyQuaternion(wq(ray.bone).invert()) });
    }
  }
  /** Where a blow to `zone` lands on this fighter and the way the armour faces there. `side` is 1 for this fighter's shield side. */
  me.zone = (zone, side) => {
    const z = zones.get(`${zone}${side > 0 ? 1 : -1}`) || zones.get("torso1");
    z.bone.updateWorldMatrix(true, false);
    if (z.free) { const n = z.n.clone().applyAxisAngle(UP, pawn.rotation.y); return { T: z.bone.localToWorld(z.p.clone()).addScaledVector(n, z.out), n }; }
    return { T: z.bone.localToWorld(z.p.clone()), n: z.n.clone().applyQuaternion(wq(z.bone)) };
  };

  // ---------- Blows ----------
  // The part of the rim that has the least way to go to stand at `to`.
  const pickRim = to => {
    const h = slotS.object; h.updateWorldMatrix(true, false);
    let best = rim.at[0], least = Infinity;
    for (const c of rim.at) { const s = h.localToWorld(c.p.clone()).distanceToSquared(to); if (s < least) { least = s; best = c; } }
    return best;
  };
  me.shieldPoint = local => { const h = slotS.object; h.updateWorldMatrix(true, false); return h.localToWorld(local.clone()); };
  /** How far along the line from p to q this fighter's shield stands in the way (null when it does not). */
  me.shieldCrosses = (p, q, pad = 0.05) => {
    if (!rim) return null;
    const h = slotS.object; h.updateWorldMatrix(true, false);
    const p0 = h.worldToLocal(p.clone()), p1 = h.worldToLocal(q.clone()), t = crosses(p0, p1, rim.box.min, rim.box.max, pad);
    return t === null ? null : { t, high: p0.y + (p1.y - p0.y) * t > rim.centre.y };
  };

  /** Whether the line from p to q passes through this fighter's shield: the shield's own shape, `pad` thicker all round. */
  me.inShield = (p, q, pad = 0.015) => {
    if (!rim) return false;
    const h = slotS.object; h.updateWorldMatrix(true, false);
    const p0 = h.worldToLocal(p.clone()), p1 = h.worldToLocal(q.clone()), box = rim.box;
    if (crosses(p0, p1, box.min, box.max, pad) === null) return false;
    const { N, M, lo, hi } = rim.slab, n = Math.max(2, Math.ceil(p0.distanceTo(p1) / 0.02));
    const sx = N / (box.max.x - box.min.x), sy = M / (box.max.y - box.min.y);
    for (let s = 0; s <= n; s++) {
      const u = s / n, i = Math.floor((p0.x + (p1.x - p0.x) * u - box.min.x) * sx), j = Math.floor((p0.y + (p1.y - p0.y) * u - box.min.y) * sy);
      if (i < 0 || j < 0 || i >= N || j >= M) continue;
      const z = p0.z + (p1.z - p0.z) * u;
      if (z > lo[j * N + i] - pad && z < hi[j * N + i] + pad) return true;
    }
    return false;
  };
  /** The middle of the helmet. */
  me.helmet = () => { B.head.updateWorldMatrix(true, false); return B.head.localToWorld(helm.mid.clone()); };
  /**
   * What a blade must stay out of on this fighter, as rounded rods [from, to, how thick]: the helmet, the trunk, the
   * shield-side shoulder, the thighs and (beside a shield) the arm that carries it.
   */
  me.rods = () => {
    B.head.updateWorldMatrix(true, false);
    const top = neck ? wp(neck) : wp(B.spine2).addScaledVector(UP, 0.12 * k);
    const rods = [
      [B.head.localToWorld(helm.low.clone()), B.head.localToWorld(helm.high.clone()), helm.r],
      [wp(B.hip).addScaledVector(UP, 0.02 * k), wp(B.head).addScaledVector(UP, -0.03 * k), 0.14 * k],
      [wp(off.upper), top, 0.07 * k],
      [wp(B.thigh[0]), wp(B.calf[0]), 0.08 * k], [wp(B.thigh[1]), wp(B.calf[1]), 0.08 * k]
    ];
    if (!two()) rods.push([wp(off.upper), wp(off.fore), 0.055 * k], [wp(off.fore), wp(off.hand), 0.05 * k]);
    return rods;
  };

  const theirFall = (F, g) => dirW({ r: F.r.clone().negate(), f: F.f.clone().negate() }, V(...g.fall)).normalize();
  /** Where this fighter's shield rim goes to stop the blow in `plan`: in front of the place it is aimed at, a little to the side it comes from. */
  me.meet = plan => {
    const z = me.zone(plan.zone, plan.side), fw = facing(), left = V(fw.z, 0, -fw.x), low = LEVEL[plan.zone] === "low";
    const to = z.T.clone().addScaledVector(fw, (low ? 0.15 : 0.24) * k).addScaledVector(z.n.clone().setY(0), 0.07 * k).addScaledVector(UP, -0.04 * k).sub(pawn.position);
    // The shield arm covers the front of the body and its own side of it, no further.
    const l = to.dot(left), f = to.dot(fw);
    to.addScaledVector(left, clamp(l, -0.06 * k, 0.3 * k) - l).addScaledVector(fw, Math.max(f, (low ? 0.3 : 0.26) * k) - f);
    return to.add(pawn.position);
  };
  // A blow that lands on the weapon arm or its hand catches the arm reaching out: this is where it reaches to.
  const OFFER = { p: V(0.2, -0.08, 0.82), d: V(-0.15, 0.8, 0.55).normalize() };
  me.offered = plan => {
    const F = frame(), fist = fromF(F, OFFER.p), n = me.zone(plan.zone, plan.side).n;
    return (plan.zone === "hands" ? fist : F.S.clone().lerp(fist, 0.6)).addScaledVector(n, 0.05 * k);
  };
  /** Where this fighter's blade crosses the blow in `plan` to turn it aside. */
  me.parryAt = (plan, fall) => {
    // A blow at the weapon arm is met in front of the chest: the arm it is aimed at is the one doing the parrying.
    if (plan.zone === "arms" || plan.zone === "hands") {
      const near = me.zone("torso", plan.side).T.clone(), far = me.zone("torso", -plan.side).T;
      return near.lerp(far, 0.35).addScaledVector(facing(), 0.22 * k).addScaledVector(fall, -0.05 * k);
    }
    const z = me.zone(plan.zone, plan.side);
    return z.T.clone().addScaledVector(z.n, 0.2 * k).addScaledVector(fall, -0.05 * k);
  };

  // Where the blade must be for the blow in `act` to land as planned, worked out afresh every frame from where the other
  // fighter is now. G is the fist, d the way the blade points, C the place on the blade that touches, v the way it travels.
  const solve = (act, F) => {
    const o = me.opponent, plan = act.plan, blow = act.blow;
    // The weapon shoulder as it will be when the blow lands (the trunk is still turning into it).
    const pivot = wp(B.spine2), turn = hs * (act.land - me.twist * 0.7 - me.hips * 0.3) * 0.9;
    const S = F.S.clone().sub(pivot).applyAxisAngle(UP, turn).add(pivot).addScaledVector(F.f, (act.lean - me.lean) * 0.4 * k).addScaledVector(UP, me.dip - act.dip);
    const fall = dirW(F, V(...blow.fall)).normalize();
    // A sword is laid flat on the armour it cuts. A polearm lands with the head on its end, the shaft at whatever slope
    // the hands give it.
    let C, n, v, square = !shaft, part = tempo.sweet, tipFirst = false;
    const g = o.guard && o.guard.plan === plan ? o.guard : o.guardNext && o.guardNext.plan === plan ? o.guardNext : null;
    if (plan.outcome === "blocked" && o.blocks) {
      // The rim of the other fighter's shield: where it is going, then where it is as it comes across.
      C = o.meet(plan);
      if (g && g.rim && g.rim.p) C.lerp(o.shieldPoint(g.rim.p), g.up || 0);
      C = me.from(o, C); v = fall; n = fall.clone().negate(); square = false; part = Math.max(part, 0.9);
    } else if (plan.outcome === "parried" || plan.outcome === "blocked") {
      C = o.parryAt(plan, fall);
      if (g && g.parry) C.lerp(o.bladePoint(g.part), g.up || 0);
      C = me.from(o, C); v = fall; n = fall.clone().negate(); square = false;
    } else {
      const z = o.zone(plan.zone, plan.side);
      C = g && g.offer ? o.offered(plan).lerp(z.T, g.up || 0) : z.T;
      C = me.from(o, C); n = z.n;
      // A blow that misses is thrown at where the other fighter stood a moment before it lands: by then they have
      // slipped back out of it (createBout) and leant away.
      if (plan.outcome === "missed" && me.now >= act.tc - tempo.swing - 0.12) {
        if (!act.was) act.was = { C: C.clone(), n: n.clone() };
        C.copy(act.was.C); n = act.was.n.clone();
      }
      v = n.clone().negate();
      if (Math.abs(n.dot(F.f)) > 0.75) { tipFirst = true; square = false; part = 0.97; }
      // An arm or a hand is caught with the end of the blade: the rest of it would be in the body behind.
      else if (plan.zone === "arms" || plan.zone === "hands") part = Math.max(part, 0.92);
    }
    // The fist likes to be at `hand` from the shoulder when the blow lands. How far off the body stands is not the arm's
    // business (the feet see to that, `step` below), so the blade is pointed from where the fist likes to be, as seen from
    // in front, at the place it lands; then laid flat on the armour where it is a cut on the armour. Where that would take
    // the fist out of reach the blow comes straighter and lands nearer the tip (`act.steep`, from 0 to 1).
    //
    // A polearm is placed by its other hand instead (BLOWS): the shaft runs from that hand's place beside the hip to
    // where the blow lands.
    const R = a * tempo.reach, hand = shaft ? V().addScaledVector(F.r, blow.hand[0] * k - span / 2).addScaledVector(UP, blow.hand[1] * k) : dirW(F, V(...blow.hand)).normalize().multiplyScalar(R);
    let d, G, lie, along, off, far, wide;
    const set = steep => {
      let L = me.tip * (square ? part + (0.95 - part) * steep : part), from = shaft ? L - handsAt : L, w;
      const lay = () => { w = C.clone().sub(S).sub(hand); w.addScaledVector(F.f, -w.dot(F.f)).divideScalar(from); if (w.lengthSq() > 0.81) w.setLength(0.9); };
      lay();
      const L0 = L, w0 = w.clone();
      // Two hands on a sword need room in front of the chest. Where the other fighter stands too close for the end of
      // the blade, the blow lands with the middle of it instead of the fists being drawn back into the body.
      // (Room is what the blow itself asks for in front of the shoulder: a low blow, hands down, asks for less.)
      if (two() && !shaft) for (let i = 0; i < 2; i++) {
        const fit = (C.clone().sub(S).dot(F.f) - Math.min(0.3 * k, hand.dot(F.f) * 0.85)) / Math.sqrt(1 - w.lengthSq());
        if (fit >= L) break;
        L = from = Math.max(fit, me.tip * 0.45); lay();
      }
      // A polearm cannot be shortened: it comes in from further round instead.
      if (shaft) {
        const room = clamp((C.clone().sub(S).dot(F.f) - 0.3 * k) / L, 0, 1);
        if (room * room < 1 - w.lengthSq()) { if (w.lengthSq() < 1e-6) w.copy(F.r).multiplyScalar(plan.side > 0 ? 1 : -1); w.setLength(Math.min(0.95, Math.sqrt(1 - room * room))); }
      }
      const straight = w.clone().addScaledVector(F.f, Math.sqrt(1 - w.lengthSq()));
      d = straight.clone();
      if (square) { d.addScaledVector(n, -d.dot(n)); if (d.lengthSq() < 1e-6) d.copy(straight); d.normalize().lerp(straight, steep).normalize(); }
      lie = n.clone().addScaledVector(d, -n.dot(d)); if (lie.lengthSq() < 1e-6) lie.copy(n); lie.normalize();
      G = C.clone().addScaledVector(lie, tipFirst ? 0 : tempo.half).addScaledVector(d, -L);
      const rel = G.clone().sub(S);
      along = rel.dot(F.f); off = Math.sqrt(Math.max(rel.lengthSq() - along * along, 0));
      // The feet go to where the blow has all its room, whatever the blade has to make do with meanwhile.
      far = along; wide = off;
      if (L < L0) { const g0 = C.clone().addScaledVector(w0.clone().addScaledVector(F.f, Math.sqrt(1 - w0.lengthSq())), -L0).sub(S); far = g0.dot(F.f); wide = Math.sqrt(Math.max(g0.lengthSq() - far * far, 0)); }
      return off - R * 0.93;
    };
    // The fighter's own shield stands in the way of the weapon or of the arm behind it: that too is a blow to bring straighter.
    const snag = () => rim && (me.inShield(G.clone().addScaledVector(d, -0.08 * k), G.clone().addScaledVector(d, me.tip), 0.03) || me.inShield(S, G, 0.03));
    let step = null;
    for (let i = 0; i < 6; i++) {
      if (act.steep === undefined) { act.steep = 0; while ((set(act.steep) > 0 || snag()) && act.steep < 1) act.steep = Math.min(1, act.steep + 0.2); }
      else if ((set(act.steep) > 0.03 || snag()) && act.steep < 1 && !act.swinging) { act.steep = Math.min(1, act.steep + 0.04); set(act.steep); }
      // `step`: how far the body should come forward (or go back, when minus) for the arm to reach the fist's place.
      if (step === null) step = far - Math.sqrt(Math.max(R * R - wide * wide, 0));
      // A blow that misses falls short of the shield too, once it is on its way: the feet have come as close as for one that lands.
      if (!act.was || !o.blocks || !o.inShield(o.from(me, G.clone().addScaledVector(d, 0.12)), o.from(me, G.clone().addScaledVector(d, me.tip)), 0.04)) break;
      C.addScaledVector(F.f, -0.07 * k);
    }
    let axis = V().crossVectors(d, v);
    // Only the foul is a thrust. Armour that faces the attacker is cut across, the end of the blade drawn over it the way
    // the blow is travelling: never pushed into point first.
    const thrust = plan.zone === "thrust" || (!tipFirst && axis.lengthSq() < 0.02);
    if (tipFirst && !thrust) {
      const across = fall.clone().addScaledVector(d, -fall.dot(d));
      if (across.lengthSq() < 0.02) across.crossVectors(UP, d);
      v = across.normalize(); axis.crossVectors(d, v);
    }
    if (thrust) axis.crossVectors(d, UP);
    axis.normalize();
    // `short`: how far out of reach the fist is as the body stands now.
    return { G, d, C, n: lie, v, axis, thrust, S, short: G.distanceTo(S) - R, step };
  };

  // Put the weapon where it should be: the fist at P, the blade along d, its edge turned `own` of the way toward `edge`.
  const grip = (P, d, edge, own, pole) => {
    let along = P.clone().sub(wp(lead.upper)).normalize(), q = null;
    for (let i = 0; i < 3; i++) {
      const f = along.clone().addScaledVector(d, -along.dot(d));
      if (f.lengthSq() < 1e-4) f.copy(pole).addScaledVector(d, -pole.dot(d));
      f.normalize();
      if (own > 0 && edge) { f.lerp(edge, own).addScaledVector(d, -f.dot(d)); if (f.lengthSq() < 1e-4) f.copy(edge); f.normalize(); }
      q = handQuat(lead, f, d);
      reach(lead, P.clone().sub(lead.gripL.clone().applyQuaternion(q)), pole);
      along = lead.foreL.clone().applyQuaternion(wq(lead.fore));
    }
    setHand(lead, q);
  };
  const armQ = A => [wq(A.upper), wq(A.fore), wq(A.hand)];
  const blendArm = (A, from, to, w) => [A.upper, A.fore, A.hand].forEach((b, i) => setWorld(b, from[i].clone().slerp(to[i], w)));
  const relQ = A => { const c = wq(A.chest).invert(); return armQ(A).map(q => c.clone().multiply(q)); };
  const absQ = (A, rel) => { const c = wq(A.chest); return rel.map(q => c.clone().multiply(q)); };

  /**
   * Start a blow at the other fighter. `plan`: tc (when it lands), zone, side (1 from the weapon side, -1 from across the
   * body), outcome (clean, blocked, parried, missed, glanced, foul), hands (1 for a one-handed blow with a two-handed sword).
   */
  me.strike = plan => {
    const level = LEVEL[plan.zone] || "mid", blow = BLOWS[style][plan.side > 0 ? "fore" : "back"][level];
    const busy = me.act && me.act.until ? me.act.until : -Infinity;
    const low = level === "low";
    me.next = { kind: "strike", plan, blow, level, tc: plan.tc, t0: Math.max(plan.tc - tempo.wind - tempo.swing, busy), coil: plan.side > 0 ? -0.45 : 0.3, land: plan.side > 0 ? 0.4 : -0.25, lean: low ? 0.3 : 0.14, dip: (low ? 0.07 : 0.015) * k, until: plan.tc + tempo.rebound };
  };
  /** Get ready for the other fighter's blow: bring the shield or the blade across, give ground, or be caught out. */
  me.defend = plan => {
    const o = me.opponent, lvl = LEVEL[plan.zone] || "mid", from = BLOWS[o.style][plan.side > 0 ? "fore" : "back"][lvl];
    // The other fighter's weapon side is this fighter's shield side.
    const g = { plan, tc: plan.tc, fall: from.fall, rim: null, parry: false, offer: false, part: shaft ? handsAt / 2 / me.tip : 0.38, gave: 0, way: 0, open: 0, up: 0 };
    if (plan.outcome === "blocked" && rim) g.rim = "pick";
    else if (plan.outcome === "parried" || (plan.outcome === "blocked" && !rim)) g.parry = true;
    else if ((plan.zone === "arms" || plan.zone === "hands") && plan.outcome !== "missed") g.parry = g.offer = true;
    // A blow that lands on the weapon side finds that shoulder coming forward.
    if (plan.side < 0 && (plan.outcome === "clean" || plan.outcome === "glanced" || plan.outcome === "foul")) g.open = 0.4;
    me.guardNext = g;
  };
  /** A blow has landed on this fighter: the body rocks away from it. */
  me.hurt = (zone, v, size) => {
    const axis = V().crossVectors(UP, v); if (axis.lengthSq() < 1e-4) axis.copy(facing()); axis.normalize();
    me.rock = { t: me.now, axis, size, head: zone === "head" || zone === "neck" };
  };

  // ---------- The weapon arm ----------
  // A place by the helmet for the fist (`at`: to the weapon side, up, forward), no further off than the arm reaches.
  const beside = (F, at) => {
    const p = me.helmet().addScaledVector(F.r, at[0] * k).addScaledVector(UP, at[1] * k).addScaledVector(F.f, at[2] * k);
    const d = p.clone().sub(F.S), far = a * 0.97;
    return d.length() > far ? F.S.clone().addScaledVector(d.normalize(), far) : p;
  };
  const guard = READY[style] || null;
  // The elbow of an arm that is not swinging: out to the side and down.
  const elbow = F => V().addScaledVector(F.r, 0.55).addScaledVector(UP, -0.75).addScaledVector(F.f, -0.2).normalize();
  const ready = F => {
    const sway = Math.sin(me.now * 1.7 + me.phase) * 0.02;
    grip(beside(F, guard.at), dirW(F, V(guard.point[0] + sway, guard.point[1], guard.point[2])).normalize(), F.f, 0.6, elbow(F));
  };
  // Whether the weapon, with the fist at G and the blade along D, would be inside something it has to stay out of: the
  // fighter's own helmet, trunk, legs, shield arm and shield always; with `them` (how much room to leave in metres, less
  // than nothing where the blade has just been on the armour) the other fighter's helmet, trunk, legs and shield as well.
  // The butt of a polearm, from below the other hand to its end: out of the helmet, the trunk and the thighs.
  const buttIn = (G, D) => {
    const b0 = G.clone().addScaledVector(D, handsAt - 0.1 * k), b1 = G.clone().addScaledVector(D, butt);
    for (const i of [0, 1, 3, 4]) { const [r0, r1, r] = me.solid[i]; if (apart(b0, b1, r0, r1) < r - (i === 1 ? 0.02 * k : 0)) return i; }
    return null;
  };
  const fouls = (G, D, them) => {
    const p = G.clone().addScaledVector(D, (two() ? 0.3 : 0.12) * k), q = G.clone().addScaledVector(D, me.tip);
    for (let i = 0; i < me.solid.length; i++) { const [r0, r1, r] = me.solid[i]; if (apart(p, q, r0, r1) < r + 0.012 * k) return `own ${i}`; }
    if (rim && me.inShield(G.clone().addScaledVector(D, -0.07 * k), q)) return "own shield";
    if (shaft) { const i = buttIn(G, D); if (i !== null) return `own butt ${i}`; }
    if (them !== null) {
      const o = me.opponent;
      for (const i of [0, 1, 3, 4]) { const [r0, r1, r] = o.solid[i]; if (apart(p, q, me.from(o, r0), me.from(o, r1)) < r + them) return `their ${i}`; }
      if (o.blocks && o.inShield(o.from(me, p), o.from(me, q), them < 0 ? 0 : 0.01)) return "their shield";
    }
    return null;
  };
  /** For the tests: what the weapon is inside just now, if anything. */
  me.fouled = them => { const w = weaponNow(); return fouls(w.G, w.d, them === undefined ? null : them); };
  // The fist keeps its distance from the fighter's own helmet, trunk, shoulder and legs, and from the face and the back
  // of the shield: a place for it that is too near is moved straight out to arm's room.
  const keepOff = G => {
    const p = G.clone();
    for (let i = 0; i < 5; i++) {
      const [r0, r1, r] = me.solid[i], ab = r1.clone().sub(r0), t = clamp(p.clone().sub(r0).dot(ab) / Math.max(ab.lengthSq(), 1e-9), 0, 1);
      const c = r0.clone().addScaledVector(ab, t), d = p.clone().sub(c), need = r + 0.085 * k;
      if (d.lengthSq() < need * need && d.lengthSq() > 1e-8) p.copy(c).addScaledVector(d.normalize(), need);
    }
    if (rim) {
      const h = slotS.object, q = h.worldToLocal(p.clone()), box = rim.box, { N, M, lo, hi } = rim.slab;
      const i = Math.floor((q.x - box.min.x) / (box.max.x - box.min.x) * N), j = Math.floor((q.y - box.min.y) / (box.max.y - box.min.y) * M);
      if (i >= 0 && j >= 0 && i < N && j < M && lo[j * N + i] !== Infinity) {
        const back = lo[j * N + i] - 0.08, front = hi[j * N + i] + 0.08;
        if (q.z > back && q.z < front) { q.z = q.z > (back + front) / 2 ? front : back; p.copy(h.localToWorld(q)); }
      }
    }
    return p;
  };
  // Turn the blade the least it takes to keep it out of all that. The turn is carried from one frame to the next, so a
  // blade that has to go round something slides round it and eases back, and does not jump.
  const steer = (G, D, them, dt) => {
    let best = me.turn ? D.clone().applyQuaternion(me.turn) : D;
    if (!fouls(G, best, them)) {
      if (me.turn) {
        const less = me.turn.clone().slerp(new Quaternion(), 1 - Math.exp(-dt / 0.05)), d = D.clone().applyQuaternion(less);
        if (!fouls(G, d, them)) { best = d; me.turn = d.angleTo(D) < 0.01 ? null : less; }
      }
      return best;
    }
    const e1 = V().crossVectors(best, Math.abs(best.y) < 0.9 ? UP : V(1, 0, 0)).normalize(), e2 = V().crossVectors(best, e1);
    for (let ang = 0.08; ang < 1.6; ang += 0.08) {
      let pick = null, least = Infinity;
      for (let j = 0; j < 12; j++) {
        const cand = turned(best, e1.clone().multiplyScalar(Math.cos(j * Math.PI / 6)).addScaledVector(e2, Math.sin(j * Math.PI / 6)), ang);
        if (fouls(G, cand, them)) continue;
        const far = cand.angleTo(D);
        if (far < least) { least = far; pick = cand; }
      }
      if (pick) { me.turn = new Quaternion().setFromUnitVectors(D, pick); return pick; }
    }
    return best;
  };
  // Move the shield by `delta` (metres, in the world) without turning it.
  const shiftShield = delta => {
    const spot = rim.centre, was = me.shieldPoint(spot), want = was.clone().add(delta), turn0 = wq(off.hand);
    const pole = wp(off.fore).sub(wp(off.upper)), W = wp(off.hand).add(delta);
    for (let i = 0; i < 3; i++) { reach(off, W, pole); setWorld(off.hand, turn0); W.add(want).sub(me.shieldPoint(spot)); }
  };

  // The shield keeps off the fighter's own legs and helmet. Carried over to its own side its lower end would stand in
  // the lead thigh, dropped to let a backhand over (`dropped`, 0 to 1) it would stand in the knee, and lifted to a high
  // blow its top would stand in the helmet. So it goes up off a leg, or forward when it has been dropped, and forward
  // off the helmet.
  const spare = V();
  const clearShield = (F, dt, dropped) => {
    const h = slotS.object; h.updateWorldMatrix(true, false);
    const skin = rim.skin.map(p => h.localToWorld(p.clone())), waist = wp(B.hip).y + 0.08 * k;
    const way = UP.clone().addScaledVector(F.f, 0.35).lerp(F.f.clone().addScaledVector(UP, 0.2), dropped).normalize();
    let lift = 0;
    for (const [a, b, R] of [[B.thigh[0], B.calf[0], 0.1 * k], [B.thigh[1], B.calf[1], 0.1 * k], [B.calf[0], B.foot[0], 0.075 * k], [B.calf[1], B.foot[1], 0.075 * k]]) {
      const from = wp(a), along = wp(b).sub(from), len = along.length(); along.divideScalar(len);
      for (const p of skin) {
        if (p.y > waist) continue;
        spare.copy(p).sub(from); spare.addScaledVector(along, -clamp(spare.dot(along), 0, len));
        const c = spare.lengthSq() - R * R;
        if (c < 0) { const d = spare.dot(way); lift = Math.max(lift, Math.sqrt(d * d - c) - d); }
      }
    }
    const need = way.multiplyScalar(Math.min(lift, 0.22 * k));
    B.head.updateWorldMatrix(true, false);
    const low = B.head.localToWorld(helm.low.clone()), top = B.head.localToWorld(helm.high.clone()).sub(low), tall = top.length(), R = helm.r + 0.01 * k;
    if (tall > 1e-6) top.divideScalar(tall);
    let fore = 0;
    for (const p of skin) {
      spare.copy(p).add(need).sub(low); spare.addScaledVector(top, -clamp(spare.dot(top), 0, tall));
      const c = spare.lengthSq() - R * R;
      if (c < 0) { const d = spare.dot(F.f); fore = Math.max(fore, Math.sqrt(d * d - c) - d); }
    }
    need.addScaledVector(F.f, Math.min(fore, 0.14 * k));
    me.clear = me.clear ? me.clear.lerp(need, 1 - Math.exp(-dt / 0.08)) : need;
    if (me.clear.lengthSq() > 4e-6) shiftShield(me.clear);
  };

  let holdQ = null;
  state.driver = (dt = 0) => {
    const now = me.now, F = frame(), o = me.opponent;
    // A one-handed sword stands cocked by the helmet between blows; other weapons are held the way the fighter holds them.
    if (guard) ready(F);
    holdQ = armQ(lead);
    const hold = weaponNow();
    if (me.next && now >= me.next.t0) { me.act = me.next; me.next = null; me.ctrl = null; }
    const act = me.act;
    // The stance turns the weapon shoulder back, which would leave the shield standing in front of it, in the weapon
    // arm's way, and a blow turns the trunk further. So the shield is carried over to its own side, as far as it takes
    // for its edge (the upper half, where the arm works) to stand clear of the weapon shoulder: it does not swing with
    // the body.
    if (rim && slotS.object && guard) {
      let most = -Infinity;
      for (const j of [0, 1, 2, 6, 7]) most = Math.max(most, me.shieldPoint(rim.at[j].p).sub(F.S).dot(F.r));
      const want = clamp(most + 0.07 * k, 0, 0.26 * k);
      me.aside = me.aside === undefined ? want : me.aside + (want - me.aside) * (1 - Math.exp(-dt / 0.08));
      if (me.aside > 0.002) shiftShield(F.r.clone().multiplyScalar(-me.aside));
    }

    // A buckler is held out at arm's length, but never past half way to the other fighter less a hand's breadth: as the
    // two close it is drawn back toward the chest, so the two bucklers do not stand in one another or in the other body.
    if (small && rim && slotS.object && o) {
      const mid = wp(B.spine2).lerp(me.from(o, o.chest()), 0.5);
      const want = clamp(me.shieldPoint(rim.centre).sub(mid).dot(F.f) + 0.12 * k, 0, 0.4 * k);
      me.drawn = me.drawn === undefined ? want : me.drawn + (want - me.drawn) * (1 - Math.exp(-dt / 0.1));
      if (me.drawn > 0.002) shiftShield(F.f.clone().multiplyScalar(-me.drawn));
    }

    // The shield arm: across to meet a blow that will be blocked, or out of the way of one that will land.
    if (me.guardNext && now >= me.guardNext.tc - 0.36) { me.guard = me.guardNext; me.guardNext = null; }
    const g = me.guard;
    if (g && now > g.tc + 0.5) me.guard = null;
    else if (g && rim && slotS.object) {
      const fall = theirFall(F, g), meet = me.meet(g.plan);
      if (g.rim === "pick") g.rim = pickRim(meet);
      const w = smooth((now - (g.tc - 0.34)) / 0.28) * (1 - smooth((now - g.tc - 0.12) / 0.36));
      if (g.rim) g.up = smooth((now - (g.tc - 0.34)) / 0.28);
      const spot = g.rim ? g.rim.p : rim.centre, was = me.shieldPoint(spot), hand0 = wp(off.hand), turn0 = wq(off.hand);
      let to;
      if (g.rim) {
        to = meet;
        if (now > g.tc) to.addScaledVector(fall, 0.05 * k * Math.exp(-(now - g.tc) / 0.08));
      } else {
        // Caught out: if the shield stands in the way of the blade as it will land, it has gone the wrong way. It is
        // carried across to one side or lifted, whichever takes it clear of the blade soonest, and only as far as that.
        const ways = [F.r, F.r.clone().negate(), UP];
        if (o.aim && now < g.tc + 0.1 && g.plan.outcome !== "missed") {
          const p = me.from(o, o.aim.G.clone().addScaledVector(o.aim.d, 0.12)), q = me.from(o, o.aim.G.clone().addScaledVector(o.aim.d, o.tip));
          if (me.inShield(p, q, 0.05)) {
            // Moving the shield one way is the same as moving the blade the other, as the shield sees it.
            const out = way => { let far = 0.03; while (far < 0.45 && me.inShield(p.clone().addScaledVector(way, -far), q.clone().addScaledVector(way, -far), 0.05)) far += 0.03; return far; };
            if (!g.way) g.way = 1 + ways.map(out).reduce((best, far, i, all) => far < all[best] - 1e-6 ? i : best, 0);
            g.need = Math.max(g.need || 0, Math.min(0.45, out(ways[g.way - 1]) + 0.02));
          }
        }
        g.gave += clamp((g.need || 0) - g.gave, 0, 2.4 * dt);
        to = was.clone().addScaledVector(ways[Math.max(g.way, 1) - 1], g.gave);
      }
      const want = was.clone().lerp(to, g.rim ? w : 1 - smooth((now - g.tc - 0.15) / 0.35));
      const pole = wp(off.fore).sub(wp(off.upper)), rel = wq(off.fore).invert().multiply(wq(off.hand));
      const W = hand0.clone().add(want).sub(was);
      for (let i = 0; i < 3; i++) {
        reach(off, W, pole);
        // The shield half follows the forearm and half keeps facing the way it did. One lifted or dropped out of the way
        // of a blow stays upright: a guard in the wrong place, not a shield waved about.
        setWorld(off.hand, wq(off.fore).multiply(rel).slerp(turn0, g.rim ? 0.55 : 0.92));
        W.add(want).sub(me.shieldPoint(spot));
      }
    }

    // The fighter's own backhand comes over the top of the shield, which drops to let it over.
    let dropped = 0;
    if (rim && slotS.object && act && act.kind === "strike" && act.blow.lower && !(me.guard && me.guard.rim)) {
      const tw = act.tc - tempo.swing, w = smooth((now - act.t0) / Math.max(0.05, tw - act.t0)) * (1 - smooth((now - Math.max(act.until, act.tc + tempo.rebound) - tempo.recover * 0.7) / 0.3));
      if (w > 0.001) shiftShield(V(0, -act.blow.lower * k * w, 0));
      dropped = w;
    }
    if (rim && slotS.object) clearShield(F, dt, dropped);
    me.solid = me.rods();

    // The weapon arm.
    const last = { q: me.lastQ || relQ(lead), w: me.lastW || { p: toF(F, hold.G), d: dirF(F, hold.d) } };
    me.aim = null; me.want = null;
    const ctrl = g && g.parry && !(act && now < act.until && now > act.tc - tempo.swing) ? "parry" : act ? "strike" : null;
    if (ctrl === "strike" && me.ctrl !== "strike") {
      // Taking the arm over (from the ready, from a parry, from the end of the last blow): start from where it is.
      act.from = last.q; act.tIn = now;
      if (now < act.tc - tempo.swing) { act.t0 = now; act.K0 = last.w; } else if (!act.K0) act.K0 = last.w;
    }
    if (ctrl !== "strike") me.turn = null;
    if (ctrl === "parry") parry(g, F, hold, now); else if (ctrl === "strike") strike(act, F, hold, now, dt);
    if (me.next && me.want === null) me.want = solve(me.next, F).step;
    me.ctrl = ctrl;
    // A one-handed blow with a two-handed sword (duel rule 2.1.4): the other hand leaves the grip as the sword is thrown,
    // is held in by the chest (down by the hip for a backhand, which is thrown across that side), and takes the grip
    // again as the sword comes home.
    const one = two() && !shaft && ctrl === "strike" && act.plan.hands === 1
      ? smooth((now - (act.tc - tempo.swing - 0.14)) / 0.14) * (1 - smooth((now - (act.until || act.tc + tempo.rebound) - 0.06) / 0.22)) : 0;
    if (two() && one < 1) tools.followHand();
    if (one > 0) {
      const on = armQ(off);
      const at = act.plan.side < 0 ? [0.03, -0.46, -0.06] : [0.22, -0.2, 0.08];
      tools.gripShaft(off, wp(off.upper).addScaledVector(F.f, at[0] * k).addScaledVector(UP, at[1] * k).addScaledVector(F.r, at[2] * k), V(0, 1, 0).addScaledVector(F.f, 0.25).normalize(), tools.body(off, tools.chestFrame(off), 0.6, -0.3, -1));
      if (one < 1) blendArm(off, on, armQ(off), one);
    }
    const w = weaponNow();
    me.lastQ = relQ(lead); me.lastW = { p: toF(F, w.G), d: dirF(F, w.d) };
  };

  const strike = (act, F, hold, now, dt) => {
    const tw = act.tc - tempo.swing, blow = act.blow, plan = act.plan;
    act.swinging = now >= tw;
    const c = solve(act, F);
    me.aim = c; me.want = c.step; act.short = c.short; act.step = c.step;
    const K2 = toF(F, c.G), back = dirF(F, c.v).multiplyScalar(-1);
    // The weapon drawn back for the blow: to its guard by the helmet (BLOWS), or beside the ribs for a thrust.
    const drawn = () => c.thrust ? { p: V(0.3, -0.25, -0.05), d: c.d } : { p: toF(F, beside(F, blow.at)), d: dirW(F, V(...blow.point)).normalize() };
    // The way the weapon turns between the guard and the blow. A sword whips round after the fist, the last of the way
    // in the line of the cut. A polearm turns the short way round: the head round one side, the butt round the other.
    const via = (d0, d1) => shaft ? slerpDir(d0, d1, 0.5) : turned(d1, c.axis, -1.25);
    let P, D, own = 1, out = 0, them = null, free = 0, still = false, away = 0;
    if (now < tw) {
      const u = smooth((now - act.t0) / Math.max(0.05, tw - act.t0)), to = drawn();
      P = act.K0.p.clone().lerp(to.p, u); D = slerpDir(dirW(F, act.K0.d).normalize(), to.d, u); own = u;
      act.K1 = { p: P.clone(), d: dirF(F, D) };
    } else if (now < act.tc) {
      if (!act.K1) { const to = drawn(); act.K1 = { p: to.p, d: dirF(F, to.d) }; }
      // The fist goes out ahead and the blade whips round after it, the last of the way in the line of the cut.
      const u = (now - tw) / tempo.swing, K1 = act.K1.p;
      P = bend(K1, K1.clone().add(K2).multiplyScalar(0.5).addScaledVector(back, 0.28), K2, Math.pow(u, 1.3));
      const d1 = dirW(F, act.K1.d).normalize();
      D = c.thrust ? c.d : bendDir(d1, via(d1, c.d), c.d, Math.pow(u, 1.9));
      them = 0.02 * k; free = smooth((u - 0.72) / 0.28);
    } else {
      const t = now - act.tc, stop = plan.outcome !== "missed" && plan.outcome !== "glanced";
      if (!act.landed) { act.landed = true; if (me.onLand) me.onLand(act, c); }
      const span = stop ? tempo.rebound : tempo.rebound * 1.9, b = easeOut(t / span);
      if (stop) { P = K2.clone().addScaledVector(back, 0.07 * b); D = c.thrust ? c.d : turned(c.d, c.axis, -0.16 * b); still = true; away = b; }
      else {
        // A blow that misses swings on through; one that only grazes skids off the armour. The fist follows only as far
        // as it can without running into the fighter's own legs, trunk or shield.
        const on = plan.outcome === "glanced" ? dirF(F, c.v.clone().addScaledVector(c.n, 1.1).normalize()) : back.clone().negate();
        // A polearm turns on less far (its butt comes round the other way), and not at all into the fighter's own body.
        const round = plan.outcome === "glanced" ? V().crossVectors(c.d, c.v.clone().addScaledVector(c.n, 1.1)).normalize() : c.axis, turn = shaft ? 0.4 : 0.75;
        const fist = far => fromF(F, K2.clone().addScaledVector(on, far)), room = far => { const p = fist(far); return !me.solid.some(([r0, r1, r]) => apart(p, p, r0, r1) < r + 0.09 * k) && !me.inShield(p, p, 0.08) && !me.inShield(F.S, p, 0.04) && !(shaft && (buttIn(p, turned(c.d, round, turn)) !== null || buttIn(fist(far / 2), turned(c.d, round, turn / 2)) !== null)); };
        if (act.far === undefined) { act.far = 0.24; while (act.far > 0.01 && !room(act.far)) act.far -= 0.06; act.far = Math.max(0, act.far); }
        P = K2.clone().addScaledVector(on, act.far * b); D = c.thrust ? c.d : turned(c.d, round, turn * b);
        // ... and the blade not on through the other fighter (a graze has first to leave the armour it skidded on).
        // A long weapon that has missed is kept right off them.
        if (plan.outcome === "missed" || t > 0.04) them = (two() && plan.outcome === "missed" ? 0.01 : -0.04) * k;
      }
      act.until = act.tc + span;
      if (t >= span) {
        // Back to the ready the way it came: round the weapon side or back over the shield, never through anything.
        if (!act.end) act.end = { p: P.clone(), d: dirF(F, D) };
        const home = toF(F, hold.G), E = act.end, De = dirW(F, E.d).normalize();
        out = smooth((t - span) / tempo.recover); still = false; them = (two() ? -0.01 : -0.04) * k;
        if (act.K1 && !c.thrust) {
          const s = 1 - out, K1 = act.K1.p, into = smooth((out - 0.3) / 0.7);
          P = bend(K1, K1.clone().add(E.p).multiplyScalar(0.5).addScaledVector(back, 0.28), E.p, Math.pow(s, 1.3)).lerp(home, into);
          const d1 = dirW(F, act.K1.d).normalize();
          D = slerpDir(bendDir(d1, via(d1, De), De, Math.pow(s, 1.9)), hold.d, into);
        } else {
          P = bend(E.p, E.p.clone().add(home).multiplyScalar(0.5).add(V(0.05, 0.12, 0.22)), home, out);
          D = bendDir(De, dirW(F, V(0.1, 0.8, 0.6)).normalize(), hold.d, out);
        }
        own = 1 - out;
      }
    }
    const G = fromF(F, P);
    // (A stopped blow springs back off what it hit, but not into the fighter's own body.)
    if (!still && free < 1) G.lerp(keepOff(G), 1 - free); else if (still && away > 0) G.lerp(keepOff(G), away);
    // The blade is steered round whatever is in its way, except where it has to be exact: the last of the swing eases onto
    // the line of the cut, and a blow that has just been stopped is left where it was stopped.
    if (still || free >= 1) me.turn = null;
    else if (!c.thrust || now >= act.tc) { const kept = steer(G, D, them, dt); D = free > 0 ? slerpDir(kept, D, free) : kept; }
    const edge = V().crossVectors(c.axis, D).normalize();
    // Two hands on the weapon keep the leading elbow down and out, clear of the face.
    grip(G, D, c.thrust ? null : edge, own, two() ? elbow(F) : edge.clone().multiplyScalar(-0.7).addScaledVector(UP, -0.6).normalize().lerp(elbow(F), out).normalize());
    const mine = armQ(lead), into = smooth((now - act.tIn) / 0.12);
    if (into < 1) blendArm(lead, absQ(lead, act.from), mine, into);
    if (out > 0.8) blendArm(lead, armQ(lead), holdQ, smooth((out - 0.8) / 0.2));
    if (out >= 1) { me.act = null; me.turn = null; }
  };

  // The blade brought across to meet the other fighter's blow before it lands.
  const parry = (g, F, hold, now) => {
    if (!g.from) { g.from = me.lastQ || relQ(lead); g.t0 = Math.max(now, g.tc - 0.3); }
    const fall = theirFall(F, g);
    let d, G;
    if (g.offer) {
      // Caught reaching: the arm is out in front when the blow comes down on it, and is knocked away.
      G = fromF(F, OFFER.p); d = dirW(F, OFFER.d);
      if (now > g.tc) G.addScaledVector(me.zone(g.plan.zone, g.plan.side).n, -0.07 * k * Math.sin(Math.min(Math.PI, (now - g.tc) * 14)));
    } else {
      const Q = me.parryAt(g.plan, fall), reachTo = me.tip * g.part, home = F.S.clone().addScaledVector(F.f, 0.5 * a).addScaledVector(UP, 0.02 * a);
      const cross = V().crossVectors(F.f.clone().negate(), fall).normalize();
      if (shaft) {
        // A polearm meets the blow with the shaft between the two hands, its head kept up (or out to the weapon side
        // where the shaft is laid level over the helmet), and the leading hand no further out than it can reach.
        d = cross.clone(); if (d.y + d.dot(F.r) * 0.4 < 0) d.negate();
        G = Q.clone().addScaledVector(d, -reachTo);
        if (G.distanceTo(F.S) > a * 0.92) G.sub(F.S).setLength(a * 0.92).add(F.S);
      } else {
        d = cross; G = Q.clone().addScaledVector(d, -reachTo);
        const other = Q.clone().addScaledVector(d, reachTo);
        if (other.distanceTo(home) < G.distanceTo(home)) { d = cross.clone().negate(); G = other; }
        if (G.distanceTo(F.S) > a * 0.95) { d = Q.clone().sub(home).normalize(); G = Q.clone().addScaledVector(d, -reachTo); }
      }
      if (now > g.tc) G.addScaledVector(fall, 0.04 * k * Math.exp(-(now - g.tc) / 0.08));
    }
    grip(G, d, null, 0, V().addScaledVector(F.r, 0.5).addScaledVector(UP, -0.8).normalize());
    const mine = armQ(lead), into = smooth((now - g.t0) / Math.max(0.08, g.tc - 0.05 - g.t0)), out = smooth((now - g.tc - 0.12) / 0.32);
    g.up = into;
    if (into < 1) blendArm(lead, absQ(lead, g.from), mine, into);
    if (out > 0) blendArm(lead, armQ(lead), holdQ, out);
    if (out >= 1) g.parry = false;
  };

  /** One step: where the trunk is in its blow, the feet, then the fighter itself. */
  me.update = (dt, now) => {
    me.now = now;
    const act = me.act, g = me.guard;
    // Where the trunk is in a blow at time t. The body goes first: it sinks and coils as the weapon is drawn back, starts
    // to unwind a moment before the arm does, and is round before the blow lands.
    const trunk = t => {
      let twist = 0, lean = 0, dip = 0;
      if (act && act.kind === "strike") {
        const tw = act.tc - tempo.swing - 0.04;
        if (t < tw) { const u = smooth((t - act.t0) / Math.max(0.05, tw - act.t0)); twist = act.coil * u; lean = act.lean * 0.3 * u; dip = act.dip * 0.5 * u; }
        else if (t < act.tc) { const u = smooth((t - tw) / (tempo.swing + 0.02)); twist = act.coil + (act.land - act.coil) * u; lean = act.lean * (0.3 + 0.7 * u); dip = act.dip * (0.5 + 0.5 * u); }
        else { const u = 1 - smooth((t - act.tc - tempo.rebound) / tempo.recover); twist = act.land * u; lean = act.lean * u; dip = act.dip * u; }
      }
      return { twist, lean, dip };
    };
    let { twist, lean, dip } = trunk(now), hips = trunk(now + 0.06).twist;
    if (g && g.open) { const more = g.open * smooth((now - g.tc + 0.32) / 0.24) * (1 - smooth((now - g.tc - 0.15) / 0.4)); twist += more; hips += more; }
    if (g && g.plan.outcome === "missed") { const u = smooth((now - g.tc + 0.3) / 0.22) * (1 - smooth((now - g.tc - 0.1) / 0.4)); lean -= 0.22 * u; }
    if (g && g.plan.zone === "legs" && g.plan.outcome === "blocked") { const u = smooth((now - g.tc + 0.3) / 0.22) * (1 - smooth((now - g.tc - 0.1) / 0.4)); dip += 0.06 * k * u; lean += 0.12 * u; }
    // A target the arm cannot quite reach: the weight goes onto the front foot and the body leans in after it.
    if (act && act.kind === "strike" && now < act.tc + tempo.rebound) me.push = clamp(me.push + clamp((act.step || 0) - Math.max(0, me.room || 0), -0.3, 0.3) * dt * 14, 0, 0.14 * k);
    else me.push *= Math.exp(-dt / 0.15);
    // Bending to pick a dropped weapon up again.
    if (me.lost) { const u = smooth((now - me.lost.back + 0.6) / 0.35) * (1 - smooth((now - me.lost.back) / 0.3)); lean += 0.5 * u; dip += 0.06 * k * u; }
    const kf = 1 - Math.exp(-dt / 0.02);
    me.twist += (twist - me.twist) * kf; me.hips += (hips - me.hips) * kf; me.lean += (lean - me.lean) * kf; me.dip += (dip - me.dip) * kf;
    me.settle(dt);
    fighter.update(dt);
    if (outfit) outfit.update(dt);
    if (me.lost) dropStep(now);
  };
  /** The weapon slips out of the hand at `at` and lies on the floor; the fighter bends and has it back at `back`. */
  me.drop = (at, back) => { me.lost = { at, back, body: null }; };
  const dropStep = now => {
    const L = me.lost, h = slotW.object;
    if (!h || now < L.at) return;
    if (!L.body) {
      // A copy takes the weapon's place in the scene and falls; the one in the hand is hidden until it is picked up.
      h.updateWorldMatrix(true, true);
      L.body = h.clone(true);
      opts.scene.add(L.body);
      h.matrixWorld.decompose(L.body.position, L.body.quaternion, L.body.scale);
      L.p0 = L.body.position.clone(); L.q0 = L.body.quaternion.clone();
      const d = V(0, 1, 0).applyQuaternion(L.q0).setY(0); if (d.lengthSq() < 1e-4) d.copy(facing()); d.normalize();
      L.q1 = new Quaternion().setFromUnitVectors(V(0, 1, 0), d);
      L.p1 = L.p0.clone().addScaledVector(facing(), 0.22 * k).setY(0.03 * k);
      h.visible = false;
    }
    const u = clamp((now - L.at) / 0.4, 0, 1);
    L.body.position.lerpVectors(L.p0, L.p1, u); L.body.position.y = L.p0.y + (L.p1.y - L.p0.y) * u * u;
    L.body.quaternion.slerpQuaternions(L.q0, L.q1, Math.min(1, u * 1.25));
    if (now >= L.back) { opts.scene.remove(L.body); h.visible = true; me.lost = null; }
  };
  /** Draw-time only: the body as wide as its weight makes it. */
  me.wide = on => { pawn.scale.set(on ? me.girth : 1, 1, on ? me.girth : 1); };
  me.solid = me.rods();
  return me;
}

// ---------- Two fighters in the list ----------

const NEUTRAL = { one: 1.5, blade: 1.95, polearm: 2.3 }, LEAST = { one: 1.02, blade: 1.3, polearm: 1.55 };
// How fast a fighter slips back out of a blow that is going to miss, in metres a second: further from a longer weapon.
const SLIP = { one: 0.75, blade: 0.95, polearm: 1.05 };
const FOULS = { neck: "neck", "base of the skull": "neck", "back of the knee": "knee", groin: "groin", foot: "foot", thrust: "thrust" };

/**
 * Keeps two duellists facing each other: how far apart they stand, who steps in to strike and who gives ground, a slow
 * circling, and the hand-off of each blow of a rolled duel (duel.mjs) to the fighter who throws it and the one who meets it.
 * `opts.random` is a 0-to-1 stream for the circling; `opts.onLand(event, point, by)` hears each blow as it lands.
 */
export function createBout(A, B, opts = {}) {
  const pair = [A, B], random = opts.random || Math.random, k = (A.k + B.k) / 2;
  A.opponent = B; B.opponent = A;
  const neutral = NEUTRAL[A.style] * k;
  const ring = { th: 0, a: -neutral / 2 - 0.2, b: neutral / 2 + 0.2, spin: 0, spinTo: 0, next: 0, apart: 0.25 };
  const dir = () => V(Math.cos(ring.th), 0, -Math.sin(ring.th));
  const put = () => {
    const d = dir();
    A.pawn.position.set(d.x * ring.a, 0, d.z * ring.a); A.pawn.rotation.y = Math.atan2(d.x, d.z);
    B.pawn.position.set(d.x * ring.b, 0, d.z * ring.b); B.pawn.rotation.y = Math.atan2(-d.x, -d.z);
  };
  put();
  for (const f of pair) f.place(f.pawn.position.x, f.pawn.position.z, f.pawn.rotation.y);
  const bout = { ring, pair, apart: 0.25 };
  /** Stand further apart (between rounds, before the start) or close to fighting distance. */
  bout.stand = apart => { ring.apart = apart; };
  /** Hand a blow of the duel to both fighters. `tc` is when it lands on the bout's own clock. */
  bout.blow = (e, tc) => {
    const plan = { tc, zone: e.outcome === "foul" ? FOULS[e.foul] || "torso" : e.zone, side: e.flank === "far" ? -1 : 1, outcome: e.outcome, hands: e.hands, points: e.points, event: e };
    pair[e.by].strike(plan); pair[1 - e.by].defend(plan);
  };
  for (const f of pair) f.onLand = (act, c) => {
    const o = f.opponent, e = act.plan;
    if (e.outcome === "clean" || e.outcome === "foul") o.hurt(e.zone, c.v, e.outcome === "foul" ? 0.2 : 0.1 + 0.05 * (e.points || 1));
    else if (e.outcome === "glanced") o.hurt(e.zone, c.v, 0.04);
    if (opts.onLand) opts.onLand(e, f.seen(c.C), pair.indexOf(f), c);
  };
  bout.update = (dt, now) => {
    // Closing and opening the distance. A fighter in a blow goes where the blow needs; the other holds, or slips back
    // from a blow that is going to miss; otherwise both drift to just out of reach.
    const gap = ring.b - ring.a, want = neutral + ring.apart;
    const move = [0, 0];
    pair.forEach((f, i) => {
      const o = pair[1 - i];
      if (f.want !== null && f.want !== undefined) move[i] = clamp(f.want / 0.12, -1.8, 1.8);
      else if (o.want !== null && o.want !== undefined) move[i] = f.guard && f.guard.plan.outcome === "missed" && now < f.guard.tc ? -SLIP[A.style] : 0;
      else move[i] = clamp((gap - want) / 0.5, -0.8, 0.8) * 0.5;
    });
    ring.a += move[0] * dt; ring.b -= move[1] * dt;
    const least = LEAST[A.style] * k;
    A.room = B.room = gap - least;
    if (ring.b - ring.a < least) { const push = (least - (ring.b - ring.a)) / 2; ring.a -= push; ring.b += push; }
    const mid = (ring.a + ring.b) / 2, slide = clamp(-mid, -0.5 * dt, 0.5 * dt);
    ring.a += slide; ring.b += slide;
    // Circling: slow, changing its mind every few seconds, and never so far round that one fighter hides the other.
    if (now >= ring.next) { ring.next = now + 2.5 + random() * 3; ring.spinTo = random() < 0.3 ? 0 : (random() - 0.5) * 0.4; }
    const busy = pair.some(f => f.want !== null && f.want !== undefined);
    ring.spin += ((busy ? 0 : ring.spinTo) - ring.spin) * (1 - Math.exp(-dt / 0.4));
    if (Math.abs(ring.th) > 0.5 && ring.spin * ring.th > 0) ring.spinTo = -ring.spinTo;
    ring.th += ring.spin * dt;
    put();
    A.update(dt, now); B.update(dt, now);
  };
  return bout;
}
