import { head, header, footer, dock, scripts, photo, icon, moneyNotice, EMAIL } from "./partials.mjs";

// The club's executive, captains and officers. First names only. When someone's first name matches exactly one fighter
// on the BuhurtOS roster, app.js adds a "Fighter profile" link to their card ([data-leader]).
// Roles follow the bylaws as amended at the Oct 2026 AGM (executive, plus Secretary Assistant and team captains).
const EXECUTIVE = [
  { name: "Keston", role: "President", also: "Team Captain", blurb: "Leads the club and its executive, and captains the team on the field." },
  { name: "Carm", role: "Treasurer", blurb: "Keeps the club's books, dues, sponsorships and donations." },
  { name: "Taylor", role: "Secretary", blurb: "Keeps the club's records, minutes and correspondence." }
];
const CAPTAINS_OFFICERS = [
  { name: "Kolby", role: "Women's Captain", blurb: "Captains the Reavers' women fighters in training and at tournaments." },
  { name: "Garrett", role: "Secretary Assistant", blurb: "Supports the Secretary with the club's records and communications." }
];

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
  <section class="page-hero">
    <div class="hero-media" aria-hidden="true">${photo(34, "", { eager: true, pos: "55% 30%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">Red Deer Reavers Guild</p>
      <h1>Executive, captains &amp; officers</h1>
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

  <section class="section-tight" aria-labelledby="more-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">More about the club</p><h2 id="more-title">How the guild runs</h2></div>
      <div class="btn-row">
        <a class="btn" href="about.html">${icon("scroll")} About the guild</a>
        <a class="btn" href="team.html">${icon("shield")} Fighters &amp; crew</a>
        <a class="btn" href="mailto:${EMAIL}">${icon("quill")} Email the club</a>
      </div>
    </div>
  </section>
</main>
${footer()}${dock("")}${scripts()}`;
