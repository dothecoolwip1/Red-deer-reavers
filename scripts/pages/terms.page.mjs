import { head, header, footer, dock, scripts } from "./partials.mjs";

// Terms of use. TikTok (and other platforms) ask for a terms page before they approve the social media manager
// (docs/social-media.md). Personal information is covered by privacy.page.mjs, not here.
const UPDATED = "November 30, 2026";
const EMAIL = "info@reddeerreavers.com";

export const file = "terms.html";
export default () => `${head({
  title: "Terms of use | Red Deer Reavers",
  description: "The terms for using reddeerreavers.com, the members area and the Reavers app.",
  page: "terms",
  path: "/privacy",
  extra: `
  <style>
    .legal{padding:calc(var(--header-h) + 48px) 0 64px}
    .legal .shell{max-width:780px}
    .legal h1{font-family:var(--font-display);font-size:clamp(2.8rem,10vw,4.6rem);line-height:.95;margin:0 0 12px;color:var(--bone)}
    .legal h2{font-size:clamp(1.6rem,5vw,2.2rem);margin:40px 0 10px}
    .legal h3{margin:22px 0 6px}
    .legal p,.legal li{color:var(--bone-dim);line-height:1.6}
    .legal ul{padding-left:1.2em;display:grid;gap:6px}
    .legal strong{color:var(--bone)}
    .legal .updated{color:var(--bone-mute)}
    .legal .toc{display:flex;flex-wrap:wrap;gap:8px 18px;padding:0;list-style:none;margin:20px 0 0}
    .legal :target{scroll-margin-top:calc(var(--header-h) + 16px)}
  </style>`
})}${header("", { solid: true })}
<main id="content" class="legal">
  <div class="shell">
    <p class="eyebrow">Red Deer Reavers Guild</p>
    <h1>Terms of use</h1>
    <p class="updated">Last updated ${UPDATED}</p>
    <p>These terms cover <strong>reddeerreavers.com</strong>, the <strong>members area</strong>, the <strong>Reavers app</strong> (app.reddeerreavers.com) and our event and payment pages, run by the Red Deer Reavers Guild ("the Reavers", "we"), a nonprofit society in Red Deer, Alberta. By using them you agree to these terms. How we handle personal information is in our <a href="privacy.html">privacy policy</a>.</p>
    <p>Questions: <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>

    <h2>Using the website</h2>
    <p>You're welcome to read, share and link to the website. Please don't try to break it, get into parts you haven't been given access to, scrape it in bulk, or use the forms to send spam.</p>

    <h2>Accounts</h2>
    <p>Members and the executive sign in to the members area and the Reavers app. Keep your sign-in to yourself and tell us if you think someone else has used it. Access to club records is given by the executive and can be changed or removed, for example when someone leaves the club or the executive.</p>

    <h2>What you add</h2>
    <p>You're responsible for what you put on your fighter profile or upload to the club's pages (names, photos, receipts, notes). Only add what you have the right to share. You keep ownership of it and give the club permission to show it on the website and the club's channels while it's up. We may remove anything that's unlawful, hurtful or off topic.</p>

    <h2>Training, events and safety</h2>
    <p>Buhurt and armoured combat are full-contact sports. Taking part in practices, demos and tournaments needs a signed waiver and is covered by that waiver and the club's safety rules, not by these terms. Event details on the website can change; the organizer's latest notice is what counts.</p>

    <h2>Payments</h2>
    <p>Dues, tickets, fees and merch are paid through Square, under Square's terms. Prices are in Canadian dollars. If something's wrong with a payment or an order, email us and we'll sort it out.</p>

    <h2>The club's social media</h2>
    <p>The Reavers app lets the executive post to the club's own accounts on Facebook, Instagram, YouTube, TikTok, X, Bluesky and Discord. Posts must follow each platform's own rules. Only people the executive allows can use it, and they post on the club's behalf.</p>
    <p><strong>YouTube.</strong> The app uses YouTube API Services to upload videos to the club's YouTube channel. By using that part of the app you agree to be bound by the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms of Service</a>. How Google handles data is covered by the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a>, and our <a href="privacy.html">privacy policy</a> explains what the app keeps and how to remove its access.</p>

    <h2>No warranty</h2>
    <p>We run the website and the app as volunteers and do our best to keep them working and accurate, but they're provided as they are, without any guarantee. To the extent the law allows, the club isn't liable for losses from using them or from them being unavailable.</p>

    <h2>Changes</h2>
    <p>We may update these terms. The date at the top shows the latest version. If a change matters to members, we'll tell them by email or in the members area.</p>

    <h2>Law</h2>
    <p>These terms are governed by the laws of Alberta and Canada.</p>
  </div>
</main>
${footer()}${dock("")}${scripts()}`;
