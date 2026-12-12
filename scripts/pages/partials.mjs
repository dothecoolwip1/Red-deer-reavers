// Shared page chrome for the Reavers site. `npm run pages` writes the root HTML files from scripts/pages/*.page.mjs.
export const V = "39";

/** BuhurtOS is served from GitHub Pages. (buhurtos.ca is NOT a working address.) */
export const BOS_SITE = "https://buhurt-os.app";

export const SOCIAL = {
  facebook: "https://www.facebook.com/share/1aCmkpRwdY/",
  discord: "https://discord.gg/qzcBpnj8z4",
  instagram: "https://www.instagram.com/reddeerreavers",
  tiktok: "https://www.tiktok.com/@red.deer.reavers",
  youtube: "https://www.youtube.com/@RedDeerReavers"
};

/**
 * The club's Square donation link (Square Dashboard → Payment links → Donation, so donors pick the amount).
 * If it is ever emptied, donate.html asks people to email instead. Square payments on it land in the app's
 * Square sales as "Donation" (the link's name, "Support the Red Deer Reavers", is matched in _shared/square.ts).
 */
export const DONATE_URL = "https://square.link/u/XXDDkFCX";

/** The club's one address for sponsorships, donations and anything else to do with money. */
export const EMAIL = "info@reddeerreavers.com";

/**
 * Who may ask for money for the club. Shown on the Sponsors, Donate, Book (contact) and Leadership pages.
 * Only the executive and the captains (leadership.html) can make financial requests for the Reavers.
 */
export const moneyNotice = ({ id = "money-notice" } = {}) => `<aside class="plate money-notice" aria-labelledby="${id}">
  <p class="label" id="${id}">Money matters</p>
  <p><strong>All sponsorships, donations and anything to do with money go through <a href="mailto:${EMAIL}">${EMAIL}</a>.</strong></p>
  <p>Only the club's <a href="leadership.html">executive and captains</a> can ask for money or make financial requests on behalf of the Red Deer Reavers. If anyone else asks you for money in the club's name, they are not acting for the club. Please let us know at <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>
</aside>`;

/** Facebook, Discord, Instagram, TikTok and YouTube as icon links, for footers and contact areas. */
export const socialLinks = (cls = "social-links") => `<ul class="${cls}" aria-label="Red Deer Reavers on social media">
  <li><a href="${SOCIAL.facebook}" target="_blank" rel="noopener">${icon("facebook")}<span>Facebook</span></a></li>
  <li><a href="${SOCIAL.discord}" target="_blank" rel="noopener">${icon("discord")}<span>Discord</span></a></li>
  <li><a href="${SOCIAL.instagram}" target="_blank" rel="noopener">${icon("instagram")}<span>Instagram</span></a></li>
  <li><a href="${SOCIAL.tiktok}" target="_blank" rel="noopener">${icon("tiktok")}<span>TikTok</span></a></li>
  <li><a href="${SOCIAL.youtube}" target="_blank" rel="noopener">${icon("youtube")}<span>YouTube</span></a></li>
</ul>`;

export const icon = (id, cls = "icon") => `<svg class="${cls}" aria-hidden="true"><use href="assets/icons.svg?v=${V}#${id}"></use></svg>`;

/** The header's Donate heart is drawn inline, so it shows even before (or without) the icon sprite loading. */
const HEART = `<svg class="icon donate-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3s-7.8-4.6-9-10A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 9 3.7c-1.2 5.4-9 10-9 10Z"/></svg>`;

const widths = [360, 720, 1200, 1600];
/** Responsive gallery image from the generated WebP set (built by scripts/build-site.mjs). */
export const photo = (n, alt, { sizes = "100vw", eager = false, cls = "", pos = "" } = {}) => {
  const id = String(n).padStart(2, "0");
  const srcset = widths.map(w => `assets/generated/gallery/image-${id}-${w}.webp ${w}w`).join(", ");
  return `<img${cls ? ` class="${cls}"` : ""} src="assets/generated/gallery/image-${id}-1200.webp" srcset="${srcset}" sizes="${sizes}" alt="${alt}"${eager ? ` fetchpriority="high"` : ` loading="lazy"`} decoding="async"${pos ? ` style="object-position:${pos}"` : ""}>`;
};

/** Art-directed hero: a portrait photo on upright screens, a landscape photo on wide ones. */
export const heroPicture = (portrait, landscape, { posPortrait = "50% 30%", posLandscape = "50% 35%" } = {}) => {
  const set = n => widths.map(w => `assets/generated/gallery/image-${String(n).padStart(2, "0")}-${w}.webp ${w}w`).join(", ");
  return `<picture><source media="(orientation: portrait)" srcset="${set(portrait)}" sizes="100vw"><img src="assets/generated/gallery/image-${String(landscape).padStart(2, "0")}-1600.webp" srcset="${set(landscape)}" sizes="100vw" alt="" fetchpriority="high" decoding="async" style="--pos-portrait:${posPortrait};--pos-landscape:${posLandscape}"></picture>`;
};

export const SITE = "https://reddeerreavers.com";

/** Who the club is, for search engines (schema.org JSON-LD). Shown on the home page. */
export const orgJsonLd = () => JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["SportsOrganization", "NGO"],
      "@id": `${SITE}/#club`,
      name: "Red Deer Reavers",
      alternateName: "Red Deer Reavers Guild",
      description: "Central Alberta's full-contact armoured combat (buhurt) club. Medieval combat as a modern sport, in Red Deer, Alberta.",
      url: `${SITE}/`,
      logo: `${SITE}/assets/icon-512.png`,
      image: `${SITE}/assets/generated/og/image-14.jpg`,
      email: "info@reddeerreavers.com",
      sport: ["Buhurt", "Armoured combat", "Historical medieval battle"],
      areaServed: [{ "@type": "City", name: "Red Deer" }, { "@type": "AdministrativeArea", name: "Central Alberta" }],
      address: { "@type": "PostalAddress", addressLocality: "Red Deer", addressRegion: "AB", addressCountry: "CA" },
      location: { "@type": "Place", name: "Tuff Steam & Vac", address: { "@type": "PostalAddress", addressLocality: "Red Deer", addressRegion: "AB", addressCountry: "CA" } },
      sameAs: Object.values(SOCIAL)
    },
    { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "Red Deer Reavers", inLanguage: "en-CA", publisher: { "@id": `${SITE}/#club` } }
  ]
}).replace(/</g, "\\u003c");

/**
 * path: the page's public address ("/" or "/team"), used for the canonical link, og:url and the sitemap.
 * Leave it out for pages that should not have one (fighter.html?id=… and redirect stubs).
 */
export const head = ({ title, description, page, ogImage = 14, ogAlt = "Red Deer Reavers fighters in armour", path, jsonLd = "", extra = "" }) => `<!doctype html>
<html lang="en-CA">
<head>
  <meta charset="utf-8">
  <script>/* One address for the team site: old copies (GitHub Pages, *.vercel.app, www) go to the same page on reddeerreavers.com. */(function(l){var h=l.hostname;if(/(^|\\.)github\\.io$/.test(h)||h==="red-deer-reavers.vercel.app"||h==="reavers-site.vercel.app"||h==="www.reddeerreavers.com")l.replace("https://reddeerreavers.com"+l.pathname.replace(/^\\/(Red-deer-reavers|Reavers-Site)(?=\\/|$)/i,"")+l.search+l.hash)})(location)</script>
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#09070a">
  <meta name="color-scheme" content="dark">
  <meta name="description" content="${description}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Red Deer Reavers">
  <meta property="og:locale" content="en_CA">${path ? `
  <meta property="og:url" content="${SITE}${path}">
  <link rel="canonical" href="${SITE}${path}">` : ""}
  <meta property="og:image" content="${SITE}/assets/generated/og/image-${String(ogImage).padStart(2, "0")}.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${ogAlt}">
  <meta name="twitter:card" content="summary_large_image">
  <title>${title}</title>${jsonLd ? `
  <script type="application/ld+json">${jsonLd}</script>` : ""}
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" href="assets/crest-96.webp" type="image/webp">
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
  <link rel="preload" href="vendor/fonts/grenze-gotisch-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="vendor/fonts/cinzel-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="styles.css?v=${V}">${extra}
</head>
<body data-page="${page}">
<a class="skip-link" href="#content">Skip to content</a>
`;

const NAV = [
  ["team", "team.html", "Team"],
  ["training", "training.html", "Training"],
  ["events", "events.html", "Events"],
  ["community", "community.html", "Community"],
  ["media", "media.html", "Media", "nav-wide"],
  ["social", "social.html", "Social", "nav-mid"],
  ["store", "store.html", "Store"],
  ["members", "members.html", "Members", "nav-mid"]
];

/** Every public page, for the menu button (phones, tablets and small laptops, where the bar has no room for them all). */
const MENU = [
  ["home", "index.html", "Home"],
  ...NAV.filter(([key]) => key !== "members"),
  ["sponsors", "sponsors.html", "Sponsors"],
  ["donate", "donate.html", "Donate"],
  ["about", "about.html", "About the guild"],
  ["leadership", "leadership.html", "Leadership"],
  ["members", "members.html", "Members"]
];

export const header = (active, { solid = false, cta = ["training.html#start", "Join"] } = {}) => `
<header class="site-header${solid ? " always-solid" : ""}" data-header>
  <div class="shell header-inner">
    <a class="brand" href="index.html" aria-label="Red Deer Reavers home">
      <img src="assets/crest-96.webp" alt="" width="52" height="52">
      <span class="brand-word"><strong>Reavers</strong><small>Red Deer · Alberta</small></span>
    </a>
    <nav class="main-nav" aria-label="Primary">${NAV.map(([key, href, label, cls]) => `<a href="${href}"${cls ? ` class="${cls}"` : ""}${key === active ? ` aria-current="page"` : ""}>${label}</a>`).join("")}</nav>
    <div class="header-actions">
      <a class="btn btn-sm btn-donate header-donate" href="donate.html"${active === "donate" ? ` aria-current="page"` : ""}>${HEART}<span>Donate</span></a>
      <a class="btn btn-ember btn-sm header-cta" href="${cta[0]}">${cta[1]}</a>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu" data-menu-toggle><span class="menu-bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="sr-only">Menu</span></button>
    </div>
  </div>
  <nav class="menu-sheet" id="site-menu" aria-label="All pages" hidden data-menu>
    <div class="shell">
      <ul>${MENU.map(([key, href, label]) => `<li><a href="${href}"${key === active ? ` aria-current="page"` : ""}>${label}</a></li>`).join("")}</ul>
    </div>
  </nav>
</header>
`;

const DOCK = [
  ["home", "index.html", "Home", "keep"],
  ["team", "team.html", "Team", "shield"],
  ["join", "training.html#start", "Join", "swords"],
  ["events", "events.html", "Events", "banner"],
  ["community", "community.html", "Book", "horn"]
];

export const dock = active => `
<nav class="dock" aria-label="Mobile navigation">
${DOCK.map(([key, href, label, glyph]) => key === "join"
    ? `  <a class="dock-join" href="${href}"${active === "training" ? ` aria-current="page"` : ""}><span class="crest">${icon(glyph)}</span><span class="word">${label}</span></a>`
    : `  <a href="${href}"${key === active ? ` aria-current="page"` : ""}>${icon(glyph)}<span>${label}</span></a>`).join("\n")}
</nav>
`;

export const footer = () => `
<footer class="site-footer">
  <div class="per-pale" aria-hidden="true"></div>
  <div class="shell">
    <div class="footer-grid">
      <div>
        <div class="footer-brand">
          <img src="assets/crest-256.webp" alt="Red Deer Reavers crest" width="84" height="84" loading="lazy">
          <div><strong>Red Deer Reavers</strong><span>Central Alberta Buhurt</span></div>
        </div>
        <p class="footer-motto">Train together · Fight together</p>
        <a class="btn btn-ember btn-sm footer-donate" href="${DONATE_URL || "donate.html"}"${DONATE_URL ? ` target="_blank" rel="noopener"` : ""}>${icon("heart")} Donate now</a>
      </div>
      <div class="footer-cols">
        <div>
          <h2 class="footer-h">The Company</h2>
          <a href="team.html">Fighters &amp; crew</a>
          <a href="team.html#add-profile">Add your profile</a>
          <a href="training.html">Training</a>
          <a href="training.html#start">Join a practice</a>
          <a href="members.html">Members area</a>
          <a href="about.html">About the guild</a>
          <a href="leadership.html">Executive &amp; captains</a>
        </div>
        <div>
          <h2 class="footer-h">The Field</h2>
          <a href="events.html">Events</a>
          <a href="events.html#results">Results</a>
          <a href="community.html">Book the Reavers</a>
          <a href="sponsors.html">Sponsors</a>
          <a href="media.html">Media</a>
          <a href="store.html">Merch store</a>
          <a href="donate.html">Donate</a>
        </div>
        <div>
          <h2 class="footer-h">Follow</h2>
          <a href="social.html">${icon("horn")}All our channels</a>
          <a href="${SOCIAL.facebook}" target="_blank" rel="noopener">${icon("facebook")}Facebook</a>
          <a href="${SOCIAL.discord}" target="_blank" rel="noopener">${icon("discord")}Discord</a>
          <a href="${SOCIAL.instagram}" target="_blank" rel="noopener">${icon("instagram")}Instagram</a>
          <a href="${SOCIAL.tiktok}" target="_blank" rel="noopener">${icon("tiktok")}TikTok</a>
          <a href="${SOCIAL.youtube}" target="_blank" rel="noopener">${icon("youtube")}YouTube</a>
          <a href="mailto:info@reddeerreavers.com">${icon("quill")}Email</a>
        </div>
      </div>
    </div>
    <p class="footer-money">Sponsorships, donations and all money matters go through <a href="mailto:${EMAIL}">${EMAIL}</a>. Only our <a href="leadership.html">executive and captains</a> can ask for money on the club's behalf.</p>
    <div class="footer-base">
      <span>© <span data-year>2026</span> Red Deer Reavers Guild · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></span>
      <span class="powered">Fighter records kept on <a href="${BOS_SITE}/" target="_blank" rel="noopener">BuhurtOS</a></span>
    </div>
  </div>
</footer>
`;

export const scripts = (...extra) => `
<script src="team-data.js?v=${V}"></script>
<script src="buhurtos.js?v=${V}"></script>
<script src="site-content.js?v=${V}"></script>
<script src="app.js?v=${V}" defer></script>${extra.map(s => `\n${s}`).join("")}
</body>
</html>
`;

export const marquee = words => `
<div class="marquee">
  <div class="marquee-track" data-marquee aria-hidden="true">
    <div class="marquee-group">${words.map(w => `<span>${w}</span><i></i>`).join("")}</div>
  </div>
  <button class="motion-toggle" type="button" data-motion-toggle aria-pressed="false"><span class="sr-only">Pause animations</span><span aria-hidden="true" class="bars"></span></button>
</div>
`;

export const rule = `<div class="rule" aria-hidden="true"><i></i></div>`;
