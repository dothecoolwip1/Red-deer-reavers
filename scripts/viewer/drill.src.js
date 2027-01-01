// Pell work for the 3D viewer (fighter3d.src.js). Slash and Chop are not recorded moves: the fighter takes a fighting
// stance in front of a pell (a striking post) and throws real blows at it. The legs, the trunk and the arms are placed
// every frame: the feet stay planted and step when the body moves, the weapon is drawn back to a guard and swung to the
// exact place it lands on the post, and it is kept out of the fighter's own helmet, body, legs and shield all the way.
// rig.src.js builds the fighter and holds the gear; this file drives it while a drill is on.
// The striker was first written for one fighter set against another, so what it strikes is its `opponent` (here always
// the post) and a few branches allow for a blow that misses or glances; a drill only ever throws clean blows.
import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector2, Vector3 } from "three";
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
  one: { wind: 0.3, swing: 0.15, stick: 0.05, rebound: 0.1, recover: 0.32, reach: 0.92, sweet: 0.8, half: 0.022 },
  blade: { wind: 0.32, swing: 0.17, stick: 0.05, rebound: 0.1, recover: 0.34, reach: 0.8, sweet: 0.74, half: 0.022 },
  polearm: { wind: 0.42, swing: 0.21, stick: 0.06, rebound: 0.12, recover: 0.42, reach: 0.78, sweet: 0.86, half: 0.05 }
};
// Where the fist likes to be when a blow lands (`hand`), as [to the weapon side, up, forward] from the weapon shoulder in
// arm lengths, and `fall`, the way the blade is moving as it comes down on the top of the post (a blow on the side of the
// post arrives square to it instead). `fore` blows come from the weapon side, `back` blows from across the body.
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
// on a 1.8 m fighter from the middle of the chest at shoulder height (the height is scaled down for arms shorter than
// 0.63 m, which cannot hold the shaft that far below the leading fist). A forehand brings the head round the weapon side
// and the butt round the other, to beside the leading hip; a backhand the other way, the butt to the weapon-side ribs,
// above the rear thigh. Between blows it is carried across the body, head up by the weapon shoulder, butt outside the
// leading hip.
const BLOWS = {
  one: {
    fore: { top: { at: [0.15, 0.15, -0.02], point: [0.1, 0.74, -0.66], hand: [0, 0.5, 0.87], fall: [0, -1, 0.3] }, high: { at: [0.25, -0.02, -0.06], point: [0.35, 0.62, -0.7], hand: [0.05, 0.22, 1], fall: [-0.55, -0.75, 0.35] }, mid: { at: [0.29, -0.1, -0.08], point: [0.5, 0.5, -0.7], hand: [0.2, -0.1, 1], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.29, -0.1, -0.08], point: [0.5, 0.55, -0.67], hand: [0.3, -0.6, 0.75], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.02, 0.02, 0.21], point: [-0.6, 0.75, -0.28], hand: [-0.1, 0.32, 1], fall: [0.55, -0.75, 0.35], lower: 0.1 }, mid: { at: [-0.02, 0, 0.21], point: [-0.62, 0.74, -0.25], hand: [-0.12, 0.25, 1], fall: [0.7, -0.6, 0.35], lower: 0.18 }, low: { at: [-0.02, 0, 0.21], point: [-0.62, 0.74, -0.25], hand: [-0.05, 0.02, 1], fall: [0.7, -0.6, 0.35], lower: 0.25 } }
  },
  blade: {
    fore: { top: { at: [0.05, 0.17, 0.08], point: [0.05, 0.8, -0.6], hand: [-0.25, 0.42, 0.9], fall: [0, -1, 0.3] }, high: { at: [0.2, -0.16, 0.06], point: [0.3, 0.82, -0.48], hand: [-0.25, 0.15, 0.95], fall: [-0.55, -0.75, 0.35] }, mid: { at: [0.22, -0.18, 0.04], point: [0.45, 0.74, -0.5], hand: [-0.2, -0.1, 0.95], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.22, -0.18, 0.04], point: [0.45, 0.74, -0.5], hand: [-0.1, -0.62, 0.75], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.18, -0.14, 0.14], point: [-0.35, 0.82, -0.45], hand: [-0.22, -0.12, 0.95], fall: [0.55, -0.75, 0.35] }, mid: { at: [-0.2, -0.16, 0.14], point: [-0.5, 0.74, -0.45], hand: [-0.45, -0.1, 0.95], fall: [0.9, -0.2, 0.35] }, low: { at: [-0.2, -0.16, 0.14], point: [-0.5, 0.74, -0.45], hand: [-0.3, -0.62, 0.78], fall: [0.7, -0.6, 0.35] } }
  },
  polearm: {
    fore: { top: { at: [0.2, 0.0, 0.04], point: [0.2, 0.84, -0.5], hand: [-0.17, -0.3], fall: [0, -1, 0.3] }, high: { at: [0.24, -0.2, 0.02], point: [0.55, 0.6, -0.58], hand: [-0.2, -0.3], fall: [-0.45, -0.8, 0.35] }, mid: { at: [0.24, -0.22, 0.02], point: [0.7, 0.45, -0.55], hand: [-0.2, -0.3], fall: [-0.9, -0.2, 0.35] }, low: { at: [0.24, -0.2, 0.02], point: [0.6, 0.6, -0.53], hand: [-0.2, -0.18], fall: [-0.7, -0.6, 0.35] } },
    back: { high: { at: [-0.16, -0.2, 0.14], point: [-0.5, 0.65, -0.57], hand: [0.24, -0.24], fall: [0.45, -0.8, 0.35] }, mid: { at: [-0.16, -0.22, 0.14], point: [-0.68, 0.48, -0.55], hand: [0.24, -0.3], fall: [0.9, -0.2, 0.35] }, low: { at: [-0.16, -0.2, 0.14], point: [-0.55, 0.62, -0.56], hand: [0.24, -0.18], fall: [0.7, -0.6, 0.35] } }
  }
};
// At the ready. The one-handed sword: cocked over the weapon shoulder, the fist by the cheek, the blade up and back. The
// polearm: carried across the body, the leading fist in front of the weapon-side chest, the head up past that shoulder.
const READY = { one: { at: [0.25, -0.1, 0], point: [0.3, 0.8, -0.52] }, polearm: { at: [0.2, -0.34, 0.26], point: [0.7, 0.68, -0.05] } };
// The fighting stance: how far the body is turned (the weapon shoulder back), where the feet stand as [forward, to the
// shield side] in leg lengths, and how far the knees are bent (of the fighter's height).
const STANCE = {
  one: { yaw: -0.42, lead: [0.3, 0.2], rear: [-0.3, -0.2], crouch: 0.05 },
  blade: { yaw: -0.3, lead: [0.28, 0.18], rear: [-0.3, -0.2], crouch: 0.045 },
  polearm: { yaw: -0.5, lead: [0.32, 0.18], rear: [-0.32, -0.22], crouch: 0.05 }
};

/**
 * Sets a fighter (rig.src.js: 1.8 m tall in a scene measured in metres, standing in `opts.core` inside `opts.pawn`) up to
 * strike a post. Everything is measured here with the gear the fighter holds now, so it is built again when the gear
 * changes. `opts.idle` names the move that plays underneath. Returns null where the skeleton or what is in the hands
 * cannot do it: it takes a weapon in the right hand, or in the left hand alone (that fighter strikes left-handed).
 */
function createStriker(fighter, opts) {
  const { pawn, core } = opts;
  const { model, state, arms, tools, clips } = fighter;
  const { wq, wp, setWorld, reach, setHand, handQuat } = tools;
  // The weapon hand is the right one. A fighter with a weapon in the left hand and nothing in the right strikes left-handed:
  // everything below is the same the other way round (`hs`).
  const armed = slot => !!(slot.object && slot.item && slot.box && slot.item.kind !== "shield" && slot.item.kind !== "buckler");
  const lefty = !state.slots.right.object && armed(state.slots.left), hs = lefty ? -1 : 1;
  const slotW = lefty ? state.slots.left : state.slots.right, slotS = lefty ? state.slots.right : state.slots.left;
  const named = name => model.getObjectByName(name);
  const B = {
    hip: named("Hip"), waist: named("Waist"), spine1: named("Spine01"), spine2: named("Spine02"), head: named("Head"),
    thigh: [named("L_Thigh"), named("R_Thigh")], calf: [named("L_Calf"), named("R_Calf")], foot: [named("L_Foot"), named("R_Foot")]
  };
  const lead = lefty ? arms.left : arms.right, off = lefty ? arms.right : arms.left;
  if (!armed(slotW) || !lead || !off || [B.hip, B.waist, B.spine1, B.spine2, B.head, ...B.thigh, ...B.calf, ...B.foot].some(b => !b)) return null;
  const style = slotW.item.kind === "polearm" ? "polearm" : slotW.item.twoHanded ? "blade" : "one";
  const k = fighter.height / 1.8, tempo = TEMPO[style], stance = STANCE[style];
  const neck = B.head.parent && B.head.parent.isBone && B.head.parent !== B.spine2 ? B.head.parent : null;

  // Everything below is measured with the fighter standing at rest at the middle of the floor, facing +Z.
  pawn.position.set(0, 0, 0); pawn.rotation.set(0, 0, 0); core.position.set(0, 0, 0); core.rotation.set(0, 0, 0);
  state.pose = state.driver = null;
  state.rest.apply();
  pawn.updateMatrixWorld(true);
  const F0 = V(0, 0, 1);
  const legs = [0, 1].map(i => {
    const down = wp(B.calf[i]).sub(wp(B.thigh[i])).normalize();
    const L = tools.limb(B.thigh[i], B.calf[i], B.foot[i], V().crossVectors(F0, down));
    return Object.assign(L, { footRest: wq(B.foot[i]), ankle: wp(B.foot[i]).y, len: L.L1 + L.L2 });
  });
  const leg = (legs[0].len + legs[1].len) / 2, a = lead.L1 + lead.L2;
  const headFwd = F0.clone().applyQuaternion(wq(B.head).invert());
  const spine = [[B.waist, 0.34], [B.spine1, 0.33], [B.spine2, 0.33]];

  const me = {
    pawn, core, fighter, k, style, tempo, opponent: null, now: 0,
    twist: 0, hips: 0, lean: 0, dip: 0, want: null, aim: null, act: null
  };

  // ---------- The feet ----------
  // (The leading foot is the one on the shield side: the left foot of a right-handed fighter. Left foot first here.)
  const foot = (home, turn) => ({ at: V(), yaw: 0, home: [home[0], home[1] * hs], turn: turn * hs, step: null, lift: 0 });
  const feet = lefty ? [foot(stance.rear, -0.7), foot(stance.lead, 0.15)] : [foot(stance.lead, 0.15), foot(stance.rear, -0.7)];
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
  const pose = () => {
    const fw = facing(), over = V().crossVectors(UP, fw);
    for (const [b, share] of spine) {
      let q = yawQ(hs * me.twist * 0.7 * share).multiply(wq(b));
      if (me.lean) q = new Quaternion().setFromAxisAngle(over, me.lean * 0.7 * share).multiply(q);
      setWorld(b, q);
    }
    // The helmet keeps looking at the pell whatever the shoulders do.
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
  me.from = (other, p) => p;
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
  // A weapon file does not always stand straight in the fist, or with its edge to the front: the longsword leans, a
  // sword's blade can be a third of a turn round, the bit of the axe can look anywhere. So the weapon is measured as it
  // hangs in the hand: the line from the grip up the handle and the blade, and the way its edge (or the bit of an axe)
  // stands out from that line. For as long as the drill has the body the weapon is turned in the fist (`fit`) until that
  // line runs along the knuckles and the edge looks the way the fingers do, which is how a blow is thrown. A weapon with a
  // head lands with the head: `head.at` along the line, its edge `head.out` off it.
  const shape = (() => {
    const h = slotW.object, kept = h.userData.drill;
    // (Measured as the weapon was attached: a drill before this one may have left it turned.)
    if (kept) for (const [c, at, turn] of kept.parts) { c.position.copy(at); c.quaternion.copy(turn); }
    h.updateWorldMatrix(true, true);
    const pts = [], p = V();
    h.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i++) pts.push(h.worldToLocal(p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).clone()); });
    const top = slotW.box.max.y, lo = V(Infinity, 0, Infinity), hi = V(-Infinity, 0, -Infinity);
    for (const q of pts) if (q.y > top * 0.3 && q.y < top * 0.5) { lo.x = Math.min(lo.x, q.x); lo.z = Math.min(lo.z, q.z); hi.x = Math.max(hi.x, q.x); hi.z = Math.max(hi.z, q.z); }
    const axis = lo.x === Infinity ? V(0, 1, 0) : V((lo.x + hi.x) / 2, top * 0.4, (lo.z + hi.z) / 2).normalize();
    let tip = 0, butt = 0, far = 0;
    const out = V();
    for (const q of pts) {
      const along = q.dot(axis);
      tip = Math.max(tip, along); butt = Math.min(butt, along);
      if (along < top * 0.45) continue;
      const off = q.clone().addScaledVector(axis, -along);
      if (off.lengthSq() > far * far) { far = off.length(); out.copy(off); }
    }
    const edge = far > 1e-4 ? out.normalize() : V(0, 0, 1);
    let back = 0, sum = 0, n = 0;
    for (const q of pts) {
      const along = q.dot(axis);
      if (along < top * 0.45) continue;
      const e = q.dot(edge);
      back = Math.max(back, -e);
      if (e > far * 0.7) { sum += along; n++; }
    }
    // Where the knuckles run and the fingers point, in the weapon's holder.
    const laid = handQuat(lead, V(0, 0, 1), V(0, 1, 0)).multiply(wq(lead.hand).invert()).multiply(h.getWorldQuaternion(new Quaternion())).invert();
    const knuckles = V(0, 1, 0).applyQuaternion(laid), fingers = V(0, 0, 1).applyQuaternion(laid);
    // A blade with two edges alike leads with whichever is nearer.
    const lopsided = far > back * 1.3 + 0.008 * k;
    if (!lopsided && edge.dot(fingers) < 0) edge.negate();
    const to = new Matrix4().makeBasis(V().crossVectors(knuckles, fingers), knuckles, fingers), from = new Matrix4().makeBasis(V().crossVectors(axis, edge), axis, edge);
    const fit = new Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
    const parts = kept ? kept.parts : h.children.map(c => [c, c.position.clone(), c.quaternion.clone()]);
    h.userData.drill = { parts, w: kept ? kept.w : 0 };
    return { tip, butt, fit, parts, head: far > 0.07 * k && n ? { at: sum / n, out: far * 0.92 } : null, axis, edge, far, back, knuckles, fingers };
  })();
  me.shape = shape;
  // Turn the weapon in the fist: `w` of the way (0 as it was attached, 1 as a blow is thrown).
  const fitWeapon = w => {
    const turn = new Quaternion().slerp(shape.fit, w);
    for (const [c, at, was] of shape.parts) { c.position.copy(at).applyQuaternion(turn); c.quaternion.copy(turn).multiply(was); }
    slotW.object.userData.drill.w = w;
  };
  me.fit = slotW.object.userData.drill.w;
  fitWeapon(me.fit);
  /** While the drill does not have the body the weapon turns back to how it was attached. */
  me.unfit = dt => { if (me.fit > 0) { me.fit = Math.max(0, me.fit - dt / 0.3); fitWeapon(smooth(me.fit)); } };
  me.tip = shape.tip;
  const two = () => tools.two;
  // A polearm reaches back past the leading fist: its other hand holds it `handsAt` along (minus), and the butt ends at
  // `butt`. A sword's pommel is in the other hand, so it has no butt to look after.
  const handsAt = two() ? two().gap : 0, butt = shape.butt, shaft = !!two() && butt < handsAt - 0.12;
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
  const small = !!(slotS.item && slotS.item.kind === "buckler");
  /** The middle of the chest. */
  me.chest = () => wp(B.spine2);
  me.settle = dt => {
    core.rotation.set(me.lean * 0.3, hs * (stance.yaw + me.hips * 0.3), 0);
    const base = stance.crouch * fighter.height + me.dip;
    me.crouch += clamp(clamp(me.sink || 0, base, base + 0.06 * k) - me.crouch, -dt * 0.5, dt * 0.9);
    core.position.y = -me.crouch + Math.sin(me.now * 2.1 + me.phase) * 0.004 * k;
    core.position.z = me.push;
    stepFeet(dt);
  };
  me.crouch = stance.crouch * fighter.height; me.phase = 0; me.push = 0;
  state.pose = pose;
  me.place(0, 0, 0);
  me.settle(0);
  fighter.update(0); me.settle(0); fighter.update(0);

  // ---------- The helmet, measured on the armour itself: everything above the chin within a hand of the neck ----------
  let helm = null;
  {
    pawn.updateMatrixWorld(true);
    const p = V(), chin = wp(B.head).addScaledVector(UP, 0.05 * k), hat = { lo: V(Infinity, Infinity, Infinity), hi: V(-Infinity, -Infinity, -Infinity) };
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const count = mesh.geometry.attributes.position.count, stride = Math.max(1, Math.floor(count / 70000));
      for (let v = 0; v < count; v += stride) {
        mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
        if (p.y > chin.y && Math.hypot(p.x - chin.x, p.z - chin.z) < 0.2 * k) { hat.lo.min(p); hat.hi.max(p); }
      }
    });
    const r = clamp(Math.max(hat.hi.x - hat.lo.x, hat.hi.z - hat.lo.z) / 2, 0.09 * k, 0.14 * k), x = (hat.lo.x + hat.hi.x) / 2, z = (hat.lo.z + hat.hi.z) / 2;
    const low = chin.y + r * 0.45, high = Math.max(low, hat.hi.y - r);
    B.head.updateWorldMatrix(true, false);
    helm = { r, low: B.head.worldToLocal(V(x, low, z)), high: B.head.worldToLocal(V(x, high, z)), mid: B.head.worldToLocal(V(x, Math.min((low + high) / 2, low + 0.06 * k), z)) };
  }

  // ---------- Blows ----------
  me.shieldPoint = local => { const h = slotS.object; h.updateWorldMatrix(true, false); return h.localToWorld(local.clone()); };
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

  // fighter is now. G is the fist, d the way the blade points, C the place on the blade that touches, v the way it travels.
  const solve = (act, F) => {
    const o = me.opponent, plan = act.plan, blow = act.blow;
    // The weapon shoulder as it will be when the blow lands (the trunk is still turning into it).
    const pivot = wp(B.spine2), turn = hs * (act.land - me.twist * 0.7 - me.hips * 0.3) * 0.9;
    const S = F.S.clone().sub(pivot).applyAxisAngle(UP, turn).add(pivot).addScaledVector(F.f, (act.lean - me.lean) * 0.4 * k).addScaledVector(UP, me.dip - act.dip);
    const fall = dirW(F, V(...blow.fall)).normalize();
    // A sword is laid flat on the armour it cuts. A polearm lands with the head on its end, the shaft at whatever slope
    // the hands give it.
    // A blow on the side of the post is a cut laid flat on it; one on its top comes down on it edge first.
    const z = o.zone(plan.level, plan.side * hs), C = z.T.clone(), n = z.n;
    let v = n.clone().negate(), square = !shaft, part = shape.head ? shape.head.at / me.tip : tempo.sweet, tipFirst = false;
    if (Math.abs(n.dot(F.f)) > 0.75) { tipFirst = true; square = false; part = 0.97; }
    // The fist likes to be at `hand` from the shoulder when the blow lands. How far off the body stands is not the arm's
    // business (the feet see to that, `step` below), so the blade is pointed from where the fist likes to be, as seen from
    // in front, at the place it lands; then laid flat on the armour where it is a cut on the armour. Where that would take
    // the fist out of reach the blow comes straighter and lands nearer the tip (`act.steep`, from 0 to 1).
    //
    // A polearm is placed by its other hand instead (BLOWS): the shaft runs from that hand's place beside the hip to
    // where the blow lands.
    const R = a * tempo.reach, hand = shaft ? V().addScaledVector(F.r, blow.hand[0] * k - span / 2).addScaledVector(UP, blow.hand[1] * k * Math.min(1, a / (0.626 * k))) : dirW(F, V(...blow.hand)).normalize().multiplyScalar(R);
    let d, G, lie, along, off, far, wide, cramped;
    const set = steep => {
      let L = me.tip * (square && !shape.head ? part + (0.95 - part) * steep : part), from = shaft ? L - handsAt : L, w;
      // How far the line of the weapon stands off the place it lands: half the width of a blade, the reach of an axe's bit.
      const out = tipFirst ? 0 : shape.head ? shape.head.out : tempo.half;
      let to = C;
      const lay = () => { w = to.clone().sub(S).sub(hand); w.addScaledVector(F.f, -w.dot(F.f)).divideScalar(from); if (w.lengthSq() > 0.81) w.setLength(0.9); };
      lay();
      const L0 = L, w0 = w.clone();
      // Two hands on a sword need room in front of the chest. Where the post stands too close for the end of
      // the blade, the blow lands with the middle of it instead of the fists being drawn back into the body.
      // (Room is what the blow itself asks for in front of the shoulder: a low blow, hands down, asks for less. It is
      // measured in arm lengths, so a fighter with short arms is not asked for room she cannot reach across.)
      if (two() && !shaft) for (let i = 0; i < 2; i++) {
        const fit = (C.clone().sub(S).dot(F.f) - Math.min(0.48 * a, hand.dot(F.f) * 0.85)) / Math.sqrt(1 - w.lengthSq());
        if (fit >= L) break;
        L = from = Math.max(fit, me.tip * 0.45); lay();
      }
      // (The haft of a polearm with a wide head runs to beside the place the head lands, so it is laid a second time, to there.)
      for (let pass = 0; pass < (shaft && out > 0.08 * k ? 3 : 1); pass++) {
        if (pass) { to = C.clone().addScaledVector(lie, out); lay(); }
        // A polearm cannot be shortened: it comes in from further round instead.
        if (shaft) {
          const ahead = to.clone().sub(S).dot(F.f) - 0.48 * a, room = clamp(ahead / L, 0, 1);
          // (How much nearer the fighter stands than the blow has room for: the feet take it back out.)
          cramped = Math.max(0, L * Math.sqrt(Math.max(1 - w.lengthSq(), 0)) - ahead);
          if (room * room < 1 - w.lengthSq()) { if (w.lengthSq() < 1e-6) w.copy(F.r).multiplyScalar(plan.side > 0 ? 1 : -1); w.setLength(Math.min(0.95, Math.sqrt(1 - room * room))); }
        }
        const straight = w.clone().addScaledVector(F.f, Math.sqrt(1 - w.lengthSq()));
        d = straight.clone();
        if (square) { d.addScaledVector(n, -d.dot(n)); if (d.lengthSq() < 1e-6) d.copy(straight); d.normalize().lerp(straight, steep).normalize(); }
        lie = n.clone().addScaledVector(d, -n.dot(d)); if (lie.lengthSq() < 1e-6) lie.copy(n); lie.normalize();
      }
      G = C.clone().addScaledVector(lie, out).addScaledVector(d, -L);
      const rel = G.clone().sub(S);
      along = rel.dot(F.f); off = Math.sqrt(Math.max(rel.lengthSq() - along * along, 0));
      // The feet go to where the blow has all its room, whatever the blade has to make do with meanwhile.
      far = along; wide = off;
      if (L < L0) { const g0 = C.clone().addScaledVector(w0.clone().addScaledVector(F.f, Math.sqrt(1 - w0.lengthSq())), -L0).sub(S); far = g0.dot(F.f); wide = Math.sqrt(Math.max(g0.lengthSq() - far * far, 0)); }
      return off - R * 0.93;
    };
    // The fighter's own shield stands in the way of the weapon or of the arm behind it: that too is a blow to bring straighter.
    const snag = () => rim && (me.inShield(G.clone().addScaledVector(d, -0.08 * k), G.clone().addScaledVector(d, me.tip), 0.03) || me.inShield(S, G, 0.03));
    {
      if (act.steep === undefined) { act.steep = 0; while ((set(act.steep) > 0 || snag()) && act.steep < 1) act.steep = Math.min(1, act.steep + 0.2); }
      else if ((set(act.steep) > 0.03 || snag()) && act.steep < 1 && !act.swinging) { act.steep = Math.min(1, act.steep + 0.04); set(act.steep); }
    }
    // `step`: how far the body should come forward (or go back, when minus) for the arm to reach the fist's place.
    const step = cramped > 0.01 * k ? -cramped : far - Math.sqrt(Math.max(R * R - wide * wide, 0));
    let axis = V().crossVectors(d, v);
    // Only the foul is a thrust. Armour that faces the attacker is cut across, the end of the blade drawn over it the way
    // the blow is travelling: never pushed into point first.
    const thrust = !tipFirst && axis.lengthSq() < 0.02;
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
   * Start a blow at the pell. `plan`: tc (when it lands), side (1 from the weapon side, -1 from across the body) and
   * level ("high", "mid" or "low" on the side of the post, "top" straight down onto the top of it).
   */
  me.strike = plan => {
    const side = plan.side > 0 ? "fore" : "back", level = BLOWS[style][side][plan.level] ? plan.level : "high", blow = BLOWS[style][side][level];
    const busy = me.act && me.act.until ? me.act.until : -Infinity;
    const low = level === "low", top = level === "top";
    me.next = {
      kind: "strike", plan: { ...plan, level, outcome: "clean" }, blow, level, tc: plan.tc, t0: Math.max(plan.tc - tempo.wind - tempo.swing, busy),
      coil: top ? -0.2 : plan.side > 0 ? -0.45 : 0.3, land: top ? 0.18 : plan.side > 0 ? 0.4 : -0.25, lean: low ? 0.3 : top ? 0.22 : 0.14, dip: (low ? 0.07 : top ? 0.045 : 0.015) * k,
      until: plan.tc + tempo.stick + tempo.rebound
    };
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
  // than nothing where the blade has just landed) what it strikes as well: the post.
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
  me.fouled = them => {
    const w = weaponNow(), hit = fouls(w.G, w.d, them === undefined ? null : them);
    if (hit || !shape.head) return hit;
    // The head of an axe or a halberd, from the haft out to its edge.
    const p = w.G.clone().addScaledVector(w.d, shape.head.at), q = p.clone().addScaledVector(w.edge, shape.head.out);
    for (let i = 0; i < me.solid.length; i++) { const [r0, r1, r] = me.solid[i]; if (apart(p, q, r0, r1) < r) return `own ${i} (head)`; }
    if (rim && me.inShield(p, q)) return "own shield (head)";
    if (them !== undefined && them !== null) { const o = me.opponent; for (const i of [0, 1, 3, 4]) { const [r0, r1, r] = o.solid[i]; if (apart(p, q, me.from(o, r0), me.from(o, r1)) < r + them) return `their ${i} (head)`; } }
    return null;
  };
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
  const driver = (dt = 0) => {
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

    // A buckler is held out at arm's length, but never past half way to the post less a hand's breadth: as the fighter
    // steps in it is drawn back toward the chest, so it does not stand in the post.
    if (small && rim && slotS.object && o) {
      const mid = wp(B.spine2).lerp(me.from(o, o.chest()), 0.5);
      const want = clamp(me.shieldPoint(rim.centre).sub(mid).dot(F.f) + 0.12 * k, 0, 0.4 * k);
      me.drawn = me.drawn === undefined ? want : me.drawn + (want - me.drawn) * (1 - Math.exp(-dt / 0.1));
      if (me.drawn > 0.002) shiftShield(F.f.clone().multiplyScalar(-me.drawn));
    }

    // The fighter's own backhand comes over the top of the shield, which drops to let it over.
    let dropped = 0;
    if (rim && slotS.object && act && act.kind === "strike" && act.blow.lower) {
      const tw = act.tc - tempo.swing, w = smooth((now - act.t0) / Math.max(0.05, tw - act.t0)) * (1 - smooth((now - Math.max(act.until, act.tc + tempo.stick + tempo.rebound) - tempo.recover * 0.7) / 0.3));
      if (w > 0.001) shiftShield(V(0, -act.blow.lower * k * w, 0));
      dropped = w;
    }
    if (rim && slotS.object) clearShield(F, dt, dropped);
    // The shield gives way to the fighter's own weapon: where the blade stands in it now, or will as the blow lands, the
    // shield is carried further over to its own side until the blade has room.
    if (rim && slotS.object) {
      const lines = me.line ? [me.line] : [], side = F.r.clone().negate(), most = 0.3 * k;
      if (act && act.kind === "strike" && act.line && now < act.tc + tempo.stick + tempo.rebound) lines.push(act.line);
      let need = 0;
      for (const [p, q] of lines) {
        let m = need;
        for (; m < most; m += 0.02 * k) { const by = side.clone().multiplyScalar(m); if (!me.inShield(p.clone().sub(by), q.clone().sub(by), 0.03)) break; }
        need = Math.min(m, most);
      }
      me.give = (me.give || 0) + (need - (me.give || 0)) * (1 - Math.exp(-dt / (need > (me.give || 0) ? 0.05 : 0.2)));
      if (me.give > 0.002) shiftShield(side.multiplyScalar(me.give));
    }
    me.solid = me.rods();

    // The weapon arm.
    const last = { q: me.lastQ || relQ(lead), w: me.lastW || { p: toF(F, hold.G), d: dirF(F, hold.d) } };
    me.aim = null; me.want = null;
    const ctrl = act ? "strike" : null;
    if (ctrl === "strike" && me.ctrl !== "strike") {
      // Taking the arm over (from the ready, from the end of the last blow): start from where it is.
      act.from = last.q; act.tIn = now;
      if (now < act.tc - tempo.swing) { act.t0 = now; act.K0 = last.w; } else if (!act.K0) act.K0 = last.w;
    }
    if (ctrl !== "strike") me.turn = null;
    if (ctrl === "strike") strike(act, F, hold, now, dt);
    if (me.next && me.want === null) me.want = solve(me.next, F).step;
    me.ctrl = ctrl;
    // A one-handed blow with a two-handed sword (`plan.hands` 1; no drill throws one yet): the other hand leaves the grip as the sword is thrown,
    // is held in by the chest (down by the hip for a backhand, which is thrown across that side), and takes the grip
    // again as the sword comes home.
    const one = two() && !shaft && ctrl === "strike" && act.plan.hands === 1
      ? smooth((now - (act.tc - tempo.swing - 0.14)) / 0.14) * (1 - smooth((now - (act.until || act.tc + tempo.stick + tempo.rebound) - 0.06) / 0.22)) : 0;
    if (two() && one < 1) tools.followHand();
    if (one > 0) {
      const on = armQ(off);
      const at = act.plan.side < 0 ? [0.03, -0.46, -0.06] : [0.22, -0.2, 0.08];
      tools.gripShaft(off, wp(off.upper).addScaledVector(F.f, at[0] * k).addScaledVector(UP, at[1] * k).addScaledVector(F.r, at[2] * k), V(0, 1, 0).addScaledVector(F.f, 0.25).normalize(), tools.body(off, tools.chestFrame(off), 0.6, -0.3, -1));
      if (one < 1) blendArm(off, on, armQ(off), one);
    }
    const w = weaponNow();
    me.lastQ = relQ(lead); me.lastW = { p: toF(F, w.G), d: dirF(F, w.d) };
    me.line = [w.G.clone().addScaledVector(w.d, -0.07 * k), w.G.clone().addScaledVector(w.d, me.tip)];
  };

  const strike = (act, F, hold, now, dt) => {
    const tw = act.tc - tempo.swing, blow = act.blow, plan = act.plan;
    act.swinging = now >= tw;
    const c = solve(act, F);
    me.aim = c; me.want = c.step; act.short = c.short; act.step = c.step;
    act.line = [c.G.clone().addScaledVector(c.d, -0.07 * k), c.G.clone().addScaledVector(c.d, me.tip)];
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
      // The blade stays on the post for a moment before it springs back off it.
      const t = Math.max(0, now - act.tc - tempo.stick), stop = plan.outcome !== "missed" && plan.outcome !== "glanced";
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
        // ... and the blade not on through the post. (A blow that missed, which no drill throws, is kept right off it.)
        if (plan.outcome === "missed" || t > 0.04) them = (two() && plan.outcome === "missed" ? 0.01 : -0.04) * k;
      }
      act.until = act.tc + tempo.stick + span;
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
    // Both hands have to reach a two-handed weapon. Where the other hand could not, the fighter brings the weapon in
    // toward it (rig.src.js, followHand): that is done here first, so the blade is steered clear from where it will be.
    if (two() && !(plan.hands === 1)) {
      const to = G.clone().addScaledVector(D, handsAt).sub(wp(off.upper)), far = (off.L1 + off.L2) * 0.97;
      if (to.length() > far) G.addScaledVector(to, far / to.length() - 1);
    }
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


  /** One step: where the trunk is in its blow, the feet, then the fighter itself. */
  me.update = (dt, now) => {
    me.now = now;
    if (me.fit < 1) { me.fit = Math.min(1, me.fit + dt / 0.3); fitWeapon(smooth(me.fit)); }
    const act = me.act;
    // Where the trunk is in a blow at time t. The body goes first: it sinks and coils as the weapon is drawn back, starts
    // to unwind a moment before the arm does, and is round before the blow lands.
    const trunk = t => {
      let twist = 0, lean = 0, dip = 0;
      if (act && act.kind === "strike") {
        const tw = act.tc - tempo.swing - 0.04;
        if (t < tw) { const u = smooth((t - act.t0) / Math.max(0.05, tw - act.t0)); twist = act.coil * u; lean = act.lean * 0.3 * u; dip = act.dip * 0.5 * u; }
        else if (t < act.tc) { const u = smooth((t - tw) / (tempo.swing + 0.02)); twist = act.coil + (act.land - act.coil) * u; lean = act.lean * (0.3 + 0.7 * u); dip = act.dip * (0.5 + 0.5 * u); }
        else { const u = 1 - smooth((t - act.tc - tempo.stick - tempo.rebound) / tempo.recover); twist = act.land * u; lean = act.lean * u; dip = act.dip * u; }
      }
      return { twist, lean, dip };
    };
    let { twist, lean, dip } = trunk(now), hips = trunk(now + 0.06).twist;
    // A target the arm cannot quite reach: the weight goes onto the front foot and the body leans in after it.
    if (act && act.kind === "strike" && now < act.tc + tempo.stick + tempo.rebound) me.push = clamp(me.push + clamp((act.step || 0) - Math.max(0, me.room || 0), -0.3, 0.3) * dt * 14, 0, 0.14 * k);
    else me.push *= Math.exp(-dt / 0.15);
    const kf = 1 - Math.exp(-dt / 0.02);
    me.twist += (twist - me.twist) * kf; me.hips += (hips - me.hips) * kf; me.lean += (lean - me.lean) * kf; me.dip += (dip - me.dip) * kf;
    me.settle(dt);
    fighter.update(dt);
  };
  /** Take the body over, or give it back to the recorded moves. */
  // The fighter's idle plays underneath (the breathing, the fingers): whatever move was playing before stops here.
  me.on = () => { if (idle) fighter.play(idle, false); state.pose = pose; state.driver = driver; };
  me.off = () => {
    state.pose = state.driver = null;
    me.act = me.next = me.turn = me.lastQ = me.lastW = me.aim = me.want = me.line = null; me.give = 0;
    me.twist = me.hips = me.lean = me.dip = me.push = 0;
  };
  me.style = style; me.tempo = tempo; me.hs = hs;
  me.solid = me.rods();
  me.on();
  return me;
}

// ---------- The pell ----------

// The post: how tall and how thick (metres, for a 1.8 m fighter), and where each kind of blow lands on it: how high, and
// the way the blow comes in there as [down onto it, from the side it is thrown from, from the fighter].
const POST = { tall: 1.6, r: 0.085 };
const LANDS = { high: { y: 1.44, n: [0.55, 0.8, 0.2] }, mid: { y: 1.1, n: [0.18, 0.92, 0.34] }, low: { y: 0.62, n: [0.5, 0.8, 0.32] }, top: { n: [1, 0, 0.05] } };

function createPell(scene, k) {
  const tall = POST.tall * k, r = POST.r * k;
  const group = new Group(), post = new Group();
  group.add(post);
  // (Nothing here is dark: the page behind the picture is nearly black.)
  const timber = new MeshStandardMaterial({ color: 0x8f5f38, roughness: 0.82, metalness: 0, transparent: true });
  const rope = new MeshStandardMaterial({ color: 0xcdb284, roughness: 0.95, metalness: 0, transparent: true });
  const add = (geometry, material, y, parent = post) => { const m = new Mesh(geometry, material); m.position.y = y; m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  add(new CylinderGeometry(r, r * 1.05, tall, 24), timber, tall / 2);
  // Rope bound round it where the blows land, coil above coil.
  const bound = (from, to) => {
    const turns = Math.round((to - from) / (0.026 * k)), pts = [];
    for (let i = 0; i <= turns * 6; i++) { const t = i / (turns * 6); pts.push(new Vector2(r + (0.004 + 0.011 * Math.abs(Math.sin(t * turns * Math.PI))) * k, (to - from) * t)); }
    add(new LatheGeometry(pts, 24), rope, from);
  };
  bound(1.3 * k, 1.57 * k); bound(0.95 * k, 1.23 * k); bound(0.5 * k, 0.74 * k);
  // Its feet: two timbers crossed on the floor.
  for (const turn of [Math.PI / 4, -Math.PI / 4]) add(new BoxGeometry(0.8 * k, 0.07 * k, 0.1 * k), timber, 0.035 * k, group).rotation.y = turn;
  group.visible = false;
  scene.add(group);
  let rock = null, clock = 0;
  const pell = {
    group, pawn: group, tall, r, blocks: false, guard: null, guardNext: null,
    /** Where the fighter stands (the post has no front of its own: every blow is placed from there). */
    striker: V(0, 0, -1),
    chest: () => group.position.clone().setY(1.25 * k),
    /** Where a blow lands on the post and the way it comes in there. `side` is 1 for a blow from the fighter's right. */
    zone: (level, side) => {
      const at = LANDS[level] || LANDS.high, toward = pell.striker.clone().sub(group.position).setY(0).normalize(), left = V().crossVectors(UP, toward);
      const n = V().addScaledVector(UP, at.n[0]).addScaledVector(left, at.n[1] * side).addScaledVector(toward, at.n[2]).normalize();
      if (level === "top") return { T: group.position.clone().addScaledVector(toward, r * 0.3).setY(tall), n };
      return { T: group.position.clone().addScaledVector(n.clone().setY(0).normalize(), r + 0.012 * k).setY(at.y * k), n };
    },
    /** What a blade must stay out of: the post, as the rods a striker asks about. */
    get solid() { const a = group.position.clone().setY(0.05 * k), b = group.position.clone().setY(tall - r), rod = [a, b, r + 0.012 * k]; return [rod, rod, null, rod, rod]; },
    /** A blow has landed, moving along `v`: the post rocks on its feet. */
    hit: v => { const axis = V().crossVectors(UP, v); if (axis.lengthSq() > 1e-4) rock = { t: clock, axis: axis.normalize() }; },
    /** How far the foot reaches out from the post (metres). */
    foot: 0.4 * k,
    /** How much of the post shows (0 to 1). */
    show: w => { timber.opacity = rope.opacity = w; group.visible = w > 0.01; group.traverse(o => { if (o.isMesh) o.castShadow = w > 0.5; }); },
    update: dt => {
      clock += dt;
      if (!rock) return;
      const t = clock - rock.t;
      if (t > 0.8) { rock = null; post.quaternion.identity(); } else post.quaternion.setFromAxisAngle(rock.axis, 0.022 * Math.exp(-t / 0.14) * Math.sin(t * 34));
    },
    dispose: () => { scene.remove(group); group.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); timber.dispose(); rope.dispose(); }
  };
  return pell;
}

// ---------- The drills ----------

// How far from the post the fighter stands between blows (metres, for a 1.8 m fighter), and the nearest the body comes.
const STANDS = { one: 1.0, blade: 1.28, polearm: 1.6 }, NEAREST = { one: 0.74, blade: 0.95, polearm: 0.95 };
// The share of that distance the fighter stands back from the middle of the floor, the post taking the rest. A one-handed
// wind-up reaches far behind the fighter, so the fighter stays near the middle and the whole of the work sits about the
// middle of the picture: the view then has no empty half to fit, and the fighter shows bigger on a phone.
const BEHIND = { one: 0.15, blade: 0.45, polearm: 0.36 };
// Each drill is a round of blows that is thrown over and over: when each lands (in seconds for a one-handed sword; a
// heavier weapon takes longer over all of it), the side it comes from (1 the weapon side, -1 across the body) and where.
export const DRILLS = {
  Slash: { every: 3.5, blows: [[0.95, 1, "high"], [1.75, -1, "high"], [2.6, 1, "mid"]] },
  Chop: { every: 3.1, blows: [[1.0, 1, "top"], [2.15, 1, "top"]] }
};

/**
 * Pell work for one fighter: `opts` as for the striker above, with the `scene` the post stands in. `start(name, yaw)`
 * begins a drill with the fighter's usual facing `yaw`; `update(dt)` runs it (the fighter's own update with it);
 * `stop()` gives the body back. Null where this fighter cannot do it as it stands now.
 */
export function createDrill(fighter, opts) {
  const { pawn, core, scene } = opts;
  const me = createStriker(fighter, opts);
  if (!me) return null;
  const { k, style, tempo } = me, pell = createPell(scene, k);
  me.opponent = pell;
  me.onLand = (act, c) => pell.hit(c.v);
  const pace = (tempo.wind + tempo.swing + tempo.stick + tempo.rebound + tempo.recover) / 0.92;
  const gap0 = STANDS[style] * k, least = NEAREST[style] * k;
  // The fighter turns to its shield side to face the post, so the weapon side is the one the visitor sees.
  const drill = { me, pell, pace, name: null, on: false, turn: (opts.turn === undefined ? 0.95 : opts.turn) * me.hs };
  let now = 0, t0 = 0, next = 0, s = 0, since = 0, yaw0 = 0, shown = 0;
  const spot = V(), post = V(), f = V();
  drill.start = (name, yaw = 0) => {
    drill.name = name; yaw0 = yaw;
    t0 = now + 0.3; next = 0;
    if (drill.on) return;
    drill.on = true; s = 0; since = 0;
    f.set(Math.sin(yaw0 + drill.turn), 0, Math.cos(yaw0 + drill.turn));
    spot.copy(f).multiplyScalar(-gap0 * BEHIND[style]); post.copy(f).multiplyScalar(gap0 * (1 - BEHIND[style]));
    pell.group.position.copy(post); pell.group.rotation.y = yaw0 + drill.turn;
    me.on();
    me.place(0, 0, yaw0);
  };
  drill.update = dt => {
    now += dt; since += dt;
    const e = smooth(since / 0.6), round = DRILLS[drill.name] || DRILLS.Slash;
    // The next blow of the round, handed over as the one before it is on its way.
    if (now - t0 >= round.every * pace) { t0 += round.every * pace; next = 0; }
    if (next < round.blows.length && !me.next) {
      const [at, side, level] = round.blows[next], tc = t0 + at * pace;
      if (now >= tc - tempo.wind - tempo.swing - 0.05) { me.strike({ tc, side, level }); next++; }
    }
    // The feet: in for a blow that needs the room, and back out to where the fighter stands between blows.
    const move = me.want !== null && me.want !== undefined ? clamp(me.want / 0.12, -1.8, 1.8) : clamp(-s / 0.5, -0.8, 0.8) * 0.5;
    s = clamp(s + move * dt, -0.3 * k, gap0 - least);
    me.room = gap0 - s - least;
    pawn.position.copy(spot).multiplyScalar(e).addScaledVector(f, s);
    pawn.rotation.y = yaw0 + drill.turn * e;
    pell.striker.copy(pawn.position);
    shown = Math.min(1, shown + dt / 0.35); pell.show(shown);
    me.update(dt, now);
    pell.update(dt);
  };
  /** Give the body back to the recorded moves. The post fades out over the next moments (`fade`). */
  drill.stop = () => {
    if (!drill.on) return;
    drill.on = false; drill.name = null;
    me.off();
    core.position.set(0, 0, 0); core.rotation.set(0, 0, 0);
    pawn.position.set(0, 0, 0); pawn.rotation.set(0, yaw0, 0);
  };
  /** While no drill is on: the post goes. True once it has gone. */
  drill.fade = dt => { shown = Math.max(0, shown - dt / 0.3); pell.show(shown); pell.update(dt); me.unfit(dt); return shown <= 0; };
  drill.dispose = () => { drill.stop(); pell.dispose(); };
  return drill;
}
