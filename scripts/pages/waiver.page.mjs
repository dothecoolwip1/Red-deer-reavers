import { head, header, footer, dock, scripts, icon } from "./partials.mjs";

// reddeerreavers.com/waiver: the short address for the club waiver (for QR codes, Discord and event pages). The waiver itself
// is the open page in the Reavers app (app/#/waiver), which anyone can sign without an account, so this page forwards there
// straight away and keeps a button for browsers without JavaScript. ?kiosk=1 is passed along (door-tablet mode).
const APP_WAIVER = "/app/#/waiver";

export const file = "waiver.html";
export default () => `${head({
  title: "Sign the waiver | Red Deer Reavers",
  description: "Sign the Red Deer Reavers waiver online before you fight, try a practice, volunteer or watch. No account needed; a parent or guardian signs for anyone under 18.",
  page: "waiver",
  path: "/waiver",
  extra: `
  <script>(function(l){var k=/[?&]kiosk=1/.test(l.search)?"?kiosk=1":"";l.replace("${APP_WAIVER}"+k)})(location)</script>
  <style>.waiver-forward{padding:calc(var(--header-h) + 64px) 0 72px}.waiver-forward .shell{max-width:720px}.waiver-forward h1{font-family:var(--font-display);font-size:clamp(2.6rem,9vw,4.2rem);line-height:.95;margin:0 0 14px;color:var(--bone)}.waiver-forward p{color:var(--bone-dim);line-height:1.6}</style>`
})}${header("", { solid: true })}
<main id="content" class="waiver-forward">
  <div class="shell">
    <p class="eyebrow">Before you step on the field</p>
    <h1>Sign the waiver</h1>
    <p class="lede">Everyone who fights, tries a practice, marshals, volunteers or watches from the side signs the club waiver once a year. It takes about five minutes on your phone and you don't need an account. A parent or legal guardian signs for anyone under 18.</p>
    <p><a class="btn btn-ember" href="${APP_WAIVER}">${icon("quill")} Open the waiver</a></p>
    <p class="muted">Rather sign on paper, or have a question? Ask a coach at practice or email <a href="mailto:info@reddeerreavers.com">info@reddeerreavers.com</a>.</p>
  </div>
</main>
${footer()}${dock("")}${scripts()}`;
