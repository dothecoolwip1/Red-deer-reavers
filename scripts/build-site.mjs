import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { qrSvg } from "../app/src/lib/qr-svg.js";

const root = process.cwd();
const out = path.join(root, "_site");
const publicFiles = [
  "404.html","app.js","buhurtos.js","site-content.js","community.html",
  "events.html","fighter.html","fighter3d.html","fight3d.html","fighter.js","gallery.js","index.html","manifest.webmanifest",
  "media.html","social.html","store.html","styles.css","sw.js","team-data.js","team.html","training.html",
  "members.html","about.html","reavers-sw.js","members-t.html","members.webmanifest","programs.html","involved.html","steps.html","contact.html","resources.html","privacy.html","terms.html",
  "events.json","members.json","programs.json",
  "sponsors.html","sponsors.js","sponsors.css","donate.html","leadership.html","links.html",
  "_redirects","_headers"
];

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });

for (const file of publicFiles) {
  await fs.copyFile(path.join(root, file), path.join(out, file));
}
await fs.cp(path.join(root, "assets"), path.join(out, "assets"), { recursive: true });

const generatedGallery = path.join(out, "assets", "generated", "gallery");
const generatedQr = path.join(out, "assets", "generated", "qr");
await fs.mkdir(generatedGallery, { recursive: true });
await fs.mkdir(generatedQr, { recursive: true });
const generatedOg = path.join(out, "assets", "generated", "og");
await fs.mkdir(generatedOg, { recursive: true });

const galleryDir = path.join(root, "assets", "gallery");
const galleryFiles = (await fs.readdir(galleryDir))
  .filter(name => /^image \(\d+\)\.jpg$/i.test(name))
  .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));

const widths = [360, 720, 1200, 1600];
const manifest = [];
// Alt text, photo credit and display order for each gallery photo (assets/gallery/photos.json).
const photoInfo = JSON.parse(await fs.readFile(path.join(galleryDir, "photos.json"), "utf8")).photos;
const infoFor = number => photoInfo.find(photo => photo.n === number);
const orderOf = number => { const i = photoInfo.findIndex(photo => photo.n === number); return i === -1 ? Infinity : i; };

for (const filename of galleryFiles) {
  const number = Number(filename.match(/\d+/)?.[0]);
  const source = path.join(galleryDir, filename);
  const metadata = await sharp(source).metadata();
  if (!metadata.width || !metadata.height) continue;

  const derivatives = {};
  for (const width of widths) {
    const actualWidth = Math.min(width, metadata.width);
    const actualHeight = Math.round(metadata.height * actualWidth / metadata.width);
    const outputName = `image-${String(number).padStart(2, "0")}-${width}.webp`;
    await sharp(source)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: width >= 1200 ? 80 : 76, effort: 5 })
      .toFile(path.join(generatedGallery, outputName));
    derivatives[width] = {
      src: `assets/generated/gallery/${outputName}`,
      width: actualWidth,
      height: actualHeight
    };
  }

  // Link-preview image (Facebook, Instagram DMs, Discord, iMessage, Google): 1200x630 JPG, the size and format every app accepts.
  await sharp(source)
    .rotate()
    .resize({ width: 1200, height: 630, fit: "cover", position: sharp.strategy.attention })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(path.join(generatedOg, `image-${String(number).padStart(2, "0")}.jpg`));

  manifest.push({
    index: number,
    alt: infoFor(number)?.alt || `Red Deer Reavers photo ${number}`,
    ...(infoFor(number)?.credit ? { credit: infoFor(number).credit } : {}),
    original: `assets/gallery/${filename}`,
    width: metadata.width,
    height: metadata.height,
    derivatives
  });
}

manifest.sort((a, b) => orderOf(a.index) - orderOf(b.index) || a.index - b.index);
await fs.writeFile(
  path.join(generatedGallery, "manifest.json"),
  JSON.stringify(manifest, null, 2)
);

const siteUrl = (process.env.SITE_URL || "https://reddeerreavers.com/").replace(/\/+$/, "") + "/";
const qrTargets = {
  home: siteUrl,
  join: new URL("training.html#start", siteUrl).href,
  community: new URL("community.html#book", siteUrl).href,
  events: new URL("events.html", siteUrl).href,
  // The one code for banners, flyers and bios: the links page (scripts/pages/links.page.mjs) leads to every channel.
  links: new URL("links", siteUrl).href
};

// The club crest sits in a white badge in the middle of each code. Error correction level H keeps them scannable
// (up to 30% may be hidden; the badge covers about 6%). Drawn by app/src/lib/qr-svg.js, shared with the app's QR codes page.
const qrLogo = `data:image/png;base64,${(await fs.readFile(path.join(root, "app", "src", "assets", "qr-logo.png"))).toString("base64")}`;
for (const [name, url] of Object.entries(qrTargets)) {
  await fs.writeFile(path.join(generatedQr, `${name}.svg`), qrSvg(url, { logo: qrLogo }));
}
await fs.writeFile(path.join(generatedQr, "links.json"), JSON.stringify(qrTargets, null, 2));

const htmlFiles = publicFiles.filter(file => file.endsWith(".html"));
for (const file of htmlFiles) {
  const target = path.join(out, file);
  let html = await fs.readFile(target, "utf8");
  html = html.replace(
    /<img([^>]*?)src="assets\/gallery\/image \((\d+)\)\.jpg"([^>]*)>/g,
    (match, before, rawNumber, after) => {
      if (/\ssrcset=/.test(match)) return match;
      const number = String(Number(rawNumber)).padStart(2, "0");
      const srcset = widths.map(width => `assets/generated/gallery/image-${number}-${width}.webp ${width}w`).join(", ");
      return `<img${before}src="assets/gallery/image (${Number(rawNumber)}).jpg" srcset="${srcset}" sizes="(max-width: 759px) 100vw, 1180px"${after}>`;
    }
  );
  await fs.writeFile(target, html);
}

// robots.txt and sitemap.xml. The sitemap lists every page that has a canonical address and is not marked noindex,
// so a new page shows up as soon as its scripts/pages source passes a `path` to head().
const sitemapUrls = [];
for (const file of htmlFiles.sort()) {
  const html = await fs.readFile(path.join(out, file), "utf8");
  if (/<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="(https:\/\/[^"]+)"/)?.[1];
  if (canonical) sitemapUrls.push(canonical);
}
await fs.writeFile(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(url => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`);
await fs.writeFile(path.join(out, "robots.txt"), `User-agent: *
Allow: /
Disallow: /app/
Disallow: /members-t

Sitemap: ${siteUrl}sitemap.xml
`);

const fontFiles = [
  ["@fontsource-variable/grenze-gotisch", "grenze-gotisch-latin-wght-normal.woff2"],
  ["@fontsource-variable/cinzel", "cinzel-latin-wght-normal.woff2"],
  ...["400-normal", "400-italic", "500-normal", "700-normal", "800-normal"].map(w => ["@fontsource/alegreya-sans", `alegreya-sans-latin-${w}.woff2`])
];
const vendorCopies = [
  ...fontFiles.map(([pkg, file]) => [`node_modules/${pkg}/files/${file}`, `vendor/fonts/${file}`]),
  ["node_modules/@fontsource-variable/grenze-gotisch/LICENSE", "vendor/fonts/LICENSE-grenze-gotisch.txt"],
  ["node_modules/@fontsource-variable/cinzel/LICENSE", "vendor/fonts/LICENSE-cinzel.txt"],
  ["node_modules/@fontsource/alegreya-sans/LICENSE", "vendor/fonts/LICENSE-alegreya-sans.txt"],
  ["node_modules/photoswipe/dist", "vendor/photoswipe"],
  ["node_modules/add-to-calendar-button/dist", "vendor/add-to-calendar-button/dist"]
];
for (const [from, to] of vendorCopies) {
  const source = path.join(root, from);
  const target = path.join(out, to);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const stat = await fs.stat(source);
  if (stat.isDirectory()) await fs.cp(source, target, { recursive: true });
  else await fs.copyFile(source, target);
}

// The Reavers app (app/), built by `npm run build:app`, is served at /app/ and at app.reddeerreavers.com (vercel.json).
const appDist = path.join(root, "app", "dist");
try {
  await fs.access(path.join(appDist, "index.html"));
  await fs.cp(appDist, path.join(out, "app"), { recursive: true });
} catch {
  console.warn("Reavers app not built (run npm run build:app); /app/ is left out of this build.");
}

console.log(`Built Reavers site: ${manifest.length} gallery images optimized, ${Object.keys(qrTargets).length} QR codes generated, ${sitemapUrls.length} pages in sitemap.xml.`);
