// The 3D fighter page (fighter3d.html). Bundled into assets/js/fighter3d.js by `npm run viewer`; edit this file, not the bundle.
//
// Loads the fighter's model from their Reavers profile (model_url, or model_lite_url on phones), plays the moves baked into
// it, and puts the club's buhurt weapons and shields (assets/models/gear/gear.json) in its hands. A model without a skeleton
// still spins and zooms; weapons need the hand bones a rig adds.
import {
  ACESFilmicToneMapping, AnimationMixer, Box3, CircleGeometry, DirectionalLight, Group, HemisphereLight, LoopRepeat,
  Matrix4, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, ShadowMaterial, SRGBColorSpace, Timer, Vector3, WebGLRenderer
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const root = document.querySelector("[data-fighter3d]");
const BOS = window.BUHURTOS;
const params = new URLSearchParams(location.search);
const id = String(params.get("id") || "").toLowerCase();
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
    obj.scale.multiplyScalar(scale);
    // Move the grip to the holder's origin: grip is measured up from the bottom of the file.
    const gripY = box.min.y + size.y * (item.grip ?? 0.1);
    const centre = box.getCenter(new Vector3());
    obj.position.set(-centre.x * scale, -gripY * scale, -centre.z * scale);
    holder.add(obj);

    // Pose the skeleton at rest, place the holder in world space, then hang it on the hand.
    rest.apply();
    const bone = hands[side];
    bone.updateWorldMatrix(true, false);
    const at = bone.getWorldPosition(new Vector3());
    const out = new Vector3().crossVectors(new Vector3(0, 1, 0), forward).normalize().multiplyScalar(side === "left" ? 1 : -1);
    const fwd = forward.clone();
    const up = new Vector3(0, 1, 0);
    // Basis for the holder: its +Y (the weapon's length) and +Z (a shield's face, an axe's front) in world space.
    let y, z;
    if (item.kind === "buckler") { y = fwd; z = out.clone(); }  // gripped in the fist, face out past the knuckles
    else if (item.kind === "shield") { y = out.clone().negate(); z = up; } // strapped along the forearm, top at the elbow, face up while the palm faces down
    else if (item.kind === "polearm") { y = fwd; z = up.clone().negate(); }
    else { y = fwd.clone().multiplyScalar(0.8).addScaledVector(up, 0.6).normalize(); z = out.clone(); } // blade forward and up, edge toward the knuckles
    const x = new Vector3().crossVectors(y, z).normalize();
    z = new Vector3().crossVectors(x, y).normalize();
    holder.quaternion.copy(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)));
    // A shield sits on the forearm a little back from the wrist; a polearm is held with the hand partway up the haft.
    const offset = item.kind === "shield" ? out.clone().multiplyScalar(-0.12 * unitsPerMetre).add(up.clone().multiplyScalar(0.06 * unitsPerMetre)) : new Vector3();
    holder.position.copy(at).add(offset);
    holder.rotateY((slot.turn || 0) * Math.PI / 2);
    state.scene.add(holder);
    bone.attach(holder);
    slot.object = holder;
    state.resume();
  });
}


// ---------- Page ----------

async function main() {
  if (!root) return;

  if (!BOS || !BOS.isId(id)) return fail("Fighter not found", `That link does not point at a fighter. <a href="team.html">Meet the fighters</a>.`);
  const [extras, fighter, gear] = await Promise.all([
    BOS.reaversProfiles ? BOS.reaversProfiles([id]).catch(() => new Map()) : new Map(),
    BOS.fighter(id).catch(() => null),
    fetch("assets/models/gear/gear.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => [])
  ]);
  const x = extras.get(id) || null;
  const name = fighter ? fighter.name : "Reavers fighter";
  const first = name.split(" ")[0];
  document.title = `${name} in 3D | Red Deer Reavers`;
  $("[data-name]").textContent = name;
  $("[data-nickname]").textContent = x && x.nickname ? `“${x.nickname}”` : "";
  $("[data-profile-link]").href = `fighter.html?id=${encodeURIComponent(id)}`;
  if (!x || !x.model) return fail(`No 3D model for ${first} yet`, `<a href="fighter.html?id=${encodeURIComponent(id)}">Back to ${escapeHtml(first)}'s profile</a>.`);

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
    return fail("The 3D model could not be loaded", `Try again shortly, or <a href="fighter.html?id=${encodeURIComponent(id)}">go back to the profile</a>.`);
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
  const clips = gltf.animations || [];
  let action = null;
  const state = {
    scene, model, unitsPerMetre, facingYaw: 0,
    hands: findHands(model, forward),
    slots: { right: { object: null, item: null, turn: 0 }, left: { object: null, item: null, turn: 0 } },
    rest: { apply: () => { mixer.stopAllAction(); for (const [b, p, q, s] of restPose) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); } model.updateMatrixWorld(true); } },
    resume: () => { if (current) play(current, false); }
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
    movesBox.innerHTML = `<button type="button" class="chip-btn" data-move="" aria-pressed="false">Stand</button>` +
      clips.map(c => `<button type="button" class="chip-btn" data-move="${escapeHtml(c.name)}" aria-pressed="false">${escapeHtml(prettyName(c.name))}</button>`).join("");
    movesBox.addEventListener("click", e => {
      const b = e.target.closest("[data-move]");
      if (!b) return;
      const clip = clips.find(c => c.name === b.dataset.move) || null;
      if (!clip) { state.rest.apply(); }
      play(clip);
    });
    const idle = clips.find(c => /idle|stand|breath/i.test(c.name)) || clips[0];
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
    const link = `${location.origin}${location.pathname}?id=${encodeURIComponent(id)}`;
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
    mixer.update(Math.min(timer.getDelta(), 0.1));
    controls.update();
    renderer.render(scene, camera);
  });
  $("[data-stage-status]").hidden = true;
  root.classList.add("is-ready");
  window.__fighter3d = { scene, model, mixer, state, camera, renderer, controls };
}

main().catch(error => { console.error(error); fail("Something went wrong", "Reload the page to try again."); });
