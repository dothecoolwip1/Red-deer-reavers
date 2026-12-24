import { head, header, footer, dock, scripts, photo, moneyNotice, EMAIL } from "./partials.mjs";
import { EXECUTIVE, CAPTAINS_OFFICERS } from "./leaders.mjs";

// app.js adds a "Fighter profile" link to a card ([data-leader]) when its first name matches exactly one fighter.
const card = (p, i) => `<article class="plate crew-card leader-card" data-leader="${p.name}" data-reveal data-delay="${i % 3}">
          <div class="shield sm" aria-hidden="true"><div class="shield-inner"><span class="initials">${p.name[0]}</span></div></div>
          <div>
            <span class="role">${p.role}${p.also ? ` · ${p.also}` : ""}</span>
            <h3>${p.name}</h3>
            <p>${p.blurb}</p>
            <p class="leader-link" data-leader-link hidden></p>
          </div>
        </article>`;

export const file = "leadership.html";
export default () => `${head({
  title: "Executive, Captains & Officers | Red Deer Reavers",
  description: "Who runs the Red Deer Reavers Guild: the executive, team captains and officers of Central Alberta's armoured combat club, and who can speak for the club on money matters.",
  page: "leadership",
  path: "/leadership",
  ogImage: 34
})}${header("leadership")}
<main id="content">
  <section class="page-hero compact">
    <div class="hero-media" aria-hidden="true">${photo(34, "", { eager: true, pos: "55% 30%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">Executive, captains &amp; officers</p>
      <h1>Leadership</h1>
      <p class="lede">The people who run the guild and lead the team. Questions for any of them go to <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="exec-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">Elected under the bylaws</p><h2 id="exec-title">The executive</h2></div>
      <div class="crew-grid">
        ${EXECUTIVE.map(card).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="officers-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">Leading the team</p><h2 id="officers-title">Captains &amp; officers</h2></div>
      <div class="crew-grid">
        ${CAPTAINS_OFFICERS.map(card).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="section-tight" aria-label="Money matters">
    <div class="shell">
      ${moneyNotice()}
    </div>
  </section>

</main>
${footer()}${dock("")}${scripts()}`;
