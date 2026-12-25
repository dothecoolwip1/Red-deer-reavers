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
import { dress, lookById, lookFor, weather } from "./festive.src.js";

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
    if (askedLook) q.set("look", askedLook);
    return q;
  };
  // The holiday look, if one is on today (festive.src.js), unless the visitor chose plain armour on a fighter's own page.
  const askedLook = params.get("look");
  let look = askedLook ? lookById(askedLook) : lookFor();
  try { if (look && !askedLook && localStorage.getItem("reavers-plain-armour") === look.id) look = null; } catch { /* private browsing */ }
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
  // A tall, narrow picture looks along the pair at more of an angle, so both fit and neither is tiny.
  if (canvas.clientWidth < canvas.clientHeight * 1.1) camera.position.set(4.3, 1.9, 6.1); else camera.position.set(1.6, 1.55, 7.2);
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

  const sky = look ? weather(scene, look, { unit: 1, radius: 5, height: 3.6, ring: [2.3, 3], lite: smallDevice, still: matchMedia("(prefers-reduced-motion: reduce)").matches, camera }) : null;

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
        scene, metres: choice.height[i] / 100, girth: girthOf(choice.height[i], choice.weight[i]), kit: kitOf(), style: STYLE[choice.category], idle: x.idle, name: x.name, phase: i * 2.1,
        dress: look ? model => dress(model, look, { unit: 1, forward: new Vector3(0, 0, 1) }) : null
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

  // ---------- The fight on the screen ----------
  // duel.mjs has already rolled the whole duel. Here it is laid out on a clock: each blow is handed to the two fighters a
  // moment before it lands, and the score, the call and the log change in the instant it does. Rests are cut short.
  const LEAD = 0.85, APART = 0.9, CLOSE = 0.25;
  const stage = $(".fight-stage"), board = $("[data-board]"), callLine = $("[data-call]"), logBox = $("[data-log]"), aloud = $("[data-aloud]");
  const scoreEl = [0, 1].map(i => $(`[data-score="${i}"]`)), winsEl = [0, 1].map(i => $(`[data-wins="${i}"]`)), sideEl = [0, 1].map(i => scoreEl[i].closest(".fight-side"));
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const SPEEDS = [1, 2, 4, 0.5], speedName = v => (v === 0.5 ? "½×" : `${v}×`);
  const play = { sim: null, cues: [], next: 0, t: 0, t0: 0, speed: 1, paused: false, on: false, round: null, call: { rank: 0, until: 0 } };
  let clock = 0;

  const RANK = { big: 3, foul: 2, score: 2 };
  /** The line under the fight. A call that scored stays up long enough to read; a blow that came to nothing does not wipe it. */
  const say = (text, kind = "", quiet = false) => {
    const rank = RANK[kind] || 1;
    if (!quiet && rank < play.call.rank && play.t < play.call.until) return;
    play.call = { rank, until: play.t + (rank === 3 ? 2 : rank === 2 ? 1.3 : 0) };
    callLine.hidden = false; callLine.textContent = text; callLine.className = `fight-call${kind ? ` is-${kind}` : ""}`;
    if (rank > 1 && !quiet) aloud.textContent = text;
  };
  const log = (text, kind, when) => {
    const li = document.createElement("li");
    if (kind === "head") { li.className = "is-head"; li.textContent = text; }
    else { li.className = kind ? `is-${kind}` : ""; li.innerHTML = `<time>${when === undefined ? "" : mmss(when)}</time><span>${escapeHtml(text)}</span>`; }
    logBox.append(li);
    logBox.scrollTop = logBox.scrollHeight;
  };
  const showScore = (score, quiet) => score.forEach((v, i) => {
    if (scoreEl[i].textContent === String(v)) return;
    scoreEl[i].textContent = v;
    scoreEl[i].classList.remove("is-up");
    if (!quiet) { void scoreEl[i].offsetWidth; scoreEl[i].classList.add("is-up"); }
  });
  const showWins = wins => winsEl.forEach((el, i) => { el.innerHTML = Array.from({ length: FORMAT.rounds.wins }, (_, n) => `<i${n < wins[i] ? ' class="is-won"' : ""}></i>`).join(""); });

  /** Lay the duel out in time. `show` cues only move the fighters; the rest change the score, the call and the log. */
  function cuesOf(sim) {
    const cat = CATEGORIES[sim.category], byRounds = cat.format === "rounds", who = names();
    const cues = [], put = (at, run, show = false) => cues.push({ at, run, show, n: cues.length });
    let T = 0, start = 0, base = [0, 0];
    put(0, quiet => {
      logBox.innerHTML = ""; showScore([0, 0], true); sideEl.forEach(el => el.classList.remove("is-winner"));
      winsEl.forEach(el => { el.hidden = !byRounds; }); if (byRounds) showWins([0, 0]);
      $("[data-round]").textContent = "Ready"; $("[data-clock]").textContent = mmss(FORMAT[cat.format].round);
      say(`${who[0]} v ${who[1]}`, "big", quiet);
    });
    put(0, () => bout.stand(APART), true);
    T = 2;
    for (const e of sim.events) {
      const text = describe(e, who, sim.category);
      if (e.type === "round") {
        const at = T, from = T + 1, held = [...base];
        start = from;
        put(at, quiet => {
          play.round = { no: e.round, seconds: e.seconds, start: from, end: null };
          $("[data-round]").textContent = e.extra ? "Extra round" : `Round ${e.round}`;
          $("[data-clock]").textContent = mmss(e.seconds);
          showScore(byRounds ? [0, 0] : held, true);
          log(e.extra ? "Extra round" : `Round ${e.round}`, "head");
          say(text, "big", quiet);
        });
        put(at, () => bout.stand(CLOSE), true);
        T = from;
      } else if (e.type === "strike") {
        const land = start + e.t, held = [...base];
        put(land - LEAD, () => bout.blow(e, play.t0 + land), true);
        put(land, quiet => {
          const kind = e.outcome === "foul" ? "foul" : e.points ? "score" : "";
          showScore(byRounds ? e.score : [held[0] + e.score[0], held[1] + e.score[1]], quiet);
          log(text, kind, e.t); say(text, kind, quiet);
        });
      } else if (e.type === "reprimand") {
        const at = start + e.t, held = [...base];
        if (e.why === "dropped") put(at, () => pair[e.who].drop(play.t0 + at, play.t0 + at + 2), true);
        put(at, quiet => { showScore(byRounds ? e.score : [held[0] + e.score[0], held[1] + e.score[1]], quiet); log(text, "foul", e.t); say(text, "foul", quiet); });
      } else if (e.type === "end") {
        const at = start + e.t;
        if (!byRounds) base = [...e.total];
        put(at, quiet => {
          if (play.round) play.round.end = e.t;
          $("[data-clock]").textContent = mmss(Math.max(0, Math.ceil(play.round ? play.round.seconds - e.t : 0)));
          if (byRounds && e.wins) showWins(e.wins);
          log(text, "score", e.t); say(text, "big", quiet);
        });
        put(at + 0.5, () => bout.stand(APART), true);
        T = at + 2.6;
      } else if (e.type === "rest") {
        put(T, quiet => { $("[data-round]").textContent = "Rest"; log(text, ""); say(text, "big", quiet); });
        T += 3;
      } else if (e.type === "result") {
        put(T, quiet => {
          $("[data-round]").textContent = "Final";
          if (byRounds) showWins(e.score); else showScore(e.score, quiet);
          sideEl[e.winner].classList.add("is-winner");
          log("Result", "head"); log(text, "score"); say(text, "big", true);
          aloud.textContent = text;
          finish();
        });
      }
    }
    return cues.sort((a, b) => a.at - b.at || a.n - b.n);
  }

  const runCues = () => { while (play.on && play.next < play.cues.length && play.cues[play.next].at <= play.t + 1e-9) play.cues[play.next++].run(false); };
  function start(seed) {
    choice.seed = seed || 1 + Math.floor(Math.random() * 4294967294);
    remember(true);
    const sim = simulate({ category: choice.category, fighters: [0, 1].map(i => ({ height: choice.height[i], weight: choice.weight[i] })), seed: choice.seed, tuning });
    Object.assign(play, { sim, cues: cuesOf(sim), next: 0, t: 0, t0: clock, paused: false, on: true, round: null, call: { rank: 0, until: 0 } });
    names().forEach((n, i) => { $(`[data-name="${i}"]`).textContent = n; });
    root.classList.add("is-live");
    $("[data-setup]").hidden = true; $("[data-live]").hidden = false; board.hidden = false;
    $("[data-during]").hidden = false; $("[data-after]").hidden = true;
    $("[data-pause]").textContent = "Pause";
    // Beside the fight on a wide screen there is room for every call as it is made.
    if (matchMedia("(min-width: 1000px)").matches) $(".fight-log").open = true;
    // The fight starts where it can be seen.
    const seen = stage.getBoundingClientRect();
    if (seen.top < 0 || seen.bottom > innerHeight) stage.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const learned = tuning[choice.category].duels;
    $("[data-note]").textContent = `Scored by the Buhurt International duel rules (${RULES_VERSION}).` + (learned ? ` Pace and scores learned from ${learned} real duels.` : "");
    runCues();
  }
  function finish() {
    play.on = false;
    $("[data-during]").hidden = true; $("[data-after]").hidden = false;
  }
  /** Skip to the end: every call still goes in the log, nothing more is fought. */
  function skip() {
    if (!play.on) return;
    bout.stand(APART);
    while (play.on && play.next < play.cues.length) { const cue = play.cues[play.next++]; if (!cue.show) cue.run(true); }
  }
  function leave() {
    play.on = false;
    root.classList.remove("is-live");
    $("[data-setup]").hidden = false; $("[data-live]").hidden = true; board.hidden = true; callLine.hidden = true;
    if (bout) bout.stand(CLOSE);
  }

  // A number that floats up from where a clean strike landed, in the colour of the fighter who scored.
  fx.onLand = (e, at, by) => {
    if (!play.on || e.outcome !== "clean" || !e.points) return;
    camera.updateMatrixWorld();
    const p = at.clone().project(camera), pop = document.createElement("span");
    pop.className = `fight-pop ${by ? "is-b" : "is-a"}`; pop.textContent = `+${e.points}`;
    pop.style.left = `${(p.x * 0.5 + 0.5) * 100}%`; pop.style.top = `${(-p.y * 0.5 + 0.5) * 100}%`;
    pop.addEventListener("animationend", () => pop.remove());
    stage.append(pop);
  };

  // ---------- The choices on the page ----------
  // Categories whose fighting is finished. A link can still open any category (c=).
  const READY = ["sword_shield", "buckler", "longsword", "polearm"];
  const fightBtn = $("[data-fight]");
  const paint = () => {
    $("[data-categories]").innerHTML = [...new Set([...READY, choice.category])].map(c => `<button type="button" class="chip-btn" data-category="${c}" aria-pressed="${c === choice.category}">${escapeHtml(CATEGORIES[c].name)}</button>`).join("");
    $("[data-rule]").textContent = CATEGORIES[choice.category].scoring;
    for (const i of [0, 1]) {
      const box = $(`[data-corner="${i}"]`);
      box.querySelector("[data-pick]").innerHTML = fighters.map(f => `<button type="button" class="chip-btn" data-who="${escapeHtml(f.id)}" aria-pressed="${f.id === choice.who[i]}">${escapeHtml(f.name.split(" ")[0])}</button>`).join("");
      box.querySelector("[data-height]").value = choice.height[i]; box.querySelector("[data-weight]").value = choice.weight[i];
      box.querySelector("[data-height-out]").textContent = `${feet(choice.height[i])} · ${choice.height[i]} cm`;
      box.querySelector("[data-weight-out]").textContent = `${Math.round(choice.weight[i] * 2.2046)} lb · ${choice.weight[i]} kg`;
    }
    fightBtn.textContent = choice.seed ? "Watch this fight" : "Fight!";
  };
  // Any change makes it a new fight, not the shared one.
  const changed = rebuild => { choice.seed = 0; paint(); remember(false); if (rebuild) build(); };
  $("[data-categories]").addEventListener("click", e => {
    const b = e.target.closest("[data-category]");
    if (b && b.dataset.category !== choice.category) { choice.category = b.dataset.category; changed(true); }
  });
  for (const i of [0, 1]) {
    const box = $(`[data-corner="${i}"]`);
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-who]");
      if (b && b.dataset.who !== choice.who[i]) { choice.who[i] = b.dataset.who; changed(true); }
    });
    for (const [key, sel] of [["height", "[data-height]"], ["weight", "[data-weight]"]]) {
      const input = box.querySelector(sel);
      input.addEventListener("input", () => { choice[key][i] = Number(input.value); choice.seed = 0; paint(); });
      input.addEventListener("change", () => changed(true));
    }
  }
  paint();
  fightBtn.addEventListener("click", () => { if (bout) start(choice.seed); });
  $("[data-pause]").addEventListener("click", e => { play.paused = !play.paused; e.currentTarget.textContent = play.paused ? "Resume" : "Pause"; });
  $("[data-speed]").addEventListener("click", e => { play.speed = SPEEDS[(SPEEDS.indexOf(play.speed) + 1) % SPEEDS.length]; e.currentTarget.textContent = `Speed ${speedName(play.speed)}`; });
  $("[data-skip]").addEventListener("click", skip);
  $("[data-again]").addEventListener("click", () => start(0));
  $("[data-replay]").addEventListener("click", () => start(choice.seed));
  $("[data-change]").addEventListener("click", () => { leave(); choice.seed = 0; paint(); remember(false); });
  $("[data-share]").addEventListener("click", async e => {
    const btn = e.currentTarget, who = names(), url = new URL(location.href);
    url.search = link(true).toString();
    try {
      if (navigator.share) await navigator.share({ title: "Red Deer Reavers fight simulator", text: `${who[0]} v ${who[1]}: ${CATEGORIES[choice.category].name.toLowerCase()}`, url: url.href });
      else { await navigator.clipboard.writeText(url.href); btn.textContent = "Link copied"; setTimeout(() => { btn.textContent = "Share"; }, 2000); }
    } catch { /* closed the share sheet */ }
  });

  // For the tests that step the page frame by frame.
  const hooks = (window.__fight3d = { get bout() { return bout; }, get pair() { return pair; }, get clock() { return clock; }, play });
  // ---------- Render loop ----------
  const timer = new Timer();
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  const view = { wide: 0 };
  /** Move everything on by `dt` seconds of the fight's own time. */
  const step = dt => {
    clock += dt;
    if (!bout) return;
    if (play.on) {
      play.t = clock - play.t0;
      runCues();
      const r = play.round;
      if (play.on && r && r.end === null && play.t >= r.start) $("[data-clock]").textContent = mmss(Math.max(0, Math.ceil(r.seconds - (play.t - r.start))));
    }
    bout.update(dt, clock);
    // The camera looks at the middle of the two and stands far enough back to see both, weapons and all.
    const a = pair[0].pawn.position, b = pair[1].pawn.position, mid = a.clone().add(b).multiplyScalar(0.5);
    marks.forEach((m, i) => m.position.set(pair[i].pawn.position.x, 0.006, pair[i].pawn.position.z));
    // How much room the pair needs depends on where they are seen from: side on they are at their widest, and from one
    // end the nearer fighter must not fill the picture.
    const look = controls.target.clone().sub(camera.position).setY(0).normalize(), across = new Vector3(-look.z, 0, look.x), ab = b.clone().sub(a);
    const half = Math.abs(ab.dot(across)) / 2 + (STYLE[choice.category] === "polearm" ? 1.6 : 0.9), tall = (Math.max(choice.height[0], choice.height[1]) / 100) * 0.62 + 0.25;
    const fov = camera.fov * Math.PI / 360, need = Math.max(half / (Math.tan(fov) * Math.max(camera.aspect, 0.4)), tall / Math.tan(fov), Math.abs(ab.dot(look)) / 2 + 2.6);
    const kk = 1 - Math.exp(-dt / 0.6);
    // The camera keeps whatever zoom the visitor has pinched or scrolled to, on top of the room the pair needs.
    const off = camera.position.clone().sub(controls.target);
    if (!view.wide) { view.wide = need; off.setLength(need); }
    const next = view.wide + (need - view.wide) * kk;
    off.multiplyScalar(next / view.wide);
    view.wide = next;
    controls.target.lerp(new Vector3(mid.x, tall * 0.78, mid.z), kk);
    camera.position.copy(controls.target).add(off);
  };
  const frame = (dt, draw = true) => {
    // Faster speeds take several short steps, so the fighters move the same way at any speed.
    const whole = play.paused ? 0 : dt * (play.on ? play.speed : 1), n = Math.max(1, Math.ceil(whole / 0.034));
    if (whole > 0) for (let i = 0; i < n; i++) step(whole / n);
    stepFlashes(play.paused ? 0 : dt);
    if (sky) sky.update(dt);
    if (!draw) return;
    resize();
    if (hooks.fixedCam) { camera.position.set(...hooks.fixedCam); controls.target.set(0, 1.0, 0); }
    controls.update();
    for (const side of rails) side.visible = side.userData.out.dot(camera.position) < LIST + 0.4;
    for (const f of pair) f.wide(true);
    renderer.render(scene, camera);
    for (const f of pair) f.wide(false);
  };
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    timer.update();
    frame(Math.min(timer.getDelta(), 0.1));
  });

  await build();
  Object.assign(hooks, { scene, camera, renderer, controls, frame, choice, build, simulate, tuning, describe, names, start, skip, leave });
}

main().catch(error => { console.error(error); status("The fight simulator could not start", null); });
