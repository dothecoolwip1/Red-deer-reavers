import { head, header, footer, dock, scripts, V } from "./partials.mjs";

// The 3D fighter page: spin the fighter, play their moves, put buhurt weapons in their hands. Linked from each profile that
// has a 3D model, and shareable on its own (Discord can't show a 3D model, so people post this link).
export const file = "fighter3d.html";
export default () => `${head({
  title: "Fighter in 3D | Red Deer Reavers",
  description: "Spin a Red Deer Reavers fighter in 3D, play their moves and arm them with buhurt swords, axes, polearms and shields.",
  page: "fighter3d",
  ogImage: 16
})}${header("team", { solid: true })}
<main id="content">
  <section class="f3d" data-fighter3d>
    <div class="shell f3d-head">
      <p class="eyebrow">Fighter in 3D</p>
      <h1 data-name>Loading…</h1>
      <p class="nickname" data-nickname></p>
    </div>
    <div class="f3d-stage">
      <canvas aria-label="3D model of the fighter. Drag to turn, pinch or scroll to zoom."></canvas>
      <div class="f3d-status" data-stage-status role="status"><strong>Loading the 3D model…</strong><span class="bar"><i style="width:3%"></i></span></div>
      <p class="f3d-hint" aria-hidden="true">Drag to turn · pinch to zoom</p>
    </div>
    <div class="shell f3d-controls">
      <div class="f3d-group"><h2>Moves</h2><div class="chip-row" data-moves></div></div>
      <div class="f3d-group"><h2>Right hand</h2><div class="chip-row" data-hand="right"></div></div>
      <div class="f3d-group"><h2>Left hand</h2><div class="chip-row" data-hand="left"></div></div>
      <div class="btn-row">
        <button class="btn btn-ember" type="button" data-share>Share</button>
        <a class="btn" href="team.html" data-profile-link>Back to the profile</a>
        <button class="btn" type="button" data-quality hidden>Full 4K model</button>
        <button class="btn" type="button" data-flip>Turn around</button>
      </div>
    </div>
  </section>
  <noscript><section class="section-tight"><div class="shell"><p class="lede">The 3D fighter needs JavaScript.</p></div></section></noscript>
</main>
${footer()}${dock("team")}${scripts(`<script type="module" src="assets/js/fighter3d.js?v=${V}"></script>`)}`;
