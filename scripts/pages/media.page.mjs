import { head, header, footer, dock, scripts, photo, icon, V, SOCIAL } from "./partials.mjs";

export const file = "media.html";
export default () => `${head({
  title: "Medieval Combat Photos | Red Deer Reavers",
  description: "Photos from Red Deer Reavers training, demos, armour days and armoured combat tournaments.",
  page: "media",
  path: "/media",
  ogImage: 33,
  extra: `\n  <link rel="stylesheet" href="vendor/photoswipe/photoswipe.css?v=${V}">`
})}${header("media", { cta: ["social.html", "Follow"] })}
<main id="content">
  <section class="page-hero">
    <div class="hero-media" aria-hidden="true">${photo(33, "", { eager: true, pos: "50% 30%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">From the rail</p>
      <h1>Media</h1>
      <p class="lede">Photos from practices, demos and tournaments. Tap any photo to see it full size.</p>
    </div>
  </section>

  <section class="section-tight" aria-labelledby="gallery-title">
    <div class="shell">
      <div class="section-head split">
        <div><p class="eyebrow">Gallery</p><h2 id="gallery-title">The team in motion</h2></div>
        <p class="lede">Training, armour days, demos, and the moments around the fighting. <a href="social.html">See all our channels</a>.</p>
      </div>
      <div class="gallery-page" data-gallery-grid></div>
      <p class="photo-credit">Tournament photos marked with the ShutterRush Photography watermark are by ShutterRush Photography.</p>
    </div>
  </section>

  <section class="call" aria-labelledby="call-title">
    <div class="call-media" aria-hidden="true">${photo(9, "", { sizes: "100vw" })}</div>
    <div class="shell">
      <p class="eyebrow">Follow the team</p>
      <h2 id="call-title">See more as it happens</h2>
      <p class="lede">Instagram, Facebook and TikTok get the quickest practice, event and tournament updates.</p>
      <div class="btn-row">
        <a class="btn btn-ember" href="${SOCIAL.instagram}" target="_blank" rel="noopener">${icon("instagram")} Instagram</a>
        <a class="btn btn-royal" href="${SOCIAL.facebook}" target="_blank" rel="noopener">${icon("facebook")} Facebook</a>
        <a class="btn" href="${SOCIAL.tiktok}" target="_blank" rel="noopener">${icon("tiktok")} TikTok</a>
        <a class="btn" href="${SOCIAL.youtube}" target="_blank" rel="noopener">${icon("youtube")} YouTube</a>
      </div>
    </div>
  </section>
</main>
${footer()}${dock("media")}${scripts(`<script type="module" src="gallery.js?v=${V}"></script>`)}`;
