import { head, header, footer, dock, scripts, V } from "./partials.mjs";

// The fight simulator: pick two fighters and a duel category, set their height and weight, and watch a duel scored by the
// real rules, with every call explained. A page of its own at /3d/fight (see scripts/viewer/fight3d.src.js).
export const file = "fight3d.html";
const corner = (i, label) => `<fieldset class="fight-corner ${i ? "is-b" : "is-a"}" data-corner="${i}">
          <legend>${label}</legend>
          <div class="chip-row" data-pick></div>
          <label><span>Height <output data-height-out></output></span><input type="range" data-height min="140" max="215" step="1" value="180"></label>
          <label><span>Weight <output data-weight-out></output></span><input type="range" data-weight min="45" max="160" step="1" value="86"></label>
        </fieldset>`;
export default () => `${head({
  title: "Fight simulator | Red Deer Reavers",
  description: "Pick two Red Deer Reavers fighters, set their height and weight, and watch a 3D duel scored by the real rules, with every call explained.",
  page: "fight3d",
  ogImage: 16
})}${header("team", { solid: true })}
<main id="content">
  <section class="f3d fight" data-fight3d>
    <div class="shell f3d-head">
      <p class="f3d-back"><a href="/3d">‹ All fighters</a></p>
      <p class="eyebrow">Reavers in 3D</p>
      <h1>Fight simulator</h1>
    </div>
    <div class="f3d-stage fight-stage">
      <canvas aria-label="Two fighters in a 3D duel. Drag to turn, pinch or scroll to zoom."></canvas>
      <div class="fight-board" data-board hidden>
        <div class="fight-side is-a"><span class="fight-name" data-name="0"></span><span class="fight-wins" data-wins="0"></span><strong data-score="0">0</strong></div>
        <div class="fight-mid"><span data-round>Round 1</span><b data-clock>1:00</b></div>
        <div class="fight-side is-b"><strong data-score="1">0</strong><span class="fight-wins" data-wins="1"></span><span class="fight-name" data-name="1"></span></div>
      </div>
      <p class="fight-call" data-call hidden></p>
      <p class="sr-only" data-aloud role="status" aria-live="polite"></p>
      <div class="f3d-status" data-stage-status role="status"><strong>Loading the fighters…</strong><span class="bar"><i style="width:3%"></i></span></div>
    </div>
    <div class="shell fight-panel" data-setup>
      <div class="f3d-group"><h2>Duel</h2><div class="chip-row" data-categories></div></div>
      <div class="fight-corners">
        ${corner(0, "Fighter 1")}
        ${corner(1, "Fighter 2")}
      </div>
      <p class="fight-rule" data-rule></p>
      <div class="btn-row"><button class="btn btn-ember" type="button" data-fight disabled>Fight!</button></div>
    </div>
    <div class="shell fight-panel" data-live hidden>
      <div class="btn-row" data-during>
        <button class="btn" type="button" data-pause>Pause</button>
        <button class="btn" type="button" data-speed>Speed 1×</button>
        <button class="btn" type="button" data-skip>Skip to the end</button>
      </div>
      <div class="btn-row" data-after hidden>
        <button class="btn btn-ember" type="button" data-again>New fight</button>
        <button class="btn" type="button" data-replay>Watch again</button>
        <button class="btn" type="button" data-change>Change fighters</button>
        <button class="btn" type="button" data-share>Share</button>
      </div>
      <details class="fight-log"><summary>Every call</summary><ol data-log></ol></details>
      <p class="fight-note" data-note></p>
    </div>
  </section>
  <noscript><section class="section-tight"><div class="shell"><p class="lede">The fight simulator needs JavaScript.</p></div></section></noscript>
</main>
${footer()}${dock("team")}${scripts(`<script type="module" src="assets/js/fight3d.js?v=${V}"></script>`)}`;
