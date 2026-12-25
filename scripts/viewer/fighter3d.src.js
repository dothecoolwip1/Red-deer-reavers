// The 3D fighter page (fighter3d.html). Bundled into assets/js/fighter3d.js by `npm run viewer`; edit this file, not the bundle.
//
// A page of its own (not linked from fighter profiles): pick a fighter from assets/models/fighters/fighters.json, spin them,
// play the moves baked into their model and put the club's buhurt weapons and shields (assets/models/gear/gear.json) in their
// hands. Phones get each fighter's lighter copy. A model without a skeleton still spins and zooms. The fighter itself (model,
// skeleton, hands, weapons, held arms) is built by rig.src.js.
import {
  ACESFilmicToneMapping, CircleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera,
  PMREMGenerator, Scene, ShadowMaterial, SRGBColorSpace, Timer, Vector3, WebGLRenderer
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { attach, createFighter, escapeHtml, FIGHTER_METRES, fresh, loader, mb, setRelease, smallDevice } from "./rig.src.js";
import { createDrill, DRILLS } from "./drill.src.js";
import { dress, lookById, lookFor, weather } from "./festive.src.js";

setRelease(import.meta.url);
const root = document.querySelector("[data-fighter3d]");
const params = new URLSearchParams(location.search);
const wanted = String(params.get("f") || "").toLowerCase();
const $ = sel => root.querySelector(sel);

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
  // The fighter: on the floor, centred, with its skeleton, moves, hands and held arms. It stands 1.8 m tall in a scene
  // measured in metres, inside two holders: `pawn` is where it stands and which way it faces, `core` the lean and the
  // crouch of its body (both are left alone by the recorded moves and worked by the pell drills, drill.src.js).
  const pawn = new Group(), core = new Group();
  scene.add(pawn); pawn.add(core);
  const fighter = createFighter(gltf, { scene, parent: core, metres: FIGHTER_METRES });
  const { model, mixer, clips, bones, state, arms, size, height, play } = fighter;
  floor.scale.setScalar(Math.max(size.x, size.z, height * 0.9));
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

  // The skeleton as it stands now, at rest: a holiday look is fitted to the helmet in this pose.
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
      festive.outfit = dress(model, festive.look, { unit: fighter.unitsPerMetre, forward });
      festive.sky = weather(scene, festive.look, { unit: fighter.unitsPerMetre, lite: smallDevice, still: matchMedia("(prefers-reduced-motion: reduce)").matches, camera });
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

  // Moves. Slash and Chop are pell work (drill.src.js): the fighter turns to a post and strikes it with whatever is in
  // its hands. Every other move is a recorded one. Where a fighter cannot do the pell work as it stands (no weapon in
  // either hand, or a skeleton the drill does not know), the recorded Slash and Chop play instead.
  const prettyName = n => String(n || "Move").replace(/^.*[|:]/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\w/, c => c.toUpperCase());
  const movesBox = $("[data-moves]");
  let move = null, drill = null, facing = 0, ease = null;
  const idleClip = (x.idle && clips.find(c => c.name === x.idle)) || clips.find(c => /idle|stand|breath/i.test(c.name)) || clips[0] || null;
  // The body changes hands between a recorded move and pell work: the pose as it stands is kept, and the next third of a
  // second is eased from it into whatever the new move does.
  const keep = () => { ease = { t: 0, bones: bones.map(b => [b, b.position.clone(), b.quaternion.clone()]), core: [core.position.clone(), core.quaternion.clone()], pawn: [pawn.position.clone(), pawn.quaternion.clone()] }; };
  const easeIn = dt => {
    if (!ease) return;
    ease.t += dt;
    const u = Math.min(1, ease.t / 0.35), w = u * u * (3 - 2 * u);
    for (const [bone, position, turn] of ease.bones) { bone.position.lerpVectors(position, bone.position, w); bone.quaternion.copy(turn.clone().slerp(bone.quaternion, w)); }
    for (const [holder, [position, turn]] of [[core, ease.core], [pawn, ease.pawn]]) { holder.position.lerpVectors(position, holder.position, w); holder.quaternion.copy(turn.clone().slerp(holder.quaternion, w)); }
    if (u >= 1) ease = null;
  };
  /** Show a move by its name: a pell drill where the fighter can do it, else the recorded move. */
  function show(name, fade = true) {
    const clip = clips.find(c => c.name === name) || null;
    move = clip ? clip.name : null;
    const strikes = !!(move && DRILLS[move]);
    if (fade && (strikes || (drill && drill.on))) keep();
    if (strikes && !drill) drill = createDrill(fighter, { scene, pawn, core, idle: idleClip ? idleClip.name : "" });
    if (strikes && drill) drill.start(move, facing);
    else {
      if (drill) drill.stop();
      pawn.rotation.y = facing;
      play(clip, fade && !ease);
    }
    root.querySelectorAll("[data-move]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.move === (move || ""))));
  }
  /** What is in the hands has changed: the pell work is measured again for it. */
  const regear = () => {
    const was = drill && drill.on;
    if (was) keep();
    if (drill) { drill.dispose(); drill = null; }
    if (move && DRILLS[move]) show(move, false); else if (was) show(move, false);
  };
  if (clips.length) {
    movesBox.innerHTML = clips.map(c => `<button type="button" class="chip-btn" data-move="${escapeHtml(c.name)}" aria-pressed="false">${escapeHtml(prettyName(c.name))}</button>`).join("");
    movesBox.addEventListener("click", e => {
      const b = e.target.closest("[data-move]");
      if (!b) return;
      show(b.dataset.move);
      remember();
    });
    // fighters.json can name the idle a fighter starts in ("idle": "Feminine idle"); a shared link can name any move (m=).
    show((clips.find(c => c.name === params.get("m")) || idleClip).name, false);
  } else {
    movesBox.innerHTML = `<p class="muted small">${bones.length ? `${escapeHtml(first)} has a skeleton but no moves yet.` : `Moves come once ${escapeHtml(first)}'s model is rigged.`}</p>`;
  }

  // The page's own address keeps what is in each hand (r=, l=) and the move playing (m=), so the 4K switch, a reload and a
  // shared link all open the same way.
  const loadout = () => ({ r: state.slots.right.item ? state.slots.right.item.id : "", l: state.slots.left.item ? state.slots.left.item.id : "", m: move || "" });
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
      if (turn && slot.item) { slot.turn = ((slot.turn || 0) + 1) % 4; await attach(state, side, slot.item); renderHand(side); regear(); return; }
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
      regear();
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
    regear();
  }

  // Turn the fighter around (for models made facing away).
  $("[data-flip]").addEventListener("click", () => {
    facing += Math.PI;
    state.facingYaw = facing;
    if (drill && drill.on) { drill.stop(); drill.start(move, facing); } else pawn.rotation.y = facing;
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
    // Pell work: the fighter stands off to one side of the middle and the post to the other.
    let near = 0;
    if (drill && drill.on) {
      const at = drill.pell.group.position;
      wide = Math.max(wide, (Math.hypot(pawn.position.x, pawn.position.z) + 0.45) / height, Math.hypot(at.x, at.z) / height + 0.14);
      // The post's foot can stand well on the camera's side of the middle, where the floor shows lower in the picture:
      // how far (in fighter heights) it comes toward the camera, whichever way the visitor has turned the view.
      p.copy(camera.position).sub(controls.target).setY(0).normalize();
      near = (Math.max(0, at.x * p.x + at.z * p.z) + drill.pell.foot) / height;
    }
    let tall = Math.max(1.32, top + 0.12, (2 * wide) / Math.max(camera.aspect, 0.6));
    // The camera stands 2.37 heights off at the usual zoom and sees 0.26 of its distance below the middle of the picture
    // (a little kept for the hint along the bottom); the middle is raised with the top of the weapon.
    if (near) tall = Math.max(tall, (1.32 * (near + (0.52 + (top - 1.2) / 2) / 0.26)) / (2.37 * Math.max(1, 0.95 / camera.aspect)));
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
  // One frame: the fighter (the move, the arms that hold something, the fingers), then the camera.
  const frame = dt => {
    if (drill && drill.on) drill.update(dt); else { fighter.update(dt); if (drill) drill.fade(dt); }
    easeIn(dt);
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
  window.__fighter3d = { scene, model, mixer, state, camera, renderer, controls, frame, clips, play, show, arms, festive, pawn, DRILLS, get drill() { return drill; } };
}

main().catch(error => { console.error(error); fail("Something went wrong", "Reload the page to try again."); });