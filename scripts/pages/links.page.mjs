import { head, icon, photo, SOCIAL, DONATE_URL, V } from "./partials.mjs";

// The buttons below are the built-in set. Once the app's Links page (Website -> Links page, table
// reavers_app_site_links) has rows, the script at the bottom redraws the page from those instead, so the executive
// can add, remove, edit and reorder buttons without a code change.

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
      <ul class="links-social" aria-label="Follow us" data-links-social>${CHANNELS.map(([href, glyph, label, , cls]) => `
        <li><a class="${cls}" href="${href}" target="_blank" rel="noopener" aria-label="${label}">${icon(glyph)}</a></li>`).join("")}
      </ul>
    </header>

    <div data-links>
    <section data-links-section="top">
      <h2 class="sr-only">Start here</h2>
      <ul class="links-list">${MAIN.map(row).join("")}
      </ul>
    </section>

    <section data-links-section="follow">
      <h2 class="links-h">Follow the Reavers</h2>
      <ul class="links-list">${CHANNELS.map(([href, glyph, label, sub, cls]) => row([href, glyph, label, sub, cls])).join("")}
      </ul>
    </section>

    <section data-links-section="contact">
      <h2 class="links-h">Get in touch</h2>
      <ul class="links-list">${MORE.map(row).join("")}
      </ul>
    </section>
    </div>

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
<script src="buhurtos.js?v=${V}"></script>
<script>
/* Draws the buttons from the app's Links page (reavers_app_site_links), and remembers them for the next visit.
   Everything is set with textContent and checked links only, never as HTML. */
(function(){
  var CFG=(window.BUHURTOS&&window.BUHURTOS.config)||{},API=CFG.url,KEY=CFG.key,CACHE="rv-links:v1",V="${V}";
  var ICONS=/^(instagram|facebook|tiktok|youtube|discord|swords|banner|heart|horn|shield|coin|quill|keep|link|pin|clock|medal|scroll|helm|flame|frame)$/;
  var SOCIAL={instagram:"ig",facebook:"fb",tiktok:"tt",youtube:"yt",discord:"dc"};
  var HEADS={follow:"Follow the Reavers",contact:"Get in touch"};
  var NS="http://www.w3.org/2000/svg";
  function svg(id,cls){var s=document.createElementNS(NS,"svg");s.setAttribute("class",cls||"icon");s.setAttribute("aria-hidden","true");var u=document.createElementNS(NS,"use");u.setAttribute("href","assets/icons.svg?v="+V+"#"+id);s.appendChild(u);return s}
  function safe(url){return /^https?:\\/\\/\\S+$/i.test(url)||/^mailto:[^\\s@]+@[^\\s@]+$/i.test(url)||/^[a-z0-9-]+\\.html(#[a-z0-9-]+)?$/.test(url)}
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
  function button(l){
    var ext=/^https?:/i.test(l.url),a=el("a","link-row"+(l.style==="ember"||l.style==="gilt"?" link-"+l.style:SOCIAL[l.icon]?" link-"+SOCIAL[l.icon]:""));
    a.href=l.url;if(ext){a.target="_blank";a.rel="noopener"}
    var ic=el("span","link-icon");ic.appendChild(svg(ICONS.test(l.icon)?l.icon:"link"));a.appendChild(ic);
    var t=el("span","link-text");t.appendChild(el("strong",null,l.label));if(l.note)t.appendChild(el("small",null,l.note));a.appendChild(t);
    a.appendChild(svg(ext?"external":"arrow","icon link-go"));
    var li=el("li");li.appendChild(a);return li}
  function draw(rows){
    rows=(rows||[]).filter(function(l){return l&&l.label&&safe(l.url)});
    if(!rows.length)return;
    var box=document.querySelector("[data-links]");if(!box)return;
    box.textContent="";
    ["top","follow","contact"].forEach(function(sec){
      var list=rows.filter(function(l){return l.section===sec}).sort(function(a,b){return a.position-b.position});
      if(!list.length)return;
      var s=el("section");s.appendChild(el("h2",sec==="top"?"sr-only":"links-h",HEADS[sec]||"Start here"));
      var ul=el("ul","links-list");list.forEach(function(l){ul.appendChild(button(l))});s.appendChild(ul);box.appendChild(s)});
    var row=document.querySelector("[data-links-social]");
    if(row){row.textContent="";rows.filter(function(l){return SOCIAL[l.icon]&&/^https?:/i.test(l.url)}).sort(function(a,b){return (a.section===b.section?0:a.section==="follow"?-1:1)||a.position-b.position}).forEach(function(l){
      var li=el("li"),a=el("a",SOCIAL[l.icon]);a.href=l.url;a.target="_blank";a.rel="noopener";a.setAttribute("aria-label",l.label);a.appendChild(svg(l.icon));li.appendChild(a);row.appendChild(li)});
      row.hidden=!row.children.length}
  }
  try{var c=JSON.parse(localStorage.getItem(CACHE)||"null");if(c)draw(c)}catch(e){}
  if(API&&KEY&&window.fetch)fetch(API+"/rest/v1/reavers_app_site_links?select=section,position,label,note,url,icon,style&visible=eq.true&order=position",{headers:{apikey:KEY,Accept:"application/json"}})
    .then(function(r){return r.ok?r.json():null}).then(function(rows){if(!Array.isArray(rows))return;try{localStorage.setItem(CACHE,JSON.stringify(rows))}catch(e){}if(rows.length)draw(rows)}).catch(function(){});
})();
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
