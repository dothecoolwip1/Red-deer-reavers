// The 3D fighter page with the picture drawn by Unity (fighter3d.html). Bundled into assets/js/yard.js by `npm run viewer`;
// edit this file, not the bundle.
//
// The page keeps its own buttons. Unity (the project in unity/yard, built into assets/unity/yard) only draws the picture:
// the page tells it what to show with SendMessage("Yard", …) and Unity answers through window.reaversYard.emit(type, json).
// What each message means is listed in unity/README.md, "What the page and Unity say to each other".
//
// Where Unity cannot start (an old phone, no WebGL 2, a blocked download), the page falls back to the picture it had before
// (assets/js/fighter3d.js), so nobody is left looking at an error.

// The page asks for its script as yard.js?v=<release>; the lists, the models and the Unity build are asked for the same way.
let release = "";
try { release = new URL(import.meta.url).searchParams.get("v") || ""; } catch { release = ""; }
const fresh = url => (release ? `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(release)}` : url);
const escapeHtml = v => String(v ?? "").replace(/[&<>'"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
const smallDevice = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
const FIGHTER_METRES = 1.8;
const YARD = "assets/unity/yard";

const root = document.querySelector("[data-fighter3d]");
const params = new URLSearchParams(location.search);
const wanted = String(params.get("f") || "").toLowerCase();
const $ = sel => root.querySelector(sel);
const absolute = url => new URL(fresh(url), document.baseURI).href;

function fail(title, body) {
  const status = $("[data-stage-status]");
  status.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${body}</span>`;
  status.hidden = false;
  status.classList.add("is-error");
}

function setProgress(fraction, label) {
  const status = $("[data-stage-status]");
  status.hidden = false;
  status.classList.remove("is-error");
  status.innerHTML = `<strong>${escapeHtml(label)}</strong><span class="bar"><i style="width:${Math.round(Math.min(1, Math.max(0.03, fraction)) * 100)}%"></i></span>`;
}

const script = src => new Promise((resolve, reject) => {
  const tag = document.createElement("script");
  tag.src = src;
  tag.onload = resolve;
  tag.onerror = () => reject(new Error(`Could not load ${src}`));
  document.head.appendChild(tag);
});

/** The picture the page had before Unity: a fresh canvas (Unity may have taken the old one) and the earlier script. */
async function fallBack(why) {
  console.warn("The Unity picture could not start; showing the earlier picture instead.", why);
  window.reaversYard = null;
  const old = $("canvas"), next = old.cloneNode(false);
  next.removeAttribute("id");
  next.removeAttribute("style");
  next.removeAttribute("width");
  next.removeAttribute("height");
  old.replaceWith(next);
  await import(fresh("./fighter3d.js"));
}

// ---------- Unity ----------

/**
 * Starts Unity on the canvas. Resolves with { send(method, value), on(type, handler) } once Unity's own scene says it is
 * ready; rejects if the build cannot be fetched or started.
 */
async function startYard(canvas, onProgress) {
  const handlers = new Map();
  let instance = null, sceneReady = false, settle = null;
  const ready = new Promise(resolve => { settle = resolve; });
  // Unity calls this for everything it has to say (unity/yard/Assets/Yard/Plugins/ReaversYard.jslib).
  window.reaversYard = {
    emit(type, json) {
      let detail = {};
      try { detail = json ? JSON.parse(json) : {}; } catch { detail = {}; }
      if (type === "ready") { sceneReady = true; if (instance) settle(); return; }
      for (const handler of handlers.get(type) || []) handler(detail);
    }
  };
  // The build says what its files are called (they change with how it was packed).
  const build = await fetch(fresh(`${YARD}/yard.json`), { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(`yard.json ${r.status}`); return r.json(); });
  await script(fresh(`${YARD}/Build/${build.loader}`));
  if (typeof window.createUnityInstance !== "function") throw new Error("Unity's loader did not start");
  canvas.id = "reavers-yard";
  instance = await window.createUnityInstance(canvas, {
    dataUrl: fresh(`${YARD}/Build/${build.data}`),
    frameworkUrl: fresh(`${YARD}/Build/${build.framework}`),
    codeUrl: fresh(`${YARD}/Build/${build.code}`),
    streamingAssetsUrl: `${YARD}/StreamingAssets`,
    companyName: "Red Deer Reavers",
    productName: "Reavers yard",
    productVersion: String(build.version || release || "1"),
    // A phone's screen has more dots than it can afford to draw: cap them, as the earlier picture did.
    devicePixelRatio: Math.min(devicePixelRatio || 1, smallDevice ? 1.75 : 2),
    matchWebGLToCanvasSize: true,
    // Unity's own notices go to the console, never into a pop-up over the page.
    showBanner: (message, kind) => (kind === "error" ? console.error : console.warn)("Unity:", message)
  }, onProgress);
  if (!sceneReady) {
    try {
      await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(new Error("Unity's scene did not start")), 20000))]);
    } catch (error) {
      // Running but saying nothing: shut it down before the earlier picture takes over.
      try { await instance.Quit(); } catch { /* already gone */ }
      throw error;
    }
  }
  return {
    send(method, value = "") { instance.SendMessage("Yard", method, typeof value === "string" ? value : JSON.stringify(value)); },
    on(type, handler) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(handler); },
    /** The next message of one kind, or a rejection if Unity reports an error (or says nothing) first. */
    next(type, ms = 60000) {
      return new Promise((resolve, reject) => {
        const clear = () => { clearTimeout(timer); drop(type, done); drop("error", bad); };
        const drop = (kind, handler) => { const list = handlers.get(kind) || []; const i = list.indexOf(handler); if (i >= 0) list.splice(i, 1); };
        const done = detail => { clear(); resolve(detail); };
        const bad = detail => { clear(); reject(new Error(detail.text || "Unity reported an error")); };
        const timer = setTimeout(() => { clear(); reject(new Error(`Unity did not answer (${type})`)); }, ms);
        this.on(type, done); this.on("error", bad);
      });
    },
    instance
  };
}

// ---------- Page ----------

async function main() {
  if (!root) return;

  const [fighters, gear] = await Promise.all([
    fetch(fresh("assets/models/fighters/fighters.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(fresh("assets/models/gear/gear.json"), { cache: "no-cache" }).then(r => (r.ok ? r.json() : [])).catch(() => [])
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
  // A fighter with no Unity copy of its model yet, or ?picture=classic, gets the earlier picture.
  if (!x || !x.unity || params.get("picture") === "classic") return fallBack("no Unity copy of this fighter");

  const picker = $("[data-fighters]");
  picker.innerHTML = fighters.map(f => `<a class="chip-btn" href="?f=${encodeURIComponent(f.id)}" ${f === x ? " aria-current=\"page\"" : ""}>${escapeHtml(f.name)}</a>`).join("");
  const id = x.id, name = x.name;
  document.title = `${name} in 3D | Red Deer Reavers`;
  $("[data-name]").textContent = name;
  $("[data-nickname]").textContent = x.nickname ? `“${x.nickname}”` : "";

  // ?q=full or ?q=lite overrides the automatic choice.
  const q = params.get("q");
  const full = !x.unityLite || q === "full" || (q !== "lite" && !smallDevice);
  const modelUrl = full ? x.unity : x.unityLite;

  setProgress(0, "Loading the 3D yard…");
  let yard;
  try {
    yard = await startYard($("canvas"), fraction => setProgress(fraction * 0.55, "Loading the 3D yard…"));
  } catch (error) {
    return fallBack(error);
  }

  // The fighter.
  setProgress(0.6, "Loading the 3D model…");
  yard.on("loading", ({ fraction = 0 }) => setProgress(0.6 + 0.35 * fraction, "Loading the 3D model…"));
  let fighter;
  try {
    yard.send("Load", { id, url: absolute(modelUrl), height: FIGHTER_METRES, idle: x.idle || "" });
    fighter = await yard.next("fighter");
  } catch (error) {
    console.warn("3D model failed to load.", error);
    return fail("The 3D model could not be loaded", "Try again shortly.");
  }

  const qualityButton = $("[data-quality]");
  if (x.unityLite) {
    qualityButton.hidden = false;
    qualityButton.textContent = full ? "Lighter model" : "Full 4K model";
    qualityButton.addEventListener("click", () => {
      const next = new URL(location.href);
      next.searchParams.set("q", full ? "lite" : "full");
      location.replace(next.href);
    });
  }

  // Moves: Unity says which ones the fighter has and which one is playing.
  const moves = Array.isArray(fighter.moves) ? fighter.moves : [];
  const movesBox = $("[data-moves]");
  let move = "";
  const pressed = () => root.querySelectorAll("[data-move]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.move === move)));
  yard.on("move", ({ name: playing = "" }) => { move = playing; pressed(); });
  if (moves.length) {
    movesBox.innerHTML = moves.map(m => `<button type="button" class="chip-btn" data-move="${escapeHtml(m)}" aria-pressed="false">${escapeHtml(m)}</button>`).join("");
    movesBox.addEventListener("click", e => {
      const b = e.target.closest("[data-move]");
      if (!b) return;
      move = b.dataset.move;
      pressed();
      yard.send("Play", move);
      remember();
    });
  } else {
    movesBox.innerHTML = `<p class="muted small">${escapeHtml(name.split(" ")[0])} has no moves yet.</p>`;
  }

  // The page's own address keeps what is in each hand (r=, l=) and the move playing (m=), so the 4K switch, a reload and a
  // shared link all open the same way.
  const slots = { right: { item: null, turn: 0 }, left: { item: null, turn: 0 } };
  const loadout = () => ({ r: slots.right.item ? slots.right.item.id : "", l: slots.left.item ? slots.left.item.id : "", m: move || "" });
  const remember = () => {
    const next = new URL(location.href);
    for (const [k, v] of Object.entries(loadout())) next.searchParams.set(k, v);
    history.replaceState(null, "", next);
  };

  // Weapons and shields. The page decides what goes in which hand (a two-handed weapon takes both); Unity puts it there.
  const canHold = fighter.hands !== false;
  const otherSide = side => (side === "right" ? "left" : "right");
  // Only what has a Unity copy of its model ("unity" in gear.json) can be picked.
  const byHand = side => gear.filter(g => g.unity && (g.hand === side || g.hand === "either"));
  const handBox = side => $(`[data-hand="${side}"]`);
  /** Puts an item (or nothing) in a hand and waits until Unity shows it. */
  async function hold(side, item) {
    const slot = slots[side];
    slot.item = item;
    yard.send("Hold", { side, turn: slot.turn, item: item ? { ...item, url: absolute(item.unity) } : null });
    try { await yard.next("held", 30000); } catch (error) { console.warn("Weapon failed to load.", error); slot.item = null; }
  }
  function renderHand(side) {
    const box = handBox(side);
    if (!canHold) { box.innerHTML = `<p class="muted small">Weapons come once the model has a skeleton.</p>`; return; }
    const chosen = slots[side].item, other = slots[otherSide(side)].item;
    // A two-handed weapon in the other hand has this hand on it too.
    const empty = !chosen && other && other.twoHanded ? `On the ${escapeHtml(other.name.toLowerCase())}` : "Empty";
    const turns = chosen && chosen.kind !== "shield" && chosen.kind !== "buckler";
    box.innerHTML = `<button type="button" class="chip-btn" data-gear="" aria-pressed="${!chosen}">${empty}</button>` +
      byHand(side).map(g => `<button type="button" class="chip-btn" data-gear="${escapeHtml(g.id)}" aria-pressed="${!!chosen && chosen.id === g.id}">${escapeHtml(g.name)}</button>`).join("") +
      (turns ? `<button type="button" class="chip-btn ghost" data-turn title="Turn the grip a quarter turn">Turn grip</button>` : "");
  }
  let busy = false;
  for (const side of ["right", "left"]) {
    renderHand(side);
    handBox(side).addEventListener("click", async e => {
      if (busy) return;
      const slot = slots[side];
      const turn = e.target.closest("[data-turn]");
      const b = turn ? null : e.target.closest("[data-gear]");
      if (!turn && !b) return;
      busy = true;
      try {
        if (turn) {
          if (slot.item) { slot.turn = (slot.turn + 1) % 4; await hold(side, slot.item); }
        } else {
          const item = gear.find(g => g.id === b.dataset.gear) || null;
          const other = slots[otherSide(side)];
          // A two-handed weapon takes both hands, and gives the other one up when something else is picked.
          if (other.item && ((item && item.twoHanded) || other.item.twoHanded)) { other.turn = 0; await hold(otherSide(side), null); }
          slot.turn = 0;
          b.setAttribute("aria-busy", "true");
          await hold(side, item);
        }
      } finally {
        busy = false;
        renderHand("right"); renderHand("left");
        remember();
      }
    });
  }
  // What the fighter starts with: the link's own r= and l=, or else the fighter's kit in fighters.json ("right", "left").
  if (canHold) {
    const asked = params.has("r") || params.has("l");
    const first = side => byHand(side).find(g => g.id === (asked ? params.get(side[0]) : x[side])) || null;
    const start = { right: first("right"), left: first("left") };
    if (start.right && start.right.twoHanded) start.left = null;
    else if (start.left && start.left.twoHanded) start.right = null;
    for (const side of ["right", "left"]) if (start[side]) await hold(side, start[side]);
    renderHand("right"); renderHand("left");
  }
  // A shared link can name the move to open on (m=).
  const opening = moves.find(m => m === params.get("m"));
  if (opening) { move = opening; yard.send("Play", opening); } else move = fighter.move || x.idle || "";
  pressed();

  // Turn the fighter around.
  $("[data-flip]").addEventListener("click", () => yard.send("Spin"));

  // Share
  $("[data-share]").addEventListener("click", async () => {
    const link = `${location.origin}/3d?${new URLSearchParams({ f: id, ...loadout() })}`;
    try {
      if (navigator.share) await navigator.share({ title: `${name} in 3D`, text: `${name} of the Red Deer Reavers, in 3D`, url: link });
      else { await navigator.clipboard.writeText(link); $("[data-share]").textContent = "Link copied"; setTimeout(() => { $("[data-share]").textContent = "Share"; }, 2000); }
    } catch { /* cancelled */ }
  });

  yard.on("error", ({ text }) => console.warn("Unity:", text));
  $("[data-stage-status]").hidden = true;
  root.classList.add("is-ready");
  window.__yard = { yard, slots, fighter, get move() { return move; } };
}

main().catch(error => { console.error(error); fail("Something went wrong", "Reload the page to try again."); });
