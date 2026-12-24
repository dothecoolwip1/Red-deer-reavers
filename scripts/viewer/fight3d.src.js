// The fight simulator page (fight3d.html). Bundled into assets/js/fight3d.js by `npm run viewer`; edit this file, not the bundle.
//
// Pick two fighters and one duel category (both always carry the same weapons), set their height and weight, and a duel
// plays out in 3D. duel.mjs rolls the duel from a seed by the real scoring and round rules, tuned to real duels
// (assets/models/fight/real-duels.json); duellist.src.js moves the two fighters; this file is the page: the choices, the
// scene, the scoreboard and the calls that say why each blow did or did not count.
import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight,
  Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Points, PointsMaterial,
  RingGeometry, Scene, ShadowMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Timer, Vector3, WebGLRenderer
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { escapeHtml, fresh, loader, setRelease, smallDevice } from "./rig.src.js";
import { CATEGORIES, FORMAT, RULES_VERSION, describe, learn, rng, simulate } from "./duel.mjs";
import { createBout, createDuellist } from "./duellist.src.js";

setRelease(import.meta.url);
const root = document.querySelector("[data-fight3d]");
const $ = sel => root.querySelector(sel);
const params = new URLSearchParams(location.search);
const STYLE = { sword_shield: "one", buckler: "one", longsword: "blade", polearm: "polearm" };
const CORNER = [0xff7b1c, 0xd6a84c];

function status(title, fraction) {
  const box = $("[data-stage-status]");
  if (!title) { box.hidden = true; return; }
  box.hidden = false; box.classList.toggle("is-error", fraction === null);
  box.innerHTML = `<strong>${escapeHtml(title)}</strong>` + (fraction === null ? "" : `<span class="bar"><i style="width:${Math.round(Math.max(0.03, fraction || 0) * 100)}%"></i></span>`);
}
const feet = cm => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′${inches % 12}″`; };
const girthOf = (cm, kg) => Math.min(1.12, Math.max(0.92, Math.sqrt(kg / (26.5 * (cm / 100) ** 2))));

async function main() {
  if (!root) return;
  const [fighters, gear, real] = await Promise.all([
    fetch(fresh("assets/models/fighters/fighters.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(fresh("assets/models/gear/gear.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(fresh("assets/models/fight/real-duels.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).catch(() => null)
  ]);
  if (!fighters.length) return status("No 3D fighters yet", null);
  const tuning = learn(real);

  // ---------- The choices (kept in the page's address, so a shared link opens the same fight) ----------
  const num = (key, lo, hi, or) => { const v = Number(params.get(key)); return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : or; };
  const pickId = (key, or) => (fighters.find(f => f.id === params.get(key)) || or).id;
  const choice = {
    category: CATEGORIES[params.get("c")] ? params.get("c") : "sword_shield",
    who: [pickId("a", fighters[0]), pickId("b", fighters[1] || fighters[0])],
    height: [num("ha", 140, 215, 0), num("hb", 140, 215, 0)],
    weight: [num("wa", 45, 160, 0), num("wb", 45, 160, 0)],
    seed: num("s", 1, 4294967295, 0)
  };
  const fighterOf = i => fighters.find(f => f.id === choice.who[i]);
  for (const i of [0, 1]) { choice.height[i] ||= fighterOf(i).height || 180; choice.weight[i] ||= fighterOf(i).weight || 86; }
  const names = () => {
    const first = [0, 1].map(i => fighterOf(i).name.split(" ")[0]);
    return first[0] === first[1] ? [`${first[0]} (left)`, `${first[1]} (right)`] : first;
  };
  const link = withSeed => {
    const q = new URLSearchParams({ c: choice.category, a: choice.who[0], b: choice.who[1], ha: choice.height[0], wa: choice.weight[0], hb: choice.height[1], wb: choice.weight[1] });
    if (withSeed && choice.seed) q.set("s", choice.seed);
    return q;
  };
  const remember = withSeed => { const next = new URL(location.href); next.search = link(withSeed).toString(); history.replaceState(null, "", next); };

  // ---------- Scene ----------
  const canvas = $("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, smallDevice ? 1.5 : 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const camera = new PerspectiveCamera(30, 1, 0.05, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.enablePan = false;
  controls.minDistance = 2.2; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(0, 0.95, 0);
  camera.position.set(1.6, 1.55, 7.2);
  scene.add(new HemisphereLight(0xfff2e0, 0x1a0f0a, 0.55));
  const key = new DirectionalLight(0xffe8cc, 2.2);
  key.position.set(2.5, 6, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(smallDevice ? 1024 : 2048, smallDevice ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, far: 16 });
  scene.add(key);
  const rim = new DirectionalLight(0xc8402a, 1.3);
  rim.position.set(-4, 3, -4);
  scene.add(rim);
  // The list: a floor that takes the shadows, a marked square, and a low wooden barrier round it.
  const LIST = 3.4;
  const floor = new Mesh(new CircleGeometry(7, 64), new ShadowMaterial({ opacity: 0.42 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  const wood = new MeshStandardMaterial({ color: 0x3b2a1b, roughness: 0.85 });
  const rails = [];
  for (let s = 0; s < 4; s++) {
    const side = new Group();
    for (const [y, t] of [[1.02, 0.07], [0.56, 0.05]]) { const rail = new Mesh(new BoxGeometry(LIST * 2 + 0.1, t, 0.05), wood); rail.position.set(0, y, 0); side.add(rail); }
    for (let p = -3; p <= 3; p++) { const post = new Mesh(new BoxGeometry(0.08, 1.06, 0.08), wood); post.position.set((p / 3) * LIST, 0.53, 0); side.add(post); }
    side.position.set(Math.sin(s * Math.PI / 2) * LIST, 0, Math.cos(s * Math.PI / 2) * LIST);
    side.rotation.y = s * Math.PI / 2;
    side.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    side.userData.out = new Vector3(Math.sin(s * Math.PI / 2), 0, Math.cos(s * Math.PI / 2));
    scene.add(side); rails.push(side);
  }
  // A ring on the floor under each fighter, in the colour of its side of the scoreboard.
  const marks = CORNER.map(c => { const m = new Mesh(new RingGeometry(0.34, 0.4, 48), new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; scene.add(m); return m; });

  // Sparks where steel meets steel.
  const glow = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32); grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.3, "rgba(255,220,150,.7)"); grad.addColorStop(1, "rgba(255,160,60,0)"); g.fillStyle = grad; g.fillRect(0, 0, 64, 64); return new CanvasTexture(c); })();
  const flashes = [];
  const flash = (at, size) => {
    const sprite = new Sprite(new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthTest: false, transparent: true }));
    sprite.position.copy(at); scene.add(sprite);
    const n = Math.round(6 + size * 10), geo = new BufferGeometry(), pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) { pos.set([at.x, at.y, at.z], i * 3); vel.push(new Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(1 + Math.random() * 2.2)); }
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    const dots = new Points(geo, new PointsMaterial({ color: 0xffd9a0, size: 0.022, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    scene.add(dots);
    flashes.push({ sprite, dots, vel, t: 0, size });
  };
  const stepFlashes = dt => {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.t += dt;
      const u = f.t / 0.32;
      if (u >= 1) { scene.remove(f.sprite, f.dots); f.sprite.material.dispose(); f.dots.geometry.dispose(); f.dots.material.dispose(); flashes.splice(i, 1); continue; }
      f.sprite.scale.setScalar((0.1 + 0.5 * f.size) * (0.5 + u)); f.sprite.material.opacity = (1 - u) ** 2;
      const pos = f.dots.geometry.attributes.position;
      f.vel.forEach((v, j) => { v.y -= 9 * dt; pos.setXYZ(j, pos.getX(j) + v.x * dt, pos.getY(j) + v.y * dt, pos.getZ(j) + v.z * dt); });
      pos.needsUpdate = true; f.dots.material.opacity = 1 - u;
    }
  };

  // ---------- The two fighters ----------
  const models = new Map();
  const loadModel = (x, onProgress) => {
    const url = params.get("q") === "full" ? x.model : x.modelLite || x.model;
    if (!models.has(url)) models.set(url, loader.loadAsync(url, onProgress));
    return models.get(url);
  };
  let bout = null, pair = [], building = 0;
  const kitOf = () => { const kit = CATEGORIES[choice.category].kit; return { right: gear.find(g => g.id === kit.right) || null, left: gear.find(g => g.id === kit.left) || null }; };
  async function build() {
    const token = ++building;
    $("[data-fight]").disabled = true;
    status("Loading the fighters…", 0.05);
    const got = [0, 0];
    const base = await Promise.all([0, 1].map(i => loadModel(fighterOf(i), e => { got[i] = e.total ? e.loaded / e.total : 0.5; status("Loading the fighters…", (got[0] + got[1]) / 2); })));
    if (token !== building) return;
    status("Arming the fighters…", 1);
    for (const f of pair) scene.remove(f.pawn);
    pair = []; bout = null;
    const made = [];
    for (const i of [0, 1]) {
      const x = fighterOf(i);
      made.push(await createDuellist({ scene: cloneSkinned(base[i].scene), animations: base[i].animations.map(c => c.clone()) }, {
        scene, metres: choice.height[i] / 100, girth: girthOf(choice.height[i], choice.weight[i]), kit: kitOf(), style: STYLE[choice.category], idle: x.idle, name: x.name, phase: i * 2.1
      }));
      if (token !== building) { for (const f of made) scene.remove(f.pawn); return; }
    }
    pair = made;
    bout = createBout(pair[0], pair[1], { random: rng((choice.seed || 1) ^ 0x9e3779b9), onLand });
    status("");
    $("[data-fight]").disabled = false;
    root.classList.add("is-ready");
  }
  function onLand(e, at, by, c) {
    if (e.outcome === "missed") return;
    flash(at, e.outcome === "clean" ? 0.5 + 0.25 * (e.points || 1) : e.outcome === "glanced" ? 0.15 : 0.4);
    if (fx.onLand) fx.onLand(e, at, by, c);
  }
  const fx = {};

  // For the tests that step the page frame by frame.
  const hooks = (window.__fight3d = { get bout() { return bout; }, get pair() { return pair; }, get clock() { return clock; } });
  // ---------- Render loop ----------
  let clock = 0;
  const timer = new Timer();
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  const view = { wide: 0 };
  const frame = (dt, draw = true) => {
    clock += dt;
    if (bout) {
      bout.update(dt, clock);
      // The camera looks at the middle of the two and stands far enough back to see both, weapons and all.
      const a = pair[0].pawn.position, b = pair[1].pawn.position, mid = a.clone().add(b).multiplyScalar(0.5);
      marks.forEach((m, i) => m.position.set(pair[i].pawn.position.x, 0.006, pair[i].pawn.position.z));
      const half = a.distanceTo(b) / 2 + (STYLE[choice.category] === "polearm" ? 1.7 : 1.25), tall = (Math.max(choice.height[0], choice.height[1]) / 100) * 0.62 + 0.25;
      const fov = camera.fov * Math.PI / 360, need = Math.max(half / (Math.tan(fov) * Math.max(camera.aspect, 0.4)), tall / Math.tan(fov));
      const kk = dt > 0 ? 1 - Math.exp(-dt / 0.6) : 1;
      if (!view.wide) view.wide = need;
      const next = view.wide + (need - view.wide) * kk;
      const off = camera.position.clone().sub(controls.target).multiplyScalar(next / view.wide);
      view.wide = next;
      controls.target.lerp(new Vector3(mid.x, tall * 0.78, mid.z), kk);
      camera.position.copy(controls.target).add(off);
    }
    stepFlashes(dt);
    if (!draw) return;
    if (hooks.fixedCam) { camera.position.set(...hooks.fixedCam); controls.target.set(0, 1.0, 0); }
    controls.update();
    for (const side of rails) side.visible = side.userData.out.dot(camera.position) < LIST + 0.4;
    for (const f of pair) f.wide(true);
    renderer.render(scene, camera);
    for (const f of pair) f.wide(false);
  };
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    resize(); timer.update();
    frame(Math.min(timer.getDelta(), 0.1));
  });

  await build();
  Object.assign(hooks, { scene, camera, renderer, controls, frame, choice, build, simulate, tuning, describe, names });
}

main().catch(error => { console.error(error); status("The fight simulator could not start", null); });
