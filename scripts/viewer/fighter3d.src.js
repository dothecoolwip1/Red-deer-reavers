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

const root = document.querySelector("[data-fighter3d]");
const params = new URLSearchParams(location.search);
const wanted = String(params.get("f") || "").toLowerCase();
const $ = sel => root.querySelector(sel);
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
    gearCache.set(item.id, loader.loadAsync(new URL(item.file, location.href).href).then(g => {
      const obj = g.scene;
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      return obj;
    }));
  }
  return gearCache.get(item.id).then(obj => obj.clone(true));
}

/**
 * Puts a weapon in a hand. The gear files stand upright with the grip at the bottom (shields face +Z, top up). In the rest
 * pose (arms out, palms down) a held weapon points forward and a shield strapped along the forearm faces up, so the weapon is placed in
 * world space against the resting skeleton and then hung on the bone, which keeps that grip through every move.
 */
function attach(state, side, item) {
  const slot = state.slots[side];
  if (slot.object) { slot.object.removeFromParent(); slot.object = null; }
  slot.item = item || null;
  if (!item && state.curl) state.curl(side, false);
  if (state.guard) state.guard.set(side, false);
  if (!item || !state.hands) return Promise.resolve();
  const token = (slot.token = Symbol(item.id));
  return loadGear(item).then(obj => {
    if (slot.token !== token) return;
    const { rest, hands, unitsPerMetre } = state;
    const forward = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), state.facingYaw);
    const holder = new Group();
    holder.name = `${side}-${item.id}`;
    // A shield's face is its thinnest side across (or gear.json's face: "x", "-x", "z" or "-z", the way its front looks): turn it so the face looks along +Z.
    let box = new Box3().setFromObject(obj);
    if (item.kind === "shield" || item.kind === "buckler") {
      const s0 = box.getSize(new Vector3());
      const turn = { x: -Math.PI / 2, "-x": Math.PI / 2, z: 0, "-z": Math.PI }[item.face || (s0.x < s0.z ? "x" : "z")] ?? 0;
      if (turn) { obj.rotation.y = turn; obj.updateMatrixWorld(true); box = new Box3().setFromObject(obj); }
    }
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
    obj.position.set(-centre.x * scale, -gripY * scale, -centre.z * scale);
    holder.add(obj);

    // Pose the skeleton at rest, place the holder in world space against the hand's own bones, then hang it on the hand.
    rest.apply();
    const bone = hands[side];
    const g = gripFrame(bone, state.model, unitsPerMetre);
    const m = unitsPerMetre;
    // Basis for the holder: its +Y (the weapon's length) and +Z (a shield's face, an axe's front, a blade's edge) in world space.
    let y, z, at;
    let guarded = false;
    if (item.kind === "buckler" && state.guard && state.guard.has(side)) {
      // Punched out in front of the chest, face forward, the fist on the centre grip behind the boss.
      const p = state.guard.pose(side, "buckler");
      guarded = true;
      z = forward.clone();
      y = new Vector3(0, 1, 0);
      const ahead = p.wrist.clone().sub(p.elbow).normalize();
      at = p.wrist.clone().addScaledVector(ahead, 0.06 * m).addScaledVector(z, size.z * scale * 0.2);
    } else if (item.kind === "shield" && state.guard && state.guard.has(side)) {
      // Held up in guard: the arm bent across in front of the body, the shield upright on the forearm and facing forward,
      // its top leaning a little in toward the head.
      const p = state.guard.pose(side, "shield");
      guarded = true;
      const up = new Vector3(0, 1, 0);
      z = forward.clone();
      y = up.clone().addScaledVector(p.out, -0.12).addScaledVector(z, 0.08);
      y.addScaledVector(z, -y.dot(z)).normalize();
      const depth = size.z * scale;
      at = p.elbow.clone().lerp(p.wrist, 0.55).addScaledVector(z, 0.07 * m + depth / 2);
    } else if (item.kind === "shield") {
      // Strapped on the forearm: top toward the elbow, face out from the back of the forearm, the grip in the fist.
      // Turned mostly to the front, the way a fighter carries a lowered shield, so it clears the thigh.
      y = g.toElbow.clone();
      z = g.palm.clone().negate().multiplyScalar(0.5).addScaledVector(forward, 0.87);
      z.addScaledVector(y, -z.dot(y)).normalize();
      const depth = size.z * scale;
      at = g.grip.clone().addScaledVector(z, 0.1 * m + depth / 2);
    } else if (item.kind === "buckler") {
      // Fist on the centre grip, face out past the knuckles.
      y = g.across.clone(); z = g.fingers.clone();
      at = g.grip.clone().addScaledVector(g.fingers, 0.03 * m);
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
    holder.rotateY((slot.turn || 0) * Math.PI / 2);
    state.curl(side, true);
    state.scene.add(holder);
    (guarded ? state.hands[side] : g.bone).attach(holder);
    if (guarded) state.guard.set(side, true);
    slot.object = holder;
    state.resume();
  });
}


// ---------- Page ----------

async function main() {
  if (!root) return;

  const [fighters, gear] = await Promise.all([
    fetch("assets/models/fighters/fighters.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch("assets/models/gear/gear.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => [])
  ]);
  // No fighter asked for: show the homepage, a card for every fighter, and load nothing heavy.
  const home = document.querySelector("[data-f3d-home]");
  if (!wanted && home && fighters.length) {
    root.hidden = true;
    home.hidden = false;
    home.querySelector("[data-f3d-list]").innerHTML = fighters.map(f => `<li><a class="f3d-card" href="/3d?f=${encodeURIComponent(f.id)}">` +
      (f.poster ? `<img src="${escapeHtml(f.poster)}" alt="" width="480" height="640" loading="lazy" decoding="async">` : `<span class="f3d-card-blank" aria-hidden="true"></span>`) +
      `<span class="f3d-card-name">${escapeHtml(f.name)}</span><span class="f3d-card-go">Open in 3D</span></a></li>`).join("");
    return;
  }
  const x = fighters.find(f => f.id === wanted) || fighters[0] || null;
  const picker = $("[data-fighters]");
  picker.innerHTML = fighters.map(f => `<a class="chip-btn" href="?f=${encodeURIComponent(f.id)}" ${f === x ? " aria-current=\"page\"" : ""}>${escapeHtml(f.name)}</a>`).join("");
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
  let action = null;
  const state = {
    scene, model, unitsPerMetre, facingYaw: 0,
    hands: findHands(model, forward),
    slots: { right: { object: null, item: null, turn: 0 }, left: { object: null, item: null, turn: 0 } },
    rest: { apply: () => { curled.clear(); mixer.stopAllAction(); for (const [b, p, q, s] of restPose) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); } model.updateMatrixWorld(true); } },
    resume: () => { if (current) play(current, false); },
    curl: () => {}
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

  // Shield guard: a fighter with a shield keeps it up in front of the body, whatever the move does with that arm (the moves
  // were made empty-handed). The arm's pose is worked out once against the chest, then laid on top of each frame.
  const guards = { right: null, left: null };
  const notMain = b => /twist|share/i.test(b.name);
  const upChain = b => { let p = b.parent; while (p && p.isBone && notMain(p)) p = p.parent; return p && p.isBone ? p : null; };
  const wq = b => b.getWorldQuaternion(new Quaternion());
  const wp = b => b.getWorldPosition(new Vector3());
  const setWorld = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };
  const restLocal = new Map(restPose.map(([b, , q]) => [b, q]));
  if (state.hands) {
    for (const side of ["right", "left"]) {
      const hand = state.hands[side];
      const fore = upChain(hand), upper = fore && upChain(fore), chest = upper && upper.parent && upper.parent.parent;
      if (!fore || !upper || !chest || !chest.isBone) continue;
      const extras = [];
      for (const b of [upper, fore]) for (const c of b.children) if (c.isBone && notMain(c)) c.traverse(d => { if (d.isBone) extras.push(d); });
      guards[side] = { hand, fore, upper, chest, extras, on: false, rel: null };
    }
  }
  // Work out the guard against the rest pose (arms out). Body axes: up, forward (+Z) and out to this side.
  const guardPose = (side, kind) => {
    const G = guards[side];
    G.kind = kind;
    G.chestRest = wq(G.chest);
    const up = new Vector3(0, 1, 0), fwd = new Vector3(0, 0, 1);
    const out = wp(G.hand).sub(wp(G.chest)); out.y = 0; out.addScaledVector(fwd, -out.dot(fwd)).normalize();
    // A shield: elbow down by the side, forearm up and across the front. A buckler: fist punched out in front of the chest.
    const buckler = kind === "buckler";
    const upperDir = buckler
      ? up.clone().multiplyScalar(-0.55).addScaledVector(fwd, 0.75).addScaledVector(out, 0.2).normalize()
      : up.clone().multiplyScalar(-0.9).addScaledVector(fwd, 0.3).addScaledVector(out, 0.28).normalize();
    const foreDir = buckler
      ? up.clone().multiplyScalar(0.15).addScaledVector(fwd, 0.95).addScaledVector(out, -0.2).normalize()
      : up.clone().multiplyScalar(0.5).addScaledVector(fwd, 0.78).addScaledVector(out, -0.38).normalize();
    const qa = new Quaternion().setFromUnitVectors(wp(G.fore).sub(wp(G.upper)).normalize(), upperDir);
    const f1 = wp(G.hand).sub(wp(G.fore)).normalize().applyQuaternion(qa);
    const qb = new Quaternion().setFromUnitVectors(f1, foreDir);
    // Twist the forearm so the palm faces in toward the body and the back of the forearm faces out, where the shield goes.
    const palm = gripFrame(G.hand, model, unitsPerMetre).palm.clone().applyQuaternion(qa).applyQuaternion(qb);
    const want = out.clone().negate();
    palm.addScaledVector(foreDir, -palm.dot(foreDir)).normalize();
    want.addScaledVector(foreDir, -want.dot(foreDir)).normalize();
    const ang = Math.atan2(new Vector3().crossVectors(palm, want).dot(foreDir), palm.dot(want));
    const qc = new Quaternion().setFromAxisAngle(foreDir, ang);
    const turnF = qc.clone().multiply(qb).multiply(qa);
    const c0 = wq(G.chest).invert();
    G.rel = {
      upper: c0.clone().multiply(qa.clone().multiply(wq(G.upper))),
      fore: c0.clone().multiply(turnF.clone().multiply(wq(G.fore))),
      hand: c0.clone().multiply(turnF.clone().multiply(wq(G.hand)))
    };
    G.out = out;
  };
  // The chest as the guard sees it: its turn about the vertical in full, but only a little of its lean, so a shield stays
  // upright when the body pitches back for a kick or forward for a bow.
  const chestFrame = G => {
    const actual = wq(G.chest);
    const delta = actual.clone().multiply(G.chestRest.clone().invert());
    const f = new Vector3(0, 0, 1).applyQuaternion(delta); f.y = 0;
    if (f.lengthSq() < 1e-6) return actual;
    const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(f.x, f.z));
    return yaw.multiply(G.chestRest).slerp(actual, 0.2);
  };
  const applyGuard = side => {
    const G = guards[side];
    const c = chestFrame(G);
    setWorld(G.upper, c.clone().multiply(G.rel.upper));
    setWorld(G.fore, c.clone().multiply(G.rel.fore));
    for (const b of G.extras) b.quaternion.copy(restLocal.get(b));
    setWorld(G.hand, c.clone().multiply(G.rel.hand));
  };
  state.guard = {
    has: side => !!guards[side],
    // With the skeleton at rest: put the arm in its guard and say where the shield goes.
    pose: (side, kind) => { const G = guards[side]; if (!G.rel || G.kind !== kind) guardPose(side, kind); applyGuard(side); model.updateMatrixWorld(true);
      return { fore: G.fore, hand: G.hand, elbow: wp(G.fore), wrist: wp(G.hand), out: G.out.clone() }; },
    set: (side, on) => { if (guards[side]) guards[side].on = on; }
  };
  const guard = () => { for (const side of ["right", "left"]) if (guards[side] && guards[side].on && guards[side].rel) applyGuard(side); };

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
    movesBox.innerHTML = `<button type="button" class="chip-btn" data-move="" aria-pressed="false">Stand</button>` +
      clips.map(c => `<button type="button" class="chip-btn" data-move="${escapeHtml(c.name)}" aria-pressed="false">${escapeHtml(prettyName(c.name))}</button>`).join("");
    movesBox.addEventListener("click", e => {
      const b = e.target.closest("[data-move]");
      if (!b) return;
      const clip = clips.find(c => c.name === b.dataset.move) || null;
      if (!clip) { state.rest.apply(); }
      play(clip);
    });
    // fighters.json can name the idle a fighter starts in ("idle": "Feminine idle").
    const idle = (x.idle && clips.find(c => c.name === x.idle)) || clips.find(c => /idle|stand|breath/i.test(c.name)) || clips[0];
    play(idle, false);
  } else {
    movesBox.innerHTML = `<p class="muted small">${bones.length ? `${escapeHtml(first)} has a skeleton but no moves yet.` : `Moves come once ${escapeHtml(first)}'s model is rigged.`}</p>`;
  }

  // Weapons
  const byHand = side => gear.filter(g => g.hand === side || g.hand === "either");
  const handBox = side => $(`[data-hand="${side}"]`);
  function renderHand(side) {
    const box = handBox(side);
    if (!state.hands) { box.innerHTML = `<p class="muted small">Weapons come once the model has a skeleton.</p>`; return; }
    const chosen = state.slots[side].item;
    box.innerHTML = `<button type="button" class="chip-btn" data-gear="" aria-pressed="${!chosen}">Empty</button>` +
      byHand(side).map(g => `<button type="button" class="chip-btn" data-gear="${escapeHtml(g.id)}" aria-pressed="${chosen && chosen.id === g.id}">${escapeHtml(g.name)}</button>`).join("") +
      (chosen ? `<button type="button" class="chip-btn ghost" data-turn title="Turn the grip a quarter turn">Turn grip</button>` : "");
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
      renderHand(side);
    });
  }

  // Turn the model around (for models made facing away).
  $("[data-flip]").addEventListener("click", () => {
    model.rotation.y += Math.PI;
    state.facingYaw += Math.PI;
  });

  // Share
  $("[data-share]").addEventListener("click", async () => {
    const link = `${location.origin}/3d?f=${encodeURIComponent(id)}`;
    try {
      if (navigator.share) await navigator.share({ title: `${name} in 3D`, text: `${name} of the Red Deer Reavers, in 3D`, url: link });
      else { await navigator.clipboard.writeText(link); $("[data-share]").textContent = "Link copied"; setTimeout(() => { $("[data-share]").textContent = "Share"; }, 2000); }
    } catch { /* cancelled */ }
  });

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
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    resize();
    timer.update();
    uncurl();
    mixer.update(Math.min(timer.getDelta(), 0.1));
    guard();
    curl();
    controls.update();
    renderer.render(scene, camera);
  });
  $("[data-stage-status]").hidden = true;
  root.classList.add("is-ready");
  window.__fighter3d = { scene, model, mixer, state, camera, renderer, controls };
}

main().catch(error => { console.error(error); fail("Something went wrong", "Reload the page to try again."); });
