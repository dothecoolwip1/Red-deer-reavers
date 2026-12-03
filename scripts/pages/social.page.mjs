import { GOOGLE_REVIEW_URL, head, header, footer, dock, scripts, photo, icon, SOCIAL, BOS_SITE } from "./partials.mjs";

export const file = "social.html";
export default () => `${head({
  title: "Social | Red Deer Reavers",
  description: "Every Red Deer Reavers channel in one place: Instagram, Facebook, fighter records on BuhurtOS and email, with the latest photos from our posts.",
  page: "social",
  path: "/social",
  ogImage: 30
})}${header("social", { cta: [SOCIAL.instagram, "Follow"] })}
<main id="content">
  <section class="page-hero">
    <div class="hero-media" aria-hidden="true">${photo(30, "", { eager: true, pos: "50% 30%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">Every channel, one place</p>
      <h1>Social</h1>
      <p class="lede">Practice updates, event news and photos. Pick the channel you already use.</p>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="channels-title">
    <div class="shell">
      <h2 id="channels-title" class="sr-only">Our channels</h2>
      <div class="channel-grid">
        <a class="plate channel-card ig rivets" href="${SOCIAL.instagram}" target="_blank" rel="noopener" data-reveal>
          <span class="channel-icon">${icon("instagram")}</span>
          <span class="label">Instagram</span>
          <strong>@reddeerreavers</strong>
          <p>Fight photos, practice clips and tournament-day stories.</p>
          <span class="text-link">Follow ${icon("external")}</span>
        </a>
        <a class="plate channel-card fb rivets" href="${SOCIAL.facebook}" target="_blank" rel="noopener" data-reveal data-delay="1">
          <span class="channel-icon">${icon("facebook")}</span>
          <span class="label">Facebook</span>
          <strong>Red Deer Reavers</strong>
          <p>Event announcements, photo albums and community news.</p>
          <span class="text-link">Follow ${icon("external")}</span>
        </a>
        <a class="plate channel-card dc rivets" href="${SOCIAL.discord}" target="_blank" rel="noopener" data-reveal data-delay="2">
          <span class="channel-icon">${icon("discord")}</span>
          <span class="label">Discord</span>
          <strong>Reavers server</strong>
          <p>Chat with the crew, ask about practice and find rides to events.</p>
          <span class="text-link">Join the server ${icon("external")}</span>
        </a>
        <a class="plate channel-card tt rivets" href="${SOCIAL.tiktok}" target="_blank" rel="noopener" data-reveal data-delay="2">
          <span class="channel-icon">${icon("tiktok")}</span>
          <span class="label">TikTok</span>
          <strong>@red.deer.reavers</strong>
          <p>Short fight clips and highlights from practice and tournaments.</p>
          <span class="text-link">Follow ${icon("external")}</span>
        </a>
        <a class="plate channel-card yt rivets" href="${SOCIAL.youtube}" target="_blank" rel="noopener" data-reveal data-delay="2">
          <span class="channel-icon">${icon("youtube")}</span>
          <span class="label">YouTube</span>
          <strong>@RedDeerReavers</strong>
          <p>Full fight footage from tournaments and practice.</p>
          <span class="text-link">Subscribe ${icon("external")}</span>
        </a>
        <a class="plate channel-card bos" href="${BOS_SITE}/teams/red-deer-reavers" target="_blank" rel="noopener" data-reveal data-delay="2">
          <span class="channel-icon">${icon("shield")}</span>
          <span class="label">BuhurtOS</span>
          <strong>Fighter records</strong>
          <p>Our fighters, results and tournament history.</p>
          <span class="text-link">View the team ${icon("external")}</span>
        </a>
        <a class="plate channel-card review" href="${GOOGLE_REVIEW_URL}" target="_blank" rel="noopener" data-reveal data-delay="3">
          <span class="channel-icon">${icon("medal")}</span>
          <span class="label">Google</span>
          <strong>Leave us a review</strong>
          <p>Trained with us, booked a demo or watched us fight? A few words on Google help new fighters find the club.</p>
          <span class="text-link">Write a review ${icon("external")}</span>
        </a>
        <a class="plate channel-card mail" href="mailto:info@reddeerreavers.com" data-reveal data-delay="3">
          <span class="channel-icon">${icon("quill")}</span>
          <span class="label">Email</span>
          <strong>Write to us</strong>
          <p><span class="mail-address">info@reddeerreavers.com</span>Questions, bookings, sponsorships and anything else.</p>
          <span class="text-link">Send an email ${icon("arrow")}</span>
        </a>
      </div>
    </div>
  </section>

  <section class="section" aria-labelledby="feed-title" data-social-feed-section hidden>
    <div class="shell">
      <div class="section-head split">
        <div><p class="eyebrow">From our posts</p><h2 id="feed-title">Fresh from the feed</h2></div>
        <p class="lede">The newest photos from Instagram and Facebook, gathered here automatically. Tap one to open the original post.</p>
      </div>
      <div class="feed-filters" role="group" aria-label="Show posts from" data-feed-filters hidden>
        <button type="button" class="chip-btn" data-feed-filter="all" aria-pressed="true">All</button>
        <button type="button" class="chip-btn" data-feed-filter="instagram" aria-pressed="false">${icon("instagram")} Instagram</button>
        <button type="button" class="chip-btn" data-feed-filter="facebook" aria-pressed="false">${icon("facebook")} Facebook</button>
      </div>
      <div class="feed-grid" data-social-feed aria-live="polite"></div>
      <div class="btn-row" style="justify-content:center;margin-top:24px" data-feed-more-row hidden><button type="button" class="btn" data-feed-more>Show more</button></div>
    </div>
  </section>

  <section class="section parchment" aria-labelledby="tag-title">
    <div class="shell lore-grid">
      <div data-reveal>
        <p class="eyebrow">Caught us on camera?</p>
        <h2 id="tag-title">Tag the Reavers</h2>
        <p class="illuminated">Took photos at a tournament, demo or market? Tag @reddeerreavers on Instagram or the Red Deer Reavers page on Facebook. When we share it, it can end up right here on the site.</p>
      </div>
      <div class="pillars">
        <article class="pillar" data-reveal data-delay="1"><span class="sigil">${icon("instagram")}</span><div><h3>Instagram</h3><p>Tag @reddeerreavers in your post or story.</p></div></article>
        <article class="pillar" data-reveal data-delay="2"><span class="sigil">${icon("facebook")}</span><div><h3>Facebook</h3><p>Tag the Red Deer Reavers page or post in the comments of our event.</p></div></article>
        <article class="pillar" data-reveal data-delay="3"><span class="sigil">${icon("frame")}</span><div><h3>The gallery</h3><p>More photos from practices and tournaments are in the <a href="media.html">Media gallery</a>.</p></div></article>
      </div>
    </div>
  </section>

  <section class="call" aria-labelledby="call-title">
    <div class="call-media" aria-hidden="true">${photo(22, "", { sizes: "100vw" })}</div>
    <div class="shell">
      <p class="eyebrow">See it in person</p>
      <h2 id="call-title">Come to a practice</h2>
      <p class="lede">Photos only go so far. Come watch a practice, or try one yourself.</p>
      <div class="btn-row"><a class="btn btn-ember" href="training.html#start">${icon("swords")} Join a practice</a><a class="btn" href="events.html">${icon("banner")} Upcoming events</a></div>
    </div>
  </section>
</main>
${footer()}${dock("social")}${scripts()}`;
