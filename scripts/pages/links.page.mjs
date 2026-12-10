import { head, icon, photo, SOCIAL, DONATE_URL, V } from "./partials.mjs";

// The club's own "link in bio" page: one address (reddeerreavers.com/links) and one QR code
// (assets/generated/qr/links.svg, made by scripts/build-site.mjs) that lead to every channel.
// Kept short on purpose: no site header, menu or dock, so it opens fast on a phone after a scan.

const MAIN = [
  ["training.html#start", "swords", "Join a practice", "New fighters welcome. Come watch or try it.", "ember"],
  ["events.html", "banner", "Upcoming events", "Tournaments, demos and where to see us next."],
  [DONATE_URL || "donate.html", "heart", "Donate", "Help keep the club in steel.", "gilt", Boolean(DONATE_URL)]
];

const CHANNELS = [
  [SOCIAL.instagram, "instagram", "Instagram", "@reddeerreavers", "ig"],
  [SOCIAL.facebook, "facebook", "Facebook", "Red Deer Reavers", "fb"],
  [SOCIAL.tiktok, "tiktok", "TikTok", "@red.deer.reavers", "tt"],
  [SOCIAL.youtube, "youtube", "YouTube", "@RedDeerReavers", "yt"],
  [SOCIAL.discord, "discord", "Discord", "Chat with the crew", "dc"]
];

const MORE = [
  ["community.html#book", "horn", "Book the Reavers", "Birthdays, schools, festivals and events."],
  ["sponsors.html", "shield", "Sponsor the club", "Your logo on our banners and tabards."],
  ["store.html", "coin", "Merch store", "Crest stickers and fighter trading cards."],
  ["mailto:info@reddeerreavers.com", "quill", "Email us", "info@reddeerreavers.com"],
  ["index.html", "keep", "Our website", "reddeerreavers.com"]
];

const external = href => /^https?:/.test(href);
const row = ([href, glyph, label, sub, tone = "", ext = external(href)]) => `
      <li><a class="link-row${tone ? ` link-${tone}` : ""}" href="${href}"${ext ? ` target="_blank" rel="noopener"` : ""}>
        <span class="link-icon">${icon(glyph)}</span>
        <span class="link-text"><strong>${label}</strong><small>${sub}</small></span>
        ${icon(ext ? "external" : "arrow", "icon link-go")}
      </a></li>`;

export const file = "links.html";
export default () => `${head({
  title: "Links | Red Deer Reavers",
  description: "Every Red Deer Reavers link in one place: join a practice, events, donate, Instagram, Facebook, TikTok, YouTube, Discord and email.",
  page: "links",
  path: "/links",
  ogImage: 30
})}<div class="links-backdrop" aria-hidden="true">${photo(30, "", { eager: true, pos: "50% 30%" })}</div>
<main id="content" class="links-page">
  <div class="links-col">
    <header class="links-head">
      <img class="links-crest" src="assets/crest-256.webp" alt="Red Deer Reavers crest" width="128" height="128">
      <h1>Red Deer Reavers</h1>
      <p class="links-tag">Central Alberta full-contact armoured combat</p>
      <ul class="links-social" aria-label="Follow us">${CHANNELS.map(([href, glyph, label, , cls]) => `
        <li><a class="${cls}" href="${href}" target="_blank" rel="noopener" aria-label="${label}">${icon(glyph)}</a></li>`).join("")}
      </ul>
    </header>

    <h2 class="sr-only">Start here</h2>
    <ul class="links-list">${MAIN.map(row).join("")}
    </ul>

    <h2 class="links-h">Follow the Reavers</h2>
    <ul class="links-list">${CHANNELS.map(([href, glyph, label, sub, cls]) => row([href, glyph, label, sub, cls])).join("")}
    </ul>

    <h2 class="links-h">Work with us</h2>
    <ul class="links-list">${MORE.map(row).join("")}
    </ul>

    <div class="links-share" data-share hidden>
      <button type="button" class="btn btn-sm" data-share-btn>${icon("link")} Share this page</button>
    </div>

    <footer class="links-foot">
      <p>Train together · Fight together</p>
      <p>© <span data-year>2026</span> Red Deer Reavers Guild · <a href="privacy.html">Privacy</a></p>
    </footer>
  </div>

  <aside class="links-qr" aria-labelledby="qr-title">
    <img src="assets/generated/qr/links.svg?v=${V}" alt="QR code for reddeerreavers.com/links" width="220" height="220" loading="lazy">
    <h2 id="qr-title">Open it on your phone</h2>
    <p>Scan with your camera. This is the same code on our banners and flyers.</p>
  </aside>
</main>
<script>
(function(){
  var y=document.querySelector("[data-year]");if(y)y.textContent=new Date().getFullYear();
  var box=document.querySelector("[data-share]"),btn=document.querySelector("[data-share-btn]");
  if(!box||!btn)return;
  var data={title:"Red Deer Reavers",text:"Every Red Deer Reavers link in one place",url:"https://reddeerreavers.com/links"};
  if(navigator.share){box.hidden=false;btn.addEventListener("click",function(){navigator.share(data).catch(function(){})});}
  else if(navigator.clipboard){box.hidden=false;btn.addEventListener("click",function(){navigator.clipboard.writeText(data.url).then(function(){btn.lastChild.textContent=" Link copied"})})}
})();
</script>
</body>
</html>
`;
