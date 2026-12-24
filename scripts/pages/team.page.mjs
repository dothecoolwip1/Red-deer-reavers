import { head, header, footer, dock, scripts, photo, icon, BOS_SITE } from "./partials.mjs";
import { LEADERS } from "./leaders.mjs";

// Role ribbons on the team cards: "President · Team Captain", "Treasurer", ...
const roles = JSON.stringify(LEADERS.map(p => ({ name: p.name, role: p.also ? `${p.role} · ${p.also}` : p.role })));
const attr = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export const file = "team.html";
export default () => `${head({
  title: "Meet the Fighters | Red Deer Reavers Buhurt Team",
  description: "Meet the Red Deer Reavers: the fighters, crew and leadership of Central Alberta’s armoured combat team.",
  page: "team",
  path: "/team",
  ogImage: 13
})}${header("team")}
<main id="content">
  <section class="page-hero compact">
    <div class="hero-media" aria-hidden="true">${photo(13, "", { eager: true, pos: "50% 30%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow"><span data-season>2026</span> company</p>
      <h1>The Company</h1>
      <p class="lede">The fighters who carry the banner, and the crew who keep them in the fight.</p>
    </div>
  </section>

  <section class="section-tight" id="fighters" aria-labelledby="fighters-title">
    <div class="shell">
      <div class="section-head"><h2 id="fighters-title">The team</h2></div>
      <div class="fighter-grid" data-fighter-grid data-team-list data-roles="${attr(roles)}"></div>
      <div class="plate team-strip" id="add-profile">
        <p><strong>Fight with the Reavers?</strong> Add your fighter profile and it shows up here once the captain approves you.</p>
        <div class="btn-row">
          <a class="btn btn-ember btn-sm" data-bos-link="join" href="${BOS_SITE}/team-manager?join=red-deer-reavers" target="_blank" rel="noopener">Add my profile ${icon("external")}</a>
          <a class="btn btn-sm" data-bos-link="claim" href="${BOS_SITE}/claim-profile" target="_blank" rel="noopener">I'm already listed</a>
        </div>
      </div>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="record-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">Company record</p><h2 id="record-title">Team record</h2></div>
      <div data-team-record>
        <div class="record-grid"><div class="plate skeleton" style="height:96px"></div><div class="plate skeleton" style="height:96px"></div><div class="plate skeleton" style="height:96px"></div><div class="plate skeleton" style="height:96px"></div></div>
      </div>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="lead-title">
    <div class="shell">
      <a class="plate team-strip team-lead-link" href="leadership.html">
        <span><span class="label">Who runs the club</span><strong id="lead-title">Executive, captains &amp; officers</strong></span>
        ${icon("arrow")}
      </a>
    </div>
  </section>

  <section class="call" aria-labelledby="call-title">
    <div class="call-media" aria-hidden="true">${photo(29, "", { sizes: "100vw" })}</div>
    <div class="shell">
      <p class="eyebrow">Want on the roster?</p>
      <h2 id="call-title">Start at practice</h2>
      <p class="lede">No armour or combat background needed.</p>
      <div class="btn-row"><a class="btn btn-ember" href="training.html#start">${icon("swords")} Try a practice</a></div>
    </div>
  </section>
</main>
${footer()}${dock("team")}${scripts()}`;
