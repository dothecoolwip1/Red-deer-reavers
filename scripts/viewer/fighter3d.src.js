// The 3D fighter page (fighter3d.html). Bundled into assets/js/fighter3d.js by `npm run viewer`; edit this file, not the bundle.
//
// A page of its own (not linked from fighter profiles): pick a fighter from assets/models/fighters/fighters.json, spin them,
// play the moves baked into their model and put the club's buhurt weapons and shields (assets/models/gear/gear.json) in their
// hands. Phones get each fighter's lighter copy. A model without a skeleton still spins and zooms.
import {
  ACESFilmicToneMapping, AnimationMixer, Box3, CircleGeometry, DirectionalLight, Group, HemisphereLight, LoopRepeat,
  Matrix4, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, ShadowMaterial, SRGBColorSpace, Timer, Vector3, WebGLRenderer
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { dress, lookById, lookFor, weather } from "./festive.src.js";

const root = document.querySelector("[data-fighter3d]");
const params = new URLSearchParams(location.search);
const wanted = String(params.get("f") || "").toLowerCase();
const $ = sel => root.querySelector(sel);
// The page asks for this script as fighter3d.js?v=<release>. The lists and the armoury files are asked for the same way, so a
// visitor whose phone kept the last release's copies gets this release's lists and weapons along with this release's code.
const release = new URL(import.meta.url).searchParams.get("v") || "";
const fresh = url => (release ? `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(release)}` : url);
const escapeHtml = v => String(v ?? "").replace(/[&<>'"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));

/** Phones and small tablets get the phone copy when there is one: 4K textures can run a phone out of memory. */
const smallDevice = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
/** A fighter's real height in metres, used to size weapons against the model whatever units it was made in. */
const FIGHTER_METRES = 1.8;

function fail(title, body) {
  $("[data-stage-status]").innerHTML = `<strong>${escapeHtml(title)}</strong><span>${body}</span>`;
  $("[data-stage-status]").hidden = false;
  $("[data-stage-status]").classList.add("is-error");
}

function setProgress(fraction, label) {
  const status = $("[data-stage-status]");
  status.hidden = false;
  status.innerHTML = `<strong>${escapeHtml(label)}</strong><span class="bar"><i style="width:${Math.round(Math.max(0.03, fraction) * 100)}%"></i></span>`;
}

const mb = bytes => (bytes ? `${Math.max(1, Math.round(bytes / 1048576))} MB` : "");

// ---------- Hands ----------

const FINGER = /thumb|index|middle|ring|pinky|little|finger|digit|end$|_end|nub|tip/i;
const SIDE = {
  right: [/^(mixamorig\d*:?)?righthand$/i, /right[ _.-]?hand$/i, /hand[ _.-]?r(ight)?$/i, /(^|[ _.:-])r[ _.-]?hand$/i, /^r[ _.-]?wrist$/i, /right[ _.-]?wrist/i],
  left: [/^(mixamorig\d*:?)?lefthand$/i, /left[ _.-]?hand$/i, /hand[ _.-]?l(eft)?$/i, /(^|[ _.:-])l[ _.-]?hand$/i, /^l[ _.-]?wrist$/i, /left[ _.-]?wrist/i]
};

/** The right and left hand bones: by name first (Mixamo, Tripo, Meshy, Unity, Unreal), then by where they sit in the rest pose. */
function findHands(model, forward) {
  const bones = [];
  model.traverse(o => { if (o.isBone) bones.push(o); });
  if (!bones.length) return null;
  const byName = side => {
    for (const re of SIDE[side]) {
      const hit = bones.find(b => re.test(b.name.replace(/\s+/g, " ").trim()) && !FINGER.test(b.name));
      if (hit) return hit;
    }
    return null;
  };
  let right = byName("right"), left = byName("left");
  if (!right || !left) {
    // Fallback: in a T or A pose the hands are the outermost bones that still have children (the fingers hang off them).
    model.updateMatrixWorld(true);
    const side = new Vector3().crossVectors(new Vector3(0, 1, 0), forward).normalize(); // the model's left
    const scored = bones.filter(b => b.children.some(c => c.isBone)).map(b => ({ b, s: b.getWorldPosition(new Vector3()).dot(side) }));
    scored.sort((a, b) => a.s - b.s);
    if (!right && scored.length) right = scored[0].b;
    if (!left && scored.length) left = scored[scored.length - 1].b;
  }
  return right && left && right !== left ? { right, left } : null;
}

// ---------- Grip ----------

const FINGER_NAMES = { index: /index/i, middle: /mid/i, ring: /ring/i, pinky: /pinky|little/i, thumb: /thumb/i };
const ARM = /fore ?arm|lower ?arm|elbow/i;

/** The finger chains under a hand bone (index, middle, ring, pinky, thumb), each from knuckle to tip. */
function fingerChains(hand) {
  const chains = {};
  const firstBones = [];
  hand.traverse(o => { if (o.isBone && o !== hand && o.parent && (o.parent === hand || !o.parent.isBone || !FINGER.test(o.parent.name))) firstBones.push(o); });
  for (const [key, re] of Object.entries(FINGER_NAMES)) {
    const start = firstBones.find(b => re.test(b.name)) || null;
    if (!start) continue;
    const chain = [start];
    let b = start;
    while (chain.length < 4) { const next = b.children.find(c => c.isBone); if (!next) break; chain.push(next); b = next; }
    chains[key] = chain;
  }
  return chains;
}

/** Skinned vertices (world space, current pose) whose strongest bone is in `set`, each with that bone. */
function skinOf(model, set) {
  const out = [];
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const bones = mesh.skeleton.bones;
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    const step = Math.max(1, Math.floor(position.count / 60000));
    for (let v = 0; v < position.count; v += step) {
      let best = 0, bi = -1;
      for (let k = 0; k < 4; k++) { const wgt = skinWeight.getComponent(v, k); if (wgt > best) { best = wgt; bi = skinIndex.getComponent(v, k); } }
      const bone = bones[bi];
      if (bone && set.has(bone)) out.push({ p: mesh.getVertexPosition(v, new Vector3()).applyMatrix4(mesh.matrixWorld), bone });
    }
  });
  return out;
}

/**
 * Where a hand holds things, measured in the rest pose from the arm's own skin, so it still works when an automatic rig puts
 * the hand bone in the wrong place or leaves the fingers unbent: grip = the middle of the end of the arm (the fist),
 * bone = the bone that fist really follows, fingers = from the wrist into the fist, across = through the fist to the thumb
 * side, palm = out of the palm toward the body, toElbow = up the forearm.
 */
/** The widest direction of a cloud of points at right angles to `normal`, about `centre` (power iteration on a 2D covariance). */
function widest(points, centre, normal) {
  const u = new Vector3(1, 0, 0); if (Math.abs(u.dot(normal)) > 0.9) u.set(0, 1, 0);
  u.addScaledVector(normal, -u.dot(normal)).normalize();
  const v = new Vector3().crossVectors(normal, u);
  let a = 0, b = 0, c = 0; const d = new Vector3();
  for (const p of points) { d.subVectors(p, centre); const x = d.dot(u), y = d.dot(v); a += x * x; b += x * y; c += y * y; }
  const t = 0.5 * Math.atan2(2 * b, a - c);
  const l1 = (a + c) / 2 + Math.hypot((a - c) / 2, b), l2 = (a + c) / 2 - Math.hypot((a - c) / 2, b);
  if (l1 < l2 * 1.15) return null; // round: no clear knuckle line
  return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).normalize();
}

function gripFrame(hand, model, m) {
  model.updateMatrixWorld(true);
  const w = o => o.getWorldPosition(new Vector3());
  const chains = fingerChains(hand);
  let forearm = null;
  for (let p = hand.parent; p && p.isBone; p = p.parent) { if (ARM.test(p.name) && !/twist|share/i.test(p.name)) { forearm = p; break; } }
  if (!forearm) forearm = hand.parent && hand.parent.isBone ? hand.parent : hand;
  const elbow = w(forearm);
  const set = new Set();
  forearm.traverse(o => { if (o.isBone) set.add(o); });
  const skin = skinOf(model, set).map(s => ({ ...s, d: s.p.distanceTo(elbow) }));
  let grip, wrist, bone = hand, fistPts = null;
  if (skin.length >= 40) {
    const far = Math.max(...skin.map(s => s.d));
    const fist = skin.filter(s => s.d > far - 0.09 * m);
    const back = skin.filter(s => s.d > far - 0.2 * m && s.d < far - 0.11 * m);
    grip = fist.reduce((a, s) => a.add(s.p), new Vector3()).multiplyScalar(1 / fist.length);
    fistPts = fist.map(s => s.p);
    wrist = back.length ? back.reduce((a, s) => a.add(s.p), new Vector3()).multiplyScalar(1 / back.length) : w(hand);
    const votes = new Map();
    for (const s of fist) votes.set(s.bone, (votes.get(s.bone) || 0) + 1);
    // Hang it on the deepest bone that a fair share of the fist follows (the hand when the rig is right).
    const ranked = [...votes].sort((x, y) => y[1] - x[1]);
    bone = ranked[0][0];
    for (const [b, n] of ranked) { if (n >= fist.length * 0.25 && b !== bone && bone.getObjectById(b.id)) bone = b; }
  } else {
    wrist = w(hand);
    const knuckle = chains.middle || chains.index || chains.ring;
    const dir = knuckle && w(knuckle[0]).distanceTo(wrist) > 0.02 * m ? w(knuckle[0]).sub(wrist).normalize() : wrist.clone().sub(elbow).normalize();
    grip = wrist.clone().addScaledVector(dir, 0.07 * m);
  }
  // A rig with real finger bones (a hand modelled open) shows exactly where the palm is: the knuckles run from the index to the
  // little finger, and the handle lies across the palm just short of them, where the curled fingers close round it.
  const ix = chains.index && chains.index[0], lf = (chains.pinky || chains.ring || [])[0];
  let knuckles = null;
  if (ix && lf && w(ix).distanceTo(w(lf)) > 0.02 * m) {
    wrist = w(hand); bone = hand;
    const k = w(ix).add(w(lf)).multiplyScalar(0.5);
    const f = k.clone().sub(wrist).normalize();
    const a = w(ix).sub(w(lf)); a.addScaledVector(f, -a.dot(f)).normalize();
    // The palm faces the way the finger tips bend.
    const tip = chains.index[chains.index.length - 1], mid = chains.index[Math.max(0, chains.index.length - 2)];
    let p = new Vector3().crossVectors(f, a).normalize();
    const bend = w(tip).sub(w(mid));
    if (bend.lengthSq() > 0 && bend.dot(p) < 0) p.negate();
    knuckles = { f, a, p, grip: wrist.clone().lerp(k, 0.8).addScaledVector(p, 0.025 * m) };
    grip = knuckles.grip;
  }
  const toElbow = elbow.clone().sub(wrist).normalize();
  let fingers = grip.clone().sub(wrist);
  fingers = fingers.length() < 0.01 * m ? toElbow.clone().negate() : fingers.normalize();
  // The thumb side of a closed fist: the most upward-and-forward direction at right angles to the fingers. On a hanging arm that
  // is forward, on a fist held out in front it is up, which is how a relaxed fighter holds a weapon.
  const front = new Vector3(0, 1, 0).addScaledVector(new Vector3(0, 0, 1).applyQuaternion(model.getWorldQuaternion(new Quaternion())), 0.6);
  let across = front.addScaledVector(fingers, -front.dot(fingers)).normalize();
  // A real thumb says which side it is on (in a T pose the thumb points forward, not up).
  if (chains.thumb && chains.thumb.length > 1) {
    const t0 = w(chains.thumb[0]), t1 = w(chains.thumb[chains.thumb.length - 1]);
    const side = t1.clone().add(t0).multiplyScalar(0.5).sub(w(hand));
    side.addScaledVector(fingers, -side.dot(fingers));
    if (t0.distanceTo(t1) > 0.025 * m && side.length() > 0.01 * m) across = side.normalize();
  }
  // A scanned gauntlet is already a closed fist: the handle goes along its knuckle line, which is the fist's widest
  // direction at right angles to the forearm. Keep the thumb-side sign chosen above.
  if (knuckles) {
    fingers = knuckles.f;
    across = knuckles.a; // index side: the blade leaves past the thumb
  } else if (fistPts && fistPts.length >= 40) {
    const axis = widest(fistPts, grip, fingers);
    if (axis) across = axis.dot(across) < 0 ? axis.negate() : axis;
  }
  const palm = knuckles ? knuckles.p.clone() : new Vector3().crossVectors(fingers, across).normalize();
  const middle = model.getWorldPosition(new Vector3());
  if (!knuckles && palm.dot(new Vector3(middle.x - wrist.x, 0, middle.z - wrist.z)) < 0) palm.negate();
  return { wrist, fingers, across, palm, toElbow, grip, chains, bone, open: !!knuckles };
}

/** Quaternions that close a hand's fingers into a fist around a handle, per bone, in each bone's own frame. */
function fistCurl(hand, model, m) {
  const g = gripFrame(hand, model, m);
  const out = new Map();
  const angles = { index: [72, 88, 55], middle: [76, 90, 55], ring: [80, 92, 55], pinky: [84, 92, 55], thumb: [18, 35, 40] };
  for (const [key, chain] of Object.entries(g.chains)) {
    // Rigs that bunch the finger bones up in the palm (no real fingers to bend) are left alone.
    const reach = chain[chain.length - 1].getWorldPosition(new Vector3()).distanceTo(chain[0].getWorldPosition(new Vector3()));
    if (reach < 0.025 * m) continue;
    chain.forEach((bone, i) => {
      const deg = angles[key][Math.min(i, 2)];
      const next = chain[i + 1];
      if (!next && i >= 3) return;
      const a = bone.getWorldPosition(new Vector3());
      const b = next ? next.getWorldPosition(new Vector3()) : a.clone().add(g.fingers);
      const dir = b.sub(a).normalize();
      const axisWorld = new Vector3().crossVectors(dir, g.palm).normalize();
      if (axisWorld.lengthSq() < 1e-8) return;
      const inv = bone.getWorldQuaternion(new Quaternion()).invert();
      const axisLocal = axisWorld.applyQuaternion(inv).normalize();
      out.set(bone, new Quaternion().setFromAxisAngle(axisLocal, deg * Math.PI / 180));
    });
  }
  return out;
}

// ---------- Weapons ----------

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gearCache = new Map();

function loadGear(item) {
  if (!gearCache.has(item.id)) {
    gearCache.set(item.id, loader.loadAsync(new URL(fresh(item.file), location.href).href).then(g => {
      const obj = g.scene;
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      return obj;
    }));
  }
  return gearCache.get(item.id).then(obj => obj.clone(true));
}

/**
 * Puts a weapon or shield in a hand. Weapon files stand upright with the grip at the bottom; a shield says in gear.json which
 * way it faces and where its handle is. The gear is placed in world space against the resting skeleton, the handle through
 * the fist, and then hung on the hand bone, which keeps that grip through every move. A shield arm is then held in a guard,
 * and a two-handed weapon gets the other hand as well (see "Arms that hold something").
 */
function attach(state, side, item) {
  const slot = state.slots[side];
  if (slot.object) { slot.object.removeFromParent(); slot.object = null; }
  slot.item = item || null;
  slot.box = slot.profile = slot.outline = null;
  if (!item && state.curl) state.curl(side, false);
  if (state.hold) state.hold.release(side);
  if (!item || !state.hands) return Promise.resolve();
  const token = (slot.token = Symbol(item.id));
  return loadGear(item).then(obj => {
    if (slot.token !== token) return;
    const { rest, hands, unitsPerMetre } = state;
    const holder = new Group();
    holder.name = `${side}-${item.id}`;
    // A shield: gear.json says which way its front looks in the file (front) and where the hand holds it (gripAt). It is turned
    // so the front looks along +Z with the top up; without them the file is taken to face +Z already.
    const isShield = item.kind === "shield" || item.kind === "buckler";
    let pivot = null;
    if (isShield && Array.isArray(item.front)) {
      const n = new Vector3().fromArray(item.front).normalize();
      const u = new Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
      const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(u, n), u, n)).invert();
      obj.quaternion.copy(q);
      if (Array.isArray(item.gripAt)) pivot = new Vector3().fromArray(item.gripAt).applyQuaternion(q);
    }
    obj.updateMatrixWorld(true);
    const box = new Box3().setFromObject(obj);
    // Size it: the longest side of the file becomes the weapon's real length.
    const size = box.getSize(new Vector3());
    const scale = (item.length * unitsPerMetre) / Math.max(size.x, size.y, size.z, 1e-6);
    // Move the grip to the holder's origin: grip is measured up from the bottom of the file.
    const gripY = box.min.y + size.y * (item.grip ?? 0.1);
    const centre = box.getCenter(new Vector3());
    // A weapon's handle is not always in the middle of its box (a guard or a blade that leans): centre on the handle itself.
    if (item.kind === "blade" || item.kind === "polearm") {
      const slice = Math.max(size.y * 0.02, 1e-4), sum = new Vector3(), p = new Vector3(); let n = 0;
      obj.updateMatrixWorld(true);
      obj.traverse(o => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (Math.abs(p.y - gripY) < slice) { sum.add(p); n++; }
        }
      });
      if (n >= 6) { centre.x = sum.x / n; centre.z = sum.z / n; }
    }
    obj.scale.multiplyScalar(scale);
    if (isShield) {
      // The hand goes on the shield's own handle; a file without one is held behind its middle.
      if (!pivot) pivot = new Vector3(centre.x, gripY, box.min.z - size.z * 0.3);
      obj.position.copy(pivot).multiplyScalar(-scale);
    } else obj.position.set(-centre.x * scale, -gripY * scale, -centre.z * scale);
    holder.add(obj);
    // Its size in the holder's own frame (the weapon's length along Y, a shield's face along Z), for keeping a weapon and a
    // shield out of each other.
    const held = new Box3().setFromObject(holder, true);
    // A shield's outline: half its width at 13 heights, bottom to top. A weapon is measured across instead, at its butt and
    // at seven places up its length.
    let profile = null, outline = null;
    if (isShield) {
      outline = new Array(13).fill(0);
      const cx = (held.min.x + held.max.x) / 2, h = (held.max.y - held.min.y) / 2, p = new Vector3();
      holder.traverse(o => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          const k = Math.min(12, Math.max(0, Math.round(((p.y - held.min.y) / h) * 6))), w = Math.abs(p.x - cx);
          if (w > outline[k]) outline[k] = w;
        }
      });
    } else {
      profile = [held.min.y, ...[0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map(t => held.max.y * t)].map(y => [y, 0]);
      const slice = (held.max.y - held.min.y) * 0.08, p = new Vector3();
      holder.traverse(o => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          const w = Math.hypot(p.x, p.z);
          for (const mark of profile) if (Math.abs(p.y - mark[0]) < slice && w > mark[1]) mark[1] = w;
        }
      });
    }

    // Pose the skeleton at rest, place the holder in world space against the hand's own bones, then hang it on the hand.
    rest.apply();
    const bone = hands[side];
    const g = gripFrame(bone, state.model, unitsPerMetre);
    // Basis for the holder: its +Y (the weapon's length) and +Z (a shield's face, an axe's front, a blade's edge) in world space.
    let y, z, at;
    let guard = null;
    if (isShield) {
      // The grip runs along the knuckles. A strapped shield lies along the forearm with the palm turned in toward the body, so
      // its face looks out from the back of the hand; a centre-grip shield or a buckler is punched out, face past the knuckles.
      const hold = item.hold === "fist" || item.hold === "strap" ? item.hold : item.kind === "buckler" ? "fist" : "strap";
      // A curved shield's outer edge comes back round the arm, so the forearm lies a little off its back (gear.json's lie, in degrees).
      const lie = (item.lie || 0) * Math.PI / 180;
      y = g.across.clone();
      z = hold === "strap" ? g.palm.clone().multiplyScalar(-Math.cos(lie)).addScaledVector(g.fingers, Math.sin(lie)) : g.fingers.clone();
      at = g.grip.clone();
      guard = item.kind === "buckler" ? "buckler" : hold;
    } else if (item.kind === "polearm") {
      // A haft through the fist with the head up. On an open-modelled hand `across` points to the index side, which is up for
      // nearly every move; on a fist-modelled hand it points the other way.
      y = g.open ? g.across.clone() : g.across.clone().negate(); z = g.fingers.clone();
      at = g.grip.clone();
    } else {
      // The handle runs across the palm, the blade out past the thumb, the edge toward the knuckles.
      y = g.across.clone(); z = g.fingers.clone();
      at = g.grip.clone();
    }
    const x = new Vector3().crossVectors(y, z).normalize();
    z = new Vector3().crossVectors(x, y).normalize();
    holder.quaternion.copy(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)));
    holder.position.copy(at);
    if (!isShield) holder.rotateY((slot.turn || 0) * Math.PI / 2);
    state.curl(side, true);
    state.scene.add(holder);
    g.bone.attach(holder);
    slot.object = holder;
    slot.box = held;
    slot.profile = profile;
    slot.outline = outline;
    if (state.hold) {
      if (guard) state.hold.guard(side, guard, item);
      if (item.twoHanded) state.hold.two(side, item, holder);
      state.hold.settle();
    }
    state.resume();
  });
}


// ---------- Page ----------

async function main() {
  if (!root) return;

  const [fighters, gear] = await Promise.all([
    fetch(fresh("assets/models/fighters/fighters.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(fresh("assets/models/gear/gear.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => [])
  ]);
  // The holiday look, if one is on today (festive.src.js). ?look=<name> shows one on any day, ?look=off none; a look
  // asked for by name is carried from fighter to fighter.
  const askedLook = params.get("look");
  const look = askedLook ? lookById(askedLook) : lookFor();
  const keepLook = askedLook ? `&look=${encodeURIComponent(askedLook)}` : "";
  // No fighter asked for: show the homepage, a card for every fighter, and load nothing heavy.
  const home = document.querySelector("[data-f3d-home]");
  if (!wanted && home && fighters.length) {
    root.hidden = true;
    home.hidden = false;
    if (look && (look.id === "christmas" || look.bits)) {
      // Snow over the cards too (confetti in the look's own colours on other days). The page's own styles keep it still for anyone who asks for less motion.
      const party = !!look.bits, inks = look.bits || [];
      const flakes = Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--s:${3 + (i * 7) % 5}px;--t:${9 + (i * 5) % 8}s;--d:-${(i * 13) % 17}s;--w:${((i * 29) % 60) - 30}px${party ? `;--c:${inks[i % inks.length]}` : ""}"></i>`).join("");
      home.insertAdjacentHTML("afterbegin", `<div class="f3d-snow${party ? " f3d-confetti" : ""}" aria-hidden="true">${flakes}</div>`);
    }
    home.querySelector("[data-f3d-list]").innerHTML = fighters.map(f => `<li><a class="f3d-card" href="/3d?f=${encodeURIComponent(f.id)}${keepLook}">` +
      (f.poster ? `<img src="${escapeHtml(f.poster)}" alt="" width="480" height="640" loading="lazy" decoding="async">` : `<span class="f3d-card-blank" aria-hidden="true"></span>`) +
      `<span class="f3d-card-name">${escapeHtml(f.name)}</span><span class="f3d-card-go">Open in 3D</span></a></li>`).join("");
    return;
  }
  const x = fighters.find(f => f.id === wanted) || fighters[0] || null;
  const picker = $("[data-fighters]");
  picker.innerHTML = fighters.map(f => `<a class="chip-btn" href="?f=${encodeURIComponent(f.id)}${keepLook}" ${f === x ? " aria-current=\"page\"" : ""}>${escapeHtml(f.name)}</a>`).join("");
  if (!x) return fail("No 3D fighters yet", "Check back soon.");
  const id = x.id;
  const name = x.name;
  const first = name.split(" ")[0];
  document.title = `${name} in 3D | Red Deer Reavers`;
  $("[data-name]").textContent = name;
  $("[data-nickname]").textContent = x.nickname ? `“${x.nickname}”` : "";

  // ?q=full or ?q=lite overrides the automatic choice.
  const q = params.get("q");
  const full = !x.modelLite || q === "full" || (q !== "lite" && !smallDevice);
  const modelUrl = full ? x.model : x.modelLite;
  const qualityButton = $("[data-quality]");
  if (x.modelLite) {
    qualityButton.hidden = false;
    qualityButton.textContent = full ? "Lighter model" : "Full 4K model";
    qualityButton.addEventListener("click", () => {
      const next = new URL(location.href);
      next.searchParams.set("q", full ? "lite" : "full");
      location.replace(next.href);
    });
  }

  // Scene
  const canvas = $("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, smallDevice ? 1.75 : 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const camera = new PerspectiveCamera(32, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  scene.add(new HemisphereLight(0xfff2e0, 0x1a0f0a, 0.5));
  const key = new DirectionalLight(0xffe8cc, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const rim = new DirectionalLight(0xc8402a, 1.4);
  scene.add(rim);
  const floor = new Mesh(new CircleGeometry(1, 64), new ShadowMaterial({ opacity: 0.45 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  setProgress(0, "Loading the 3D model…");
  let gltf;
  try {
    gltf = await loader.loadAsync(modelUrl, e => {
      if (e.total) setProgress(e.loaded / e.total, `Loading the 3D model… ${mb(e.loaded)} of ${mb(e.total)}`);
      else setProgress(0.5, `Loading the 3D model… ${mb(e.loaded)}`);
    });
  } catch (error) {
    console.warn("3D model failed to load.", error);
    return fail("The 3D model could not be loaded", "Try again shortly.");
  }
  const model = gltf.scene;
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  scene.add(model);

  // glTF characters should face +Z. If the right hand sits on the +X side the model faces away, so turn it round once.
  {
    const hands = findHands(model, new Vector3(0, 0, 1));
    if (hands) {
      model.updateMatrixWorld(true);
      if (hands.right.getWorldPosition(new Vector3()).x > hands.left.getWorldPosition(new Vector3()).x) model.rotation.y = Math.PI;
    }
  }

  // Stand it on the floor, centred, and frame it.
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  model.position.x -= centre.x;
  model.position.z -= centre.z;
  model.position.y -= box.min.y;
  const height = size.y;
  const unitsPerMetre = height / FIGHTER_METRES;
  floor.scale.setScalar(Math.max(size.x, size.z, height * 0.5) * 0.9);
  controls.target.set(0, height * 0.52, 0);
  camera.position.set(height * 0.55, height * 0.68, height * 2.3);
  camera.near = height / 100; camera.far = height * 60; camera.updateProjectionMatrix();
  controls.minDistance = height * 0.6;
  controls.maxDistance = height * 5;
  key.position.set(height * 1.5, height * 3, height * 2);
  key.shadow.camera.left = key.shadow.camera.bottom = -height;
  key.shadow.camera.right = key.shadow.camera.top = height;
  key.shadow.camera.far = height * 8;
  rim.position.set(-height * 2, height * 1.5, -height * 2);

  // After the turn above the model faces +Z; the Turn around button adds to facingYaw.
  const forward = new Vector3(0, 0, 1);

  // Skeleton rest pose, kept so weapons can be placed against it.
  const bones = [];
  model.traverse(o => { if (o.isBone) bones.push(o); });
  const restPose = bones.map(b => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]);

  // The holiday look: something to wear, something in the air, and a button to take it off again.
  const festive = { look: null, on: false, outfit: null, sky: null };
  const festiveButton = $("[data-festive]"), PLAIN = "reavers-plain-armour";
  const showLook = yes => {
    festive.on = yes;
    if (festive.outfit) festive.outfit.show(yes);
    if (festive.sky) festive.sky.show(yes);
    // The button says what a tap gives you.
    if (festiveButton && festive.look) festiveButton.textContent = yes ? "Plain armour" : festive.look.name;
  };
  /** Puts a look on (by its name in the list, or none to take it off). The fighter stands in its rest pose for the fitting. */
  festive.wear = next => {
    if (festive.outfit) festive.outfit.dispose();
    if (festive.sky) festive.sky.dispose();
    festive.look = typeof next === "string" ? lookById(next) : next || null;
    festive.outfit = festive.sky = null;
    if (festive.look) {
      for (const [bone, position, quaternion, scale] of restPose) { bone.position.copy(position); bone.quaternion.copy(quaternion); bone.scale.copy(scale); }
      model.updateMatrixWorld(true);
      festive.outfit = dress(model, festive.look, { unit: unitsPerMetre, forward });
      festive.sky = weather(scene, festive.look, { unit: unitsPerMetre, lite: smallDevice, still: matchMedia("(prefers-reduced-motion: reduce)").matches, camera });
    }
    if (festiveButton) festiveButton.hidden = !(festive.outfit || festive.sky);
    showLook(true);
  };
  if (look) {
    festive.wear(look);
    let plain = false;
    try { plain = !askedLook && localStorage.getItem(PLAIN) === look.id; } catch { /* private browsing */ }
    showLook(!plain);
  }
  if (festiveButton) {
    festiveButton.addEventListener("click", () => {
      showLook(!festive.on);
      try { if (festive.on) localStorage.removeItem(PLAIN); else localStorage.setItem(PLAIN, festive.look.id); } catch { /* private browsing */ }
    });
  }

  const mixer = new AnimationMixer(model);
  const ORDER = ["Masculine idle", "Feminine idle", "Idle", "Walk", "Run", "Slash", "Chop", "Kick", "Bow", "Victory", "Take a hit"];
  const rank = c => { const i = ORDER.indexOf(c.name); return i < 0 ? ORDER.length : i; };
  const clips = (gltf.animations || []).slice().sort((a, b) => rank(a) - rank(b));
  // Moves play on the spot: a walk or run that carries the fighter off across the floor keeps only its up-and-down sway.
  for (const clip of clips) {
    for (const track of clip.tracks) {
      if (!track.name.endsWith(".position")) continue;
      const node = model.getObjectByName(track.name.slice(0, -".position".length));
      if (!node || !node.isBone || (node.parent && node.parent.isBone && node.parent.parent && node.parent.parent.isBone)) continue;
      // Keep only the movement along "up" as the parent bone sees it (rigs from Z-up tools turn their axes round).
      model.updateMatrixWorld(true);
      const up = new Vector3(0, 1, 0).applyQuaternion(node.parent.getWorldQuaternion(new Quaternion()).invert()).normalize();
      const v = track.values, d = new Vector3(), r = node.position;
      for (let i = 0; i < v.length; i += 3) {
        d.set(v[i] - r.x, v[i + 1] - r.y, v[i + 2] - r.z);
        const h = d.dot(up);
        v[i] = r.x + up.x * h; v[i + 1] = r.y + up.y * h; v[i + 2] = r.z + up.z * h;
      }
    }
  }
  // Every move loops. Where one ends in a different pose from the one it starts in, the jump back shows as a twitch, so the
  // last moments of each move are eased into its first pose.
  for (const clip of clips) {
    const tail = Math.min(0.4, clip.duration * 0.2), from = clip.duration - tail;
    const a = new Quaternion(), b = new Quaternion();
    for (const track of clip.tracks) {
      const n = track.getValueSize(), v = track.values, turn = n === 4 && track.name.endsWith(".quaternion");
      if (turn) b.fromArray(v, 0);
      track.times.forEach((t, k) => {
        if (t <= from) return;
        const u = Math.min(1, (t - from) / tail), w = u * u * (3 - 2 * u);
        if (turn) a.fromArray(v, k * n).slerp(b, w).toArray(v, k * n);
        else for (let i = 0; i < n; i++) v[k * n + i] += (v[i] - v[k * n + i]) * w;
      });
    }
  }
  let action = null;
  const state = {
    scene, model, unitsPerMetre, facingYaw: 0,
    hands: findHands(model, forward),
    slots: { right: { object: null, item: null, turn: 0 }, left: { object: null, item: null, turn: 0 } },
    rest: { apply: () => { curled.clear(); state.unhold(true); mixer.stopAllAction(); for (const [b, p, q, s] of restPose) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); } model.updateMatrixWorld(true); } },
    resume: () => { if (current) play(current, false); },
    curl: () => {},
    unhold: () => {}
  };

  // Fists: a hand holding something closes its fingers round the handle. The curl is laid on top of whatever the move
  // does to the fingers each frame, and taken off again before the next frame.
  const fists = { right: null, left: null };
  const curled = new Map(); // bone -> quaternion before the curl
  if (state.hands) {
    for (const side of ["right", "left"]) {
      const saved = bones.map(b => b.quaternion.clone());
      for (const [b, , q] of restPose) b.quaternion.copy(q);
      model.updateMatrixWorld(true);
      fists[side] = { on: false, curl: fistCurl(state.hands[side], model, unitsPerMetre) };
      bones.forEach((b, i) => b.quaternion.copy(saved[i]));
    }
  }
  state.curl = (side, on) => { if (fists[side]) fists[side].on = on; };
  const uncurl = () => { for (const [b, q] of curled) b.quaternion.copy(q); curled.clear(); };
  const curl = () => {
    for (const side of ["right", "left"]) {
      const f = fists[side];
      if (!f || !f.on) continue;
      for (const [b, q] of f.curl) { curled.set(b, b.quaternion.clone()); b.quaternion.multiply(q); }
    }
  };
  state.uncurl = uncurl;

  // ---------- Arms that hold something ----------
  // The moves were made empty-handed. On top of each frame of a move, an arm that carries a shield is held in a guard, and
  // the second hand is put on a two-handed weapon.
  const wq = b => b.getWorldQuaternion(new Quaternion());
  const wp = b => b.getWorldPosition(new Vector3());
  // A move only writes a bone again when its value changes, so every bone turned here during a frame is first put back to
  // what the move left in it; otherwise a turn made on top of a still pose would pile up frame after frame.
  const moved = new Map();
  let live = false;
  const unhold = forget => { if (!forget) for (const [b, q] of moved) b.quaternion.copy(q); moved.clear(); };
  state.unhold = unhold;
  const setWorld = (b, q) => {
    if (live && !moved.has(b)) moved.set(b, b.quaternion.clone());
    b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true);
  };
  const notMain = b => /twist|share/i.test(b.name);
  const upChain = b => { let p = b.parent; while (p && p.isBone && notMain(p)) p = p.parent; return p && p.isBone ? p : null; };
  const restLocal = new Map(restPose.map(([b, , q]) => [b, q]));
  // Axes with X along `x` and Y along `h` (squared up to x).
  const frameOf = (x, h) => { const y = h.clone().addScaledVector(x, -h.dot(x)).normalize(); return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)); };
  const arms = { right: null, left: null };
  if (state.hands) {
    // Measured once on the resting skeleton and kept in each bone's own frame, so it holds through every move.
    for (const [b, , q] of restPose) b.quaternion.copy(q);
    model.updateMatrixWorld(true);
    const up = new Vector3(0, 1, 0), fwd = new Vector3(0, 0, 1).applyQuaternion(wq(model));
    const loc = (v, inv) => v.clone().applyQuaternion(inv);
    for (const side of ["right", "left"]) {
      const hand = state.hands[side];
      const fore = upChain(hand), upper = fore && upChain(fore), chest = upper && upper.parent && upper.parent.parent;
      if (!fore || !upper || !chest || !chest.isBone) continue;
      const g = gripFrame(hand, model, unitsPerMetre);
      const S = wp(upper), E = wp(fore), W = wp(hand);
      const u0 = E.clone().sub(S).normalize(), f0 = W.clone().sub(E).normalize();
      const out = W.clone().sub(wp(chest)); out.y = 0; out.addScaledVector(fwd, -out.dot(fwd)).normalize();
      // The elbow folds the way the rest pose already bends it; a dead straight arm folds forward.
      const hinge = new Vector3().crossVectors(u0, f0);
      if (hinge.length() < 0.15) hinge.crossVectors(u0, fwd);
      hinge.normalize();
      const iU = wq(upper).invert(), iF = wq(fore).invert(), iH = wq(hand).invert(), iC = wq(chest).invert();
      arms[side] = {
        side, hand, fore, upper, chest,
        L1: S.distanceTo(E), L2: E.distanceTo(W),
        upperInv: new Quaternion().setFromRotationMatrix(frameOf(loc(u0, iU), loc(hinge, iU))).invert(),
        hingeL: loc(hinge, iU), foreL: loc(f0, iF),
        // The hand's own axes: fingers (wrist to knuckles), across (little finger to index) and palm.
        sign: g.palm.dot(new Vector3().crossVectors(g.fingers, g.across)) < 0 ? -1 : 1,
        handInv: new Matrix4().makeBasis(loc(g.fingers, iH), loc(g.across, iH), loc(g.palm, iH)).transpose(),
        gripL: loc(g.grip.clone().sub(W), iH),
        handRel: iF.clone().multiply(wq(hand)),
        chestRest: wq(chest), chestInv: iC,
        axes: { out: loc(out, iC), fwd: loc(fwd, iC), up: loc(up, iC) },
        guard: null
      };
    }
  }
  // The chest as a held arm sees it: its turn about the vertical in full, but only a little of its lean, so a shield stays
  // upright when the body pitches back for a kick or forward for a bow.
  const chestFrame = A => {
    const actual = wq(A.chest);
    const f = new Vector3(0, 0, 1).applyQuaternion(actual.clone().multiply(A.chestInv)); f.y = 0;
    if (f.lengthSq() < 1e-6) return actual;
    const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(f.x, f.z));
    return yaw.multiply(A.chestRest).slerp(actual, 0.2);
  };
  // A direction given in body terms: out to the arm's own side, forward, up.
  const body = (A, c, o, f, u) => new Vector3().addScaledVector(A.axes.out, o).addScaledVector(A.axes.fwd, f).addScaledVector(A.axes.up, u).applyQuaternion(c);
  // The hand's turn that lays its fingers along f and its knuckle line along a (f and a square to each other).
  const handQuat = (A, f, a) => new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(f, a, new Vector3().crossVectors(f, a).multiplyScalar(A.sign)).multiply(A.handInv));
  // Where the two arm bones point for the wrist to be at W (as near as the arm's length allows), the elbow out toward `pole`.
  const solve = (A, W, pole) => {
    const to = W.clone().sub(wp(A.upper)), dir = to.clone().normalize();
    const D = Math.min(Math.max(to.length(), Math.abs(A.L1 - A.L2) * 1.02 + 1e-5), (A.L1 + A.L2) * 0.995);
    const a = (A.L1 * A.L1 - A.L2 * A.L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(A.L1 * A.L1 - a * a, 0));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (side.lengthSq() < 1e-8) side.copy(A.hingeL).applyQuaternion(wq(A.upper)).cross(dir);
    side.normalize();
    const uDir = dir.clone().multiplyScalar(a).addScaledVector(side, h).normalize();
    return { uDir, fDir: dir.clone().multiplyScalar(D).addScaledVector(uDir, -A.L1).normalize() };
  };
  // Reach: the whole arm is set afresh, the elbow folding on its own hinge.
  const reach = (A, W, pole) => {
    const { uDir, fDir } = solve(A, W, pole);
    const hinge = new Vector3().crossVectors(uDir, fDir);
    if (hinge.lengthSq() < 1e-6) hinge.copy(A.hingeL).applyQuaternion(wq(A.upper));
    setWorld(A.upper, new Quaternion().setFromRotationMatrix(frameOf(uDir, hinge.normalize())).multiply(A.upperInv));
    setWorld(A.fore, new Quaternion().setFromUnitVectors(A.foreL.clone().applyQuaternion(wq(A.fore)), fDir).multiply(wq(A.fore)));
  };
  // Nudge: the arm keeps the pose the move gave it and only swings as far as it must to bring the wrist to W.
  const nudge = (A, W) => {
    const { uDir, fDir } = solve(A, W, wp(A.fore).sub(wp(A.upper)));
    setWorld(A.upper, new Quaternion().setFromUnitVectors(wp(A.fore).sub(wp(A.upper)).normalize(), uDir).multiply(wq(A.upper)));
    setWorld(A.fore, new Quaternion().setFromUnitVectors(wp(A.hand).sub(wp(A.fore)).normalize(), fDir).multiply(wq(A.fore)));
  };
  // Turn the hand to q, rolling the forearm round its own length to follow it (a wrist bends but hardly twists).
  const setHand = (A, q) => {
    const axis = A.foreL.clone().applyQuaternion(wq(A.fore));
    const d = q.clone().multiply(wq(A.fore).multiply(A.handRel).invert());
    const k = d.x * axis.x + d.y * axis.y + d.z * axis.z;
    const roll = new Quaternion(axis.x * k, axis.y * k, axis.z * k, d.w);
    if (roll.lengthSq() > 1e-6) setWorld(A.fore, roll.normalize().multiply(wq(A.fore)));
    setWorld(A.hand, q);
  };
  // A hand on a shaft: its grip at P, the shaft along d (out past the thumb), the fingers as near to straight out from the
  // forearm as that allows.
  const gripShaft = (A, P, d, pole) => {
    let along = P.clone().sub(wp(A.upper)).normalize(), q = null;
    for (let i = 0; i < 3; i++) {
      const f = along.clone().addScaledVector(d, -along.dot(d));
      if (f.lengthSq() < 1e-4) f.copy(pole).addScaledVector(d, -pole.dot(d));
      q = handQuat(A, f.normalize(), d);
      reach(A, P.clone().sub(A.gripL.clone().applyQuaternion(q)), pole);
      along = A.foreL.clone().applyQuaternion(wq(A.fore));
    }
    setHand(A, q);
  };
  // Guards: worked out against the resting skeleton, kept as turns relative to the chest. Lengths are in metres.
  const fk = (A, upperDir, foreDir) => reach(A, wp(A.upper).addScaledVector(upperDir, A.L1).addScaledVector(foreDir, A.L2), upperDir);
  const facing = (A, c, yaw) => body(A, c, Math.sin(yaw * Math.PI / 180), Math.cos(yaw * Math.PI / 180), 0).normalize();
  const POSES = {
    // A strapped shield: elbow just in front of the hip, the forearm across the back of the shield with the fist on the grip
    // strap, the shield turned a little out to its own side.
    strap: (A, c, item) => {
      // Its face is tipped a little up, which brings the point out clear of the hip and thigh.
      const n = facing(A, c, 12).addScaledVector(body(A, c, 0, 0, 1), 0.16).normalize(), lie = (item.lie || 0) * Math.PI / 180;
      const top = body(A, c, 0, 0, 1); top.addScaledVector(n, -top.dot(n)).normalize();
      const lay = t => {
        const a = top.clone().applyAxisAngle(n, t), h = new Vector3().crossVectors(n, a).multiplyScalar(A.sign);
        return { a, f: h.multiplyScalar(Math.cos(lie)).addScaledVector(n, Math.sin(lie)) };
      };
      const tilt = 12 * Math.PI / 180;
      const { a, f } = lay(tilt).f.dot(top) > 0 ? lay(tilt) : lay(-tilt);
      fk(A, body(A, c, 0.5, 0.46, -0.82).normalize(), f);
      setHand(A, handQuat(A, f, a));
    },
    // A centre-grip shield: punched out in front of its own shoulder, the fist upright on the bar behind the boss.
    fist: (A, c) => {
      fk(A, body(A, c, 0.22, 0.5, -0.85).normalize(), body(A, c, -0.12, 0.92, 0.22).normalize());
      setHand(A, handQuat(A, facing(A, c, 10), body(A, c, 0, 0, 1)));
    },
    // A buckler: held well out in front of the chest at arm's length.
    buckler: (A, c) => {
      fk(A, body(A, c, 0.12, 0.78, -0.55).normalize(), body(A, c, -0.2, 0.95, 0.15).normalize());
      setHand(A, handQuat(A, facing(A, c, 0), body(A, c, 0, 0, 1)));
    },
    // A one-handed weapon beside a shield, at the ready: the fist in front of its own hip, out past the shield's edge
    // (item.room, from the shoulder), the weapon up and forward.
    ward: (A, c, item) => {
      const m = unitsPerMetre;
      gripShaft(A, wp(A.upper).add(body(A, c, item.room, 0.24 * m, -0.3 * m)), body(A, c, 0.22, 0.45, 0.87).normalize(), body(A, c, 0.5, -0.3, -1));
    },
    // A polearm at the ready: the leading hand up by its own shoulder, the head high over it, the butt down across the body.
    polearm: (A, c) => {
      const m = unitsPerMetre;
      gripShaft(A, wp(A.upper).add(body(A, c, -0.05 * m, 0.3 * m, -0.08 * m)), body(A, c, 0.35, 0.3, 0.85).normalize(), body(A, c, 0.5, -0.3, -1));
    },
    // A two-handed sword at the ready: hands low in front of the hip, the point up and forward.
    blade: (A, c) => {
      const m = unitsPerMetre;
      gripShaft(A, wp(A.upper).add(body(A, c, -0.12 * m, 0.3 * m, -0.3 * m)), body(A, c, 0.12, 0.5, 0.86).normalize(), body(A, c, 0.5, -0.3, -1));
    }
  };
  // Call with the skeleton at rest (attach does): returns the pose and leaves the arm at rest again.
  const makePose = (A, name, item) => {
    const c = wq(A.chest), inv = c.clone().invert();
    POSES[name](A, c, item || {});
    const pose = { upper: inv.clone().multiply(wq(A.upper)), fore: inv.clone().multiply(wq(A.fore)), hand: inv.clone().multiply(wq(A.hand)) };
    for (const b of [A.upper, A.fore, A.hand]) b.quaternion.copy(restLocal.get(b));
    A.upper.updateMatrixWorld(true);
    return pose;
  };
  // Lay a kept pose on an arm. `own` is how much of the move's own arm shows through (0 none, 1 all), and `grip` the same
  // for the hand alone (a weapon keeps its line better if the hand follows the pose more closely than the arm does).
  const applyPose = (A, P, own = 0, grip = own) => {
    const c = chestFrame(A);
    const anim = own > 0 || grip > 0 ? [wq(A.upper), wq(A.fore), wq(A.hand)] : null;
    [[A.upper, P.upper, own], [A.fore, P.fore, own], [A.hand, P.hand, grip]].forEach(([b, rel, k], i) => {
      const q = c.clone().multiply(rel);
      setWorld(b, k > 0 ? q.slerp(anim[i], k) : q);
    });
  };
  // ---------- A weapon beside a shield ----------
  // The moves were made empty-handed, so an arm swings across the body as if nothing were there, and a sword in that hand
  // goes straight through a shield in the other. So beside a shield the weapon arm is held at the ready, with a little of
  // the move showing through; and a strike is swung far enough out to pass the shield, and where it still would not, it
  // lands at the shield's edge and waits there until the move brings the arm back out.
  const UP = new Vector3(0, 1, 0);
  // The shield as the weapon arm `A` meets it: a box with a fence down its inner edge. Returns how far inside it the fist or
  // the weapon is (0 is clear) once the arm has opened round its shoulder by `yaw`. Over, under, well in front of and well
  // behind the shield the weapon is free.
  const shieldBox = (A, weapon, shield) => {
    const m = unitsPerMetre, s = A.side === "right" ? -1 : 1;
    weapon.object.updateWorldMatrix(true, false);
    shield.object.updateWorldMatrix(true, false);
    const S = wp(A.upper);
    // What must stay clear, from the shoulder: the fist, then the weapon's own marks, each with room for its width.
    const points = [[0, 0.07 * m], ...weapon.profile.map(([y, w]) => [y, Math.min(w, 0.2 * m) + 0.02 * m])]
      .map(([y, room]) => ({ r: new Vector3(0, y, 0).applyMatrix4(weapon.object.matrixWorld).sub(S), room }));
    // The shield: its middle, the way to the weapon's side of it, its own up and front, and half its width, height and depth.
    const sq = shield.object.getWorldQuaternion(new Quaternion());
    const side = new Vector3(s, 0, 0).applyQuaternion(sq), Y = new Vector3(0, 1, 0).applyQuaternion(sq), Z = new Vector3(0, 0, 1).applyQuaternion(sq);
    const half = shield.box.getSize(new Vector3()).multiplyScalar(0.5);
    const from = S.clone().sub(shield.box.getCenter(new Vector3()).applyMatrix4(shield.object.matrixWorld));
    const q = new Quaternion(), p = new Vector3();
    // 1 inside `full`, easing to 0 at `none`.
    const ease = (v, full, none) => { const t = (v - full) / (none - full); return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t); };
    const inside = yaw => {
      q.setFromAxisAngle(UP, s * yaw);
      let worst = 0;
      for (const { r, room } of points) {
        p.copy(r).applyQuaternion(q).add(from);
        const y = p.dot(Y), z = p.dot(Z);
        const near = ease(Math.abs(y), half.y, half.y + 0.15 * m) * (z < 0 ? ease(-z, half.z + 0.1 * m, half.z + 0.35 * m) : ease(z, half.z + 0.06 * m, half.z + 0.25 * m));
        if (near <= 0) continue;
        // The shield's own outline at this height (shield.outline: its half width at 13 heights, bottom to top).
        const at = Math.min(12, Math.max(0, (y / half.y + 1) * 6)), i = Math.min(11, Math.floor(at));
        const edge = shield.outline[i] + (shield.outline[i + 1] - shield.outline[i]) * (at - i);
        const d = edge + room - (1 - near) * 0.5 * m - p.dot(side);
        if (d > worst) worst = d;
      }
      return worst;
    };
    return { inside, edge: half.x - from.dot(side), s };
  };
  const CLEAR = 0.004 * unitsPerMetre;
  // One strike with this weapon and shield, read through once at 60 moments: the least the arm has to open (in steps of
  // 10 degrees) for the whole swing to pass the shield, and, where even 50 does not do it, the stretches (`runs`) the weapon
  // would spend inside the shield, each with the arm as it stands just before and just after, measured from the chest.
  const readStrike = (A, B, clip, weapon, shield) => {
    const N = 60, act = mixer.clipAction(clip), turns = [0, 10, 20, 30, 40, 50].map(d => d * Math.PI / 180);
    mixer.stopAllAction();
    act.reset().setEffectiveWeight(1).play();
    // (A first reading from the middle of the move, so the one at its start is sure to be written to the bones.)
    act.time = clip.duration / 2;
    mixer.update(0);
    const shots = [];
    for (let i = 0; i < N; i++) {
      act.time = clip.duration * i / N;
      mixer.update(0);
      applyPose(B, B.guard);
      const box = shieldBox(A, weapon, shield);
      shots.push({ deep: turns.map(box.inside), chest: wq(A.chest), arm: [wq(A.upper), wq(A.fore), wq(A.hand)] });
    }
    act.stop();
    let pick = 0, fewest = Infinity;
    turns.forEach((t, k) => { const n = shots.filter(x => x.deep[k] > CLEAR).length; if (n < fewest) { fewest = n; pick = k; } });
    const yaw = turns[pick], spin = new Quaternion().setFromAxisAngle(UP, (A.side === "right" ? -1 : 1) * yaw);
    // A moment either side of each one inside counts too: the readings are a sixtieth of the move apart.
    const hit = shots.map(x => x.deep[pick] > CLEAR), stuck = hit.map((x, i) => x || hit[(i + 1) % N] || hit[(i - 1 + N) % N]);
    fewest = stuck.filter(Boolean).length;
    const pose = i => { const x = shots[i], inv = x.chest.clone().invert(); return x.arm.map(q => inv.clone().multiply(spin).multiply(q)); };
    const runs = [];
    if (fewest > 0 && fewest < N) {
      // Walk round the loop from a clear moment, so a stretch that runs over the end of the move stays in one piece.
      const start = stuck.indexOf(false);
      for (let n = 1; n <= N; n++) {
        const i = (start + n) % N;
        if (!stuck[i] || stuck[(i - 1 + N) % N]) continue;
        let len = 1;
        while (stuck[(i + len) % N]) len++;
        // `rest` is how fully the arm comes back to the ready in the middle of the stretch: all the way in a long one.
        runs.push({ from: ((i - 1 + N) % N) / N, span: (len + 1) / N, a: pose((i - 1 + N) % N), b: pose((i + len) % N), rest: Math.min(1, ((len + 1) / N) * clip.duration / 0.6) });
      }
    }
    return { yaw, spin, runs, never: fewest >= N };
  };
  // Called with the skeleton at rest, after anything is picked up: sets up the weapon arm beside a shield, or clears it.
  const settle = () => {
    let read = false;
    for (const side of ["right", "left"]) {
      const A = arms[side], other = side === "right" ? "left" : "right", B = arms[other];
      if (!A) continue;
      A.ward = A.strikes = null; A.k = 0;
      const weapon = state.slots[side], shield = state.slots[other];
      if (A.guard || !B || !B.guard || !weapon.object || !weapon.profile || weapon.item.twoHanded || !shield.object || !shield.outline) continue;
      // With the shield up on the resting body, see how far out from the weapon shoulder its inner edge comes.
      applyPose(B, B.guard);
      const { edge } = shieldBox(A, weapon, shield);
      for (const b of [B.upper, B.fore, B.hand]) b.quaternion.copy(restLocal.get(b));
      B.upper.updateMatrixWorld(true);
      A.ward = makePose(A, "ward", { room: Math.max(0.06 * unitsPerMetre, edge + 0.14 * unitsPerMetre) });
      A.strikes = new Map(clips.filter(c => STRIKE.test(c.name)).map(c => [c, readStrike(A, B, c, weapon, shield)]));
      read = true;
    }
    if (read) state.rest.apply();
  };
  const wardArm = (A, dt) => {
    const strike = current && A.strikes.get(current);
    const want = strike && !strike.never ? 1 : 0;
    A.k += Math.max(-dt / 0.3, Math.min(dt / 0.3, want - A.k));
    if (dt === 0) A.k = want;
    if (strike && A.k > 0 && action) {
      const t = ((action.time / current.duration) % 1 + 1) % 1;
      const run = strike.runs.find(r => ((t - r.from) % 1 + 1) % 1 < r.span);
      if (run) {
        // Landed at the shield's edge: ease from the arm as it arrived, back to the ready, and on to the arm as it leaves.
        const step = (v, lo, hi) => { const x = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return x * x * (3 - 2 * x); };
        const u = (((t - run.from) % 1 + 1) % 1) / run.span, c = wq(A.chest), ready = chestFrame(A);
        const back = run.rest * step(u, 0, 0.35) * (1 - step(u, 0.65, 1));
        [[A.upper, A.ward.upper], [A.fore, A.ward.fore], [A.hand, A.ward.hand]].forEach(([b, rel], i) =>
          setWorld(b, c.clone().multiply(run.a[i].clone().slerp(run.b[i], step(u, 0, 1))).slerp(ready.clone().multiply(rel), back)));
      } else if (strike.yaw) setWorld(A.upper, strike.spin.clone().multiply(wq(A.upper)));
    }
    const e = A.k * A.k * (3 - 2 * A.k);
    if (e < 1) applyPose(A, A.ward, 0.3 + 0.7 * e, e);
  };
  // Two hands on one weapon: the leading hand carries it, the other is put on the shaft every frame. In a strike the leading
  // arm follows the move; in every other move it holds the weapon at the ready.
  let two = null;
  const STRIKE = /slash|chop|strike|swing|cut|thrust|victory/i;
  const holdArms = dt => {
    live = true;
    try { holdNow(dt); } finally { live = false; }
  };
  const holdNow = dt => {
    for (const side of ["right", "left"]) { const A = arms[side]; if (A && A.guard) applyPose(A, A.guard); }
    for (const side of ["right", "left"]) { const A = arms[side]; if (A && A.ward) wardArm(A, dt); }
    if (!two) return;
    const { lead, follow, holder } = two;
    const want = current && STRIKE.test(current.name) ? 1 : 0;
    two.w += Math.max(-dt / 0.3, Math.min(dt / 0.3, want - two.w));
    if (two.w < 1) applyPose(lead, two.pose, two.w * two.w * (3 - 2 * two.w));
    const shaft = () => {
      const P = holder.getWorldPosition(new Vector3()), d = new Vector3(0, 1, 0).applyQuaternion(holder.getWorldQuaternion(new Quaternion()));
      return { d, at: P.addScaledVector(d, two.gap) };
    };
    let { d, at } = shaft();
    // A one-handed swing goes wider than two hands can: bring the leading hand in until the other one reaches its place.
    const off = at.clone().sub(wp(follow.upper)), far = (follow.L1 + follow.L2) * 0.97;
    if (off.length() > far) {
      const q = wq(lead.hand);
      nudge(lead, wp(lead.hand).sub(off.multiplyScalar(1 - far / off.length())));
      setWorld(lead.hand, q);
      ({ d, at } = shaft());
    }
    gripShaft(follow, at, d, body(follow, chestFrame(follow), 0.6, -0.3, -1));
  };
  state.hold = {
    has: side => !!arms[side],
    guard: (side, name, item) => { if (arms[side]) arms[side].guard = POSES[name] ? makePose(arms[side], name, item) : null; },
    // The weapon in `side`'s hand takes the other hand too: gear.json's hands is how far along the shaft that hand sits, in
    // metres (minus is toward the butt).
    two: (side, item, holder) => {
      const lead = arms[side], follow = arms[side === "right" ? "left" : "right"];
      if (!lead || !follow) return;
      two = { lead, follow, holder, w: 0, pose: makePose(lead, item.kind === "polearm" ? "polearm" : "blade", item), gap: (item.hands ?? (item.kind === "polearm" ? -0.45 : -0.11)) * unitsPerMetre };
      state.curl(follow.side, true);
    },
    settle,
    release: side => {
      for (const A of [arms.right, arms.left]) if (A) A.ward = A.strikes = null;
      if (arms[side]) arms[side].guard = null;
      if (two && two.lead.side === side) { state.curl(two.follow.side, false); two = null; }
      else if (two && two.follow.side === side) state.curl(side, true);
    }
  };

  // Moves
  let current = null;
  const prettyName = n => String(n || "Move").replace(/^.*[|:]/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\w/, c => c.toUpperCase());
  function play(clip, fade = true) {
    current = clip;
    const next = clip ? mixer.clipAction(clip) : null;
    if (action && action !== next) { if (fade) action.fadeOut(0.25); else action.stop(); }
    if (next) { next.reset().setLoop(LoopRepeat, Infinity); if (fade) next.fadeIn(0.25); next.play(); }
    action = next;
    root.querySelectorAll("[data-move]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.move === (clip ? clip.name : ""))));
  }
  const movesBox = $("[data-moves]");
  if (clips.length) {
    movesBox.innerHTML = clips.map(c => `<button type="button" class="chip-btn" data-move="${escapeHtml(c.name)}" aria-pressed="false">${escapeHtml(prettyName(c.name))}</button>`).join("");
    movesBox.addEventListener("click", e => {
      const b = e.target.closest("[data-move]");
      if (!b) return;
      const clip = clips.find(c => c.name === b.dataset.move) || null;
      if (!clip) { state.rest.apply(); }
      play(clip);
      remember();
    });
    // fighters.json can name the idle a fighter starts in ("idle": "Feminine idle"); a shared link can name any move (m=).
    const idle = (x.idle && clips.find(c => c.name === x.idle)) || clips.find(c => /idle|stand|breath/i.test(c.name)) || clips[0];
    play(clips.find(c => c.name === params.get("m")) || idle, false);
  } else {
    movesBox.innerHTML = `<p class="muted small">${bones.length ? `${escapeHtml(first)} has a skeleton but no moves yet.` : `Moves come once ${escapeHtml(first)}'s model is rigged.`}</p>`;
  }

  // The page's own address keeps what is in each hand (r=, l=) and the move playing (m=), so the 4K switch, a reload and a
  // shared link all open the same way.
  const loadout = () => ({ r: state.slots.right.item ? state.slots.right.item.id : "", l: state.slots.left.item ? state.slots.left.item.id : "", m: current ? current.name : "" });
  const remember = () => {
    const next = new URL(location.href);
    for (const [k, v] of Object.entries(loadout())) next.searchParams.set(k, v);
    history.replaceState(null, "", next);
  };

  // Weapons
  const byHand = side => gear.filter(g => g.hand === side || g.hand === "either");
  const handBox = side => $(`[data-hand="${side}"]`);
  function renderHand(side) {
    const box = handBox(side);
    if (!state.hands) { box.innerHTML = `<p class="muted small">Weapons come once the model has a skeleton.</p>`; return; }
    const chosen = state.slots[side].item;
    // A two-handed weapon in the other hand has this hand on it too.
    const other = state.slots[side === "right" ? "left" : "right"].item;
    const empty = !chosen && other && other.twoHanded ? `On the ${escapeHtml(other.name.toLowerCase())}` : "Empty";
    const turns = chosen && chosen.kind !== "shield" && chosen.kind !== "buckler";
    box.innerHTML = `<button type="button" class="chip-btn" data-gear="" aria-pressed="${!chosen}">${empty}</button>` +
      byHand(side).map(g => `<button type="button" class="chip-btn" data-gear="${escapeHtml(g.id)}" aria-pressed="${chosen && chosen.id === g.id}">${escapeHtml(g.name)}</button>`).join("") +
      (turns ? `<button type="button" class="chip-btn ghost" data-turn title="Turn the grip a quarter turn">Turn grip</button>` : "");
  }
  for (const side of ["right", "left"]) {
    renderHand(side);
    handBox(side).addEventListener("click", async e => {
      const turn = e.target.closest("[data-turn]");
      const slot = state.slots[side];
      if (turn && slot.item) { slot.turn = ((slot.turn || 0) + 1) % 4; await attach(state, side, slot.item); renderHand(side); return; }
      const b = e.target.closest("[data-gear]");
      if (!b) return;
      const item = gear.find(g => g.id === b.dataset.gear) || null;
      // A two-handed weapon takes both hands.
      if (item && item.twoHanded) { await attach(state, side === "right" ? "left" : "right", null); renderHand(side === "right" ? "left" : "right"); }
      const other = state.slots[side === "right" ? "left" : "right"].item;
      if (item && other && other.twoHanded) { await attach(state, side === "right" ? "left" : "right", null); renderHand(side === "right" ? "left" : "right"); }
      slot.turn = 0;
      b.setAttribute("aria-busy", "true");
      try { await attach(state, side, item); } catch (error) { console.warn("Weapon failed to load.", error); }
      renderHand("right"); renderHand("left");
      remember();
    });
  }
  // What the fighter starts with: the link's own r= and l=, or else the fighter's kit in fighters.json ("right", "left").
  if (state.hands) {
    const asked = params.has("r") || params.has("l");
    const first = side => byHand(side).find(g => g.id === (asked ? params.get(side[0]) : x[side])) || null;
    const start = { right: first("right"), left: first("left") };
    if (start.right && start.right.twoHanded) start.left = null;
    else if (start.left && start.left.twoHanded) start.right = null;
    for (const side of ["right", "left"]) {
      if (!start[side]) continue;
      try { await attach(state, side, start[side]); } catch (error) { console.warn("Weapon failed to load.", error); }
    }
    renderHand("right"); renderHand("left");
  }

  // Turn the model around (for models made facing away).
  $("[data-flip]").addEventListener("click", () => {
    model.rotation.y += Math.PI;
    state.facingYaw += Math.PI;
  });

  // Share
  $("[data-share]").addEventListener("click", async () => {
    const link = `${location.origin}/3d?${new URLSearchParams({ f: id, ...loadout() })}`;
    try {
      if (navigator.share) await navigator.share({ title: `${name} in 3D`, text: `${name} of the Red Deer Reavers, in 3D`, url: link });
      else { await navigator.clipboard.writeText(link); $("[data-share]").textContent = "Link copied"; setTimeout(() => { $("[data-share]").textContent = "Share"; }, 2000); }
    } catch { /* cancelled */ }
  });

  // Framing: a raised sword or a polearm reaches well past the fighter, so the camera steps back and looks a little higher
  // for as long as the weapon needs the room, and comes back in once it has stayed low for a few seconds. The view keeps
  // whatever turn and zoom the visitor gave it.
  const view = { top: 1.2, tall: 1.32, peak: [1.2, 1.32], quiet: 0 };
  const reframe = dt => {
    let top = 1.2, wide = 0;
    const p = new Vector3();
    for (const slot of [state.slots.right, state.slots.left]) {
      if (!slot.object || !slot.profile) continue;
      slot.object.updateWorldMatrix(true, false);
      for (const y of [slot.box.min.y, slot.box.max.y]) {
        p.set(0, y, 0).applyMatrix4(slot.object.matrixWorld);
        top = Math.max(top, p.y / height + 0.1);
        wide = Math.max(wide, Math.hypot(p.x, p.z) / height + 0.08);
      }
    }
    const tall = Math.max(1.32, top + 0.12, (2 * wide) / Math.max(camera.aspect, 0.6));
    // Hold the most room asked for lately, so the view does not pump in and out with every swing.
    if (top >= view.peak[0] && tall >= view.peak[1]) view.quiet = 0; else view.quiet += dt;
    if (view.quiet > 4) { const k = 1 - Math.exp(-dt / 1.5); view.peak[0] += (top - view.peak[0]) * k; view.peak[1] += (tall - view.peak[1]) * k; }
    view.peak[0] = Math.max(view.peak[0], top); view.peak[1] = Math.max(view.peak[1], tall);
    const k = dt > 0 ? 1 - Math.exp(-dt / 0.25) : 1;
    const nextTop = view.top + (view.peak[0] - view.top) * k, nextTall = view.tall + (view.peak[1] - view.tall) * k;
    if (Math.abs(nextTop - view.top) < 1e-5 && Math.abs(nextTall - view.tall) < 1e-5) return;
    camera.position.sub(controls.target).multiplyScalar(nextTall / view.tall);
    controls.target.y += ((nextTop - view.top) / 2) * height;
    camera.position.add(controls.target);
    view.top = nextTop; view.tall = nextTall;
  };

  // Render loop: only while the page is visible.
  const timer = new Timer();
  let framed = false;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (!framed) {
        // On a tall phone screen step back so a fighter with a polearm still fits across.
        framed = true;
        const back = Math.max(1, 0.95 / camera.aspect);
        camera.position.sub(controls.target).multiplyScalar(back).add(controls.target);
      }
    }
  }
  // One frame: the move, then the arms that hold something, then the fingers.
  const frame = dt => {
    uncurl();
    unhold();
    mixer.update(dt);
    holdArms(dt);
    curl();
    if (festive.outfit) festive.outfit.update(dt);
    if (festive.sky) festive.sky.update(dt);
    reframe(dt);
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    resize();
    timer.update();
    frame(Math.min(timer.getDelta(), 0.1));
  });
  $("[data-stage-status]").hidden = true;
  root.classList.add("is-ready");
  window.__fighter3d = { scene, model, mixer, state, camera, renderer, controls, frame, clips, play, arms, festive };
}

main().catch(error => { console.error(error); fail("Something went wrong", "Reload the page to try again."); });
