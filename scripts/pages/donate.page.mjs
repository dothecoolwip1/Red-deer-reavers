import { V, head, header, footer, dock, scripts, photo, icon, socialLinks, DONATE_URL, moneyNotice } from "./partials.mjs";

// Donations. "Donate now" opens the club's Square donation link (DONATE_URL in partials.mjs), where the donor picks the
// amount and pays by card, Apple Pay or Google Pay. Square payments land in the app's Square sales as "Donation".
export const file = "donate.html";
export default () => {
  const donate = DONATE_URL
    ? `<a class="btn btn-ember" href="${DONATE_URL}" target="_blank" rel="noopener">${icon("heart")} Donate now</a>`
    : `<a class="btn btn-ember" href="mailto:info@reddeerreavers.com?subject=Donating%20to%20the%20Reavers">${icon("heart")} Donate now</a>`;
  return `${head({
    title: "Donate | Red Deer Reavers",
    description: "Support the Red Deer Reavers, Central Alberta's armoured combat club. Donate any amount online through Square to pay for loaner armour, training space and tournament travel.",
    page: "donate",
    path: "/donate",
    ogImage: 31,
    extra: `\n  <link rel="stylesheet" href="assets/store.css?v=${V}">`
  })}${header("donate")}
<main id="content">
  <section class="page-hero">
    <div class="hero-media" aria-hidden="true">${photo(31, "", { eager: true, pos: "55% 40%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">Support the company</p>
      <h1>Support the Red Deer Reavers</h1>
      <p class="lede">Help keep Central Alberta's armoured combat club in the fight. Your donation pays for loaner armour and steel for new fighters, training space, safety gear and travel to tournaments. Every dollar stays with the club.</p>
      <div class="btn-row" style="margin-top:22px">
        ${donate}
        <a class="btn" href="sponsors.html">${icon("horn")} Sponsor as a business</a>
      </div>
      <p class="form-note" style="margin-top:14px">${DONATE_URL ? "Give any amount on Square's secure page, by card, Apple Pay or Google Pay. Square emails your receipt." : "Online donations open soon. Until then, email us and we'll tell you how to give."}</p>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="where-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">Where it goes</p><h2 id="where-title">What your donation does</h2></div>
      <ol class="store-steps donate-uses">
        <li class="plate"><strong>Armour for new fighters</strong><span>Loaner helmets, gauntlets and steel so anyone can try a practice before buying kit.</span></li>
        <li class="plate"><strong>Training space</strong><span>Mats, rent and safety gear for weekly practice in Red Deer.</span></li>
        <li class="plate"><strong>Getting to tournaments</strong><span>Entry fees and travel so the team can fight across Alberta and beyond.</span></li>
      </ol>
      <p class="form-note">Questions about giving? Email <a href="mailto:info@reddeerreavers.com">info@reddeerreavers.com</a>. You can also back the club through the <a href="store.html">merch store</a>.</p>
    </div>
  </section>

  <section class="section-tight" aria-label="Money matters">
    <div class="shell">
      ${moneyNotice()}
    </div>
  </section>

  <section class="section-tight" aria-labelledby="follow-title">
    <div class="shell">
      <div class="section-head"><p class="eyebrow">Stay close</p><h2 id="follow-title">Follow the Reavers</h2></div>
      ${socialLinks()}
    </div>
  </section>
</main>
${footer()}${dock("")}${scripts()}`;
};
