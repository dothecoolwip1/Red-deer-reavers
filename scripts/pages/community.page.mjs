import { head, header, footer, dock, scripts, photo, icon, socialLinks, moneyNotice } from "./partials.mjs";

/*
 * Book the Reavers: birthdays, schools, community events.
 *
 * PLACEHOLDERS: prices, packages, age rules, travel area and notice time are not decided yet.
 * Every spot still waiting on a decision uses tbd() below, which shows a small "To be confirmed"
 * tag on the page. Search this file for "tbd(" to find them all, replace the text, and drop the tag.
 */
const tbd = (text = "To be confirmed") => `<span class="tbd" title="Still being decided">${text}</span>`;

const faq = [
  ["Is it real fighting?",
    "Yes. It is full-contact armoured combat with steel weapons that have blunt edges and rounded tips, the same sport we compete in. At a demo the fighters keep it controlled, explain what is happening, and stop the moment anything looks off."],
  ["Is it safe for kids to watch?",
    "Yes. The audience stays behind a rope or a clear line we set up before anyone suits up, with a Reaver watching the edge the whole time. It is loud, and kids love that part."],
  ["Can guests try on the armour?",
    `Yes, that is usually the favourite part. Guests can try a helmet, gauntlets and a weapon with one of us right beside them. Nobody fights in borrowed armour. Age and size limits: ${tbd()}`],
  ["How much does it cost?",
    `${tbd("Prices are still being set.")} Send an inquiry and we will give you a quote. Schools, charities and fundraisers can ask about a reduced rate or a donation instead.`],
  ["How much space do you need?",
    `For demo fights, a flat open area of about ${tbd("[size]")} with no posts, tables or low ceiling in the way. Grass, gym floors and arenas all work. A visit without fights fits in a classroom.`],
  ["Can you do it indoors?",
    "Yes, gyms, halls and arenas work well. Tell us about the room in your inquiry so we can check the ceiling height and the floor."],
  ["How far will you travel?",
    `We are based in Red Deer and go anywhere in Central Alberta. Further than ${tbd("[distance]")} may add a travel cost.`],
  ["How much notice do you need?",
    `As much as you can give. ${tbd("[weeks]")} is best, since we need enough fighters free that day. Short notice is worth asking about anyway.`],
  ["How long is a visit?",
    `Most visits run ${tbd("[length]")}, plus time for us to set up and pack up. We can fit around your schedule, like a class period or a party.`],
  ["What do we need to have ready?",
    "A place to park close to the space, somewhere to change into armour, and water for the fighters. That is about it."],
  ["What if the weather is bad?",
    `If it is outside and the weather turns, we will work it out with you: move indoors, shorten the fights, or pick another day. Our cancellation policy: ${tbd()}`]
];

export const file = "community.html";
export default () => `${head({
  title: "Book the Reavers for Birthdays, Schools & Events | Red Deer Reavers",
  description: "Bring armoured knights to your birthday party, school or community event in Central Alberta. Demo fights, try-on armour, questions and photos with the Red Deer Reavers.",
  page: "community",
  path: "/community",
  ogImage: 18
})}${header("community", { cta: ["#book", "Book us"] })}
<main id="content">
  <section class="page-hero">
    <div class="hero-media" aria-hidden="true">${photo(18, "", { eager: true, pos: "50% 35%" })}</div>
    <div class="shell hero-content">
      <p class="eyebrow">Birthdays · Schools · Community events</p>
      <h1>Book the Reavers</h1>
      <p class="lede">Real knights in real armour, at your party, school or event. We bring the steel, fight a few rounds, let your guests try on a helmet, and answer every question.</p>
      <div class="btn-row" style="margin-top:22px">
        <a class="btn btn-ember" href="#book">${icon("horn")} Ask about a date</a>
        <a class="btn" href="#visit">What a visit looks like</a>
      </div>
    </div>
  </section>

  <section class="section parchment" id="events-we-do" aria-labelledby="fit-title">
    <div class="shell">
      <div class="section-head center">
        <p class="eyebrow">Events we do</p>
        <h2 id="fit-title">Where you can find us</h2>
        <p class="lede">If there is room to swing a sword, we can probably make it work. Here is what people book us for.</p>
      </div>
      <div class="fit-grid">
        <article data-reveal><strong>Birthday parties</strong><span>Knights show up, fight a round or two, and the birthday kid gets the first go in the helmet.</span></article>
        <article data-reveal data-delay="1"><strong>Schools</strong><span>Assemblies, class visits and fun days. Works well alongside medieval history units and phys ed.</span></article>
        <article data-reveal data-delay="2"><strong>Homeschool groups</strong><span>A hands-on session with armour up close and plenty of time for questions.</span></article>
        <article data-reveal><strong>Festivals &amp; fairs</strong><span>Scheduled demo fights through the day, with someone on the rail explaining what the crowd is watching.</span></article>
        <article data-reveal data-delay="1"><strong>Markets &amp; community days</strong><span>An armour display, photos with the knights and short demos where there is space.</span></article>
        <article data-reveal data-delay="2"><strong>Private &amp; work events</strong><span>Staff parties, team days, fundraisers and grand openings. <a href="sponsors.html">Local businesses can also sponsor us</a>.</span></article>
      </div>
    </div>
  </section>

  <section class="section" id="visit" aria-labelledby="visit-title">
    <div class="shell">
      <div class="section-head split">
        <div><p class="eyebrow">What a visit looks like</p><h2 id="visit-title">What we bring</h2></div>
        <p class="lede">Pick the parts you want. Most visits are a mix of all four, sized to your crowd and your space.</p>
      </div>
      <div class="option-grid">
        <article class="plate option featured rivets" data-reveal><span class="numeral">I</span><div><p class="label">The main event</p><h3>Demo fights</h3><p>Fighters in full steel armour go at it for real: one-on-one duels and, with enough of us there, group fights. One of us calls the action so everyone knows what they are seeing.</p></div></article>
        <article class="plate option" data-reveal data-delay="1"><span class="numeral">II</span><div><p class="label">Hands on</p><h3>Try on the armour</h3><p>Guests put on a real helmet and gauntlets and hold a weapon, with a Reaver right there helping. It is heavier than people expect.</p></div></article>
        <article class="plate option" data-reveal data-delay="2"><span class="numeral">III</span><div><p class="label">Up close</p><h3>Armour show-and-tell</h3><p>We lay out the kit piece by piece: what it is made of, what it weighs, what it costs and how long it takes to put on.</p></div></article>
        <article class="plate option" data-reveal data-delay="3"><span class="numeral">IV</span><div><p class="label">Meet the knights</p><h3>Questions &amp; photos</h3><p>Ask us anything, then line up for photos with the fighters in armour. Good for a small space or a younger crowd.</p></div></article>
      </div>

      <h3 class="visit-sub">A typical visit</h3>
      <ol class="visit-timeline">
        <li data-reveal><span class="visit-time">Before</span><div><strong>We arrive and set up</strong><p>About ${tbd("[time]")} ahead. We mark out the fighting area and the fighters suit up out of sight.</p></div></li>
        <li data-reveal data-delay="1"><span class="visit-time">Start</span><div><strong>The knights walk out</strong><p>A quick hello, then we show the armour and the weapons and explain the rules.</p></div></li>
        <li data-reveal data-delay="2"><span class="visit-time">Middle</span><div><strong>Demo fights</strong><p>A few rounds of real fighting with a running explanation. Loud, fast and over before anyone gets bored.</p></div></li>
        <li data-reveal data-delay="3"><span class="visit-time">After</span><div><strong>Try-on, questions and photos</strong><p>Guests try on a helmet and gauntlets, ask questions and get their pictures taken with the knights.</p></div></li>
      </ol>
      <p class="muted visit-note">Visit length: ${tbd()}. Number of fighters: depends on who is free that day.</p>
    </div>
  </section>

  <section class="section-tight" aria-label="Reavers at community events">
    <div class="shell photo-band">
      <figure data-reveal>${photo(28, "Fighters cooling off at the rail between bouts, one holding a fan up to a teammate's visor", { sizes: "(max-width: 759px) 66vw, 800px" })}</figure>
      <figure data-reveal data-delay="1">${photo(4, "A Reaver talking with the crowd at the rail", { sizes: "(max-width: 759px) 33vw, 400px" })}</figure>
      <figure data-reveal data-delay="2">${photo(3, "Fighters in the list at an outdoor event", { sizes: "(max-width: 759px) 33vw, 400px" })}</figure>
    </div>
  </section>

  <section class="section" id="pricing" aria-labelledby="pricing-title">
    <div class="shell">
      <div class="section-head center">
        <p class="eyebrow">Packages &amp; pricing</p>
        <h2 id="pricing-title">What it costs</h2>
        <p class="lede">We are still setting our prices. Send an inquiry and we will quote your event. Money from bookings goes back into the club.</p>
      </div>
      <div class="package-grid">
        <article class="plate package" data-reveal>
          <p class="label">Small</p><h3>Meet the knights</h3>
          <p class="package-price">${tbd()}</p>
          <ul><li>Armour show-and-tell</li><li>Try-on armour</li><li>Questions &amp; photos</li><li>Good for classrooms and young kids</li></ul>
        </article>
        <article class="plate package featured" data-reveal data-delay="1">
          <p class="label">Most asked for</p><h3>Party &amp; school visit</h3>
          <p class="package-price">${tbd()}</p>
          <ul><li>Demo fights</li><li>Try-on armour</li><li>Questions &amp; photos</li><li>Good for birthdays and school days</li></ul>
        </article>
        <article class="plate package" data-reveal data-delay="2">
          <p class="label">Large</p><h3>Event appearance</h3>
          <p class="package-price">${tbd()}</p>
          <ul><li>Several rounds of demo fights through the day</li><li>Armour display</li><li>Photos with the knights</li><li>Good for festivals, fairs and markets</li></ul>
        </article>
      </div>
      <p class="muted center-note">Package names and what is in each one: ${tbd()}</p>
    </div>
  </section>

  <section class="section parchment" aria-labelledby="process-title">
    <div class="shell">
      <div class="section-head center">
        <p class="eyebrow">How booking works</p>
        <h2 id="process-title">Three steps</h2>
        <p class="lede">Sending an inquiry does not lock you in. It just gets the conversation going.</p>
      </div>
      <div class="steps">
        <article class="step" data-reveal><span class="step-num">I</span><div><h3>Tell us about it</h3><p>The date if you have one, where it is, who is coming and what kind of event it is.</p></div></article>
        <article class="step" data-reveal data-delay="1"><span class="step-num">II</span><div><h3>We check the team</h3><p>We see who is free, then come back to you with what we can do and a price.</p></div></article>
        <article class="step" data-reveal data-delay="2"><span class="step-num">III</span><div><h3>Lock it in</h3><p>We agree on timing, space, safety and cost before the day, so nobody is surprised. Deposit: ${tbd()}</p></div></article>
      </div>
    </div>
  </section>

  <section class="section" id="faq" aria-labelledby="faq-title">
    <div class="shell faq-shell">
      <div class="section-head center">
        <p class="eyebrow">Questions</p>
        <h2 id="faq-title">FAQ</h2>
      </div>
      <div class="faq">
        ${faq.map(([q, a]) => `<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="section-tight" aria-label="Money matters">
    <div class="shell">
      ${moneyNotice()}
    </div>
  </section>

  <section class="call" id="book" style="text-align:left" aria-labelledby="book-title">
    <div class="call-media" aria-hidden="true">${photo(25, "", { sizes: "100vw" })}</div>
    <div class="shell book-grid">
      <div>
        <p class="eyebrow">Book · Partner · Ask</p>
        <h2 id="book-title">Ask about a date</h2>
        <p class="lede" style="margin:0 0 18px">You do not need everything figured out. Send what you know and we will get back to you.</p>
        <div class="chip-row"><span class="chip">Central Alberta</span><span class="chip">Birthdays</span><span class="chip">Schools</span><span class="chip">Community events</span></div>
        <p class="book-reach">Or reach us at <a href="mailto:info@reddeerreavers.com">info@reddeerreavers.com</a>, or message us on:</p>
        ${socialLinks()}
      </div>
      <form class="plate form" data-community-form>
        <div class="form-row">
          <label>Your name<input type="text" name="name" autocomplete="name" required maxlength="120"></label>
          <label>School or organization, optional<input type="text" name="organization" autocomplete="organization" maxlength="180"></label>
        </div>
        <label>Best contact<input name="contact" autocomplete="email" placeholder="Email or phone" required maxlength="240"></label>
        <div class="form-row">
          <label>What kind of event?
            <select name="event_type">
              <option value="birthday">Birthday party</option>
              <option value="school">School</option>
              <option value="homeschool">Homeschool group</option>
              <option value="festival">Festival / fair</option>
              <option value="market">Market / community day</option>
              <option value="community_event" selected>Community event</option>
              <option value="private_event">Private or work event</option>
              <option value="sponsor">Sponsorship / partnership</option>
              <option value="other">Something else</option>
            </select>
          </label>
          <label>Date, if known<input type="date" name="event_date"></label>
        </div>
        <div class="form-row">
          <label>Start time, if known<input type="time" name="start_time"></label>
          <label>Indoors or outdoors?
            <select name="setting">
              <option value="">Not sure yet</option>
              <option value="Indoors">Indoors</option>
              <option value="Outdoors">Outdoors</option>
              <option value="Either">Could be either</option>
            </select>
          </label>
        </div>
        <div class="form-row">
          <label>Location<input name="location" placeholder="City, venue or address" maxlength="240"></label>
          <label>How many people?<input type="number" name="audience_size" min="1" max="100000" inputmode="numeric" placeholder="Approx."></label>
        </div>
        <label>Ages of the guests<input name="ages" placeholder="e.g. kids 8 to 10, or all ages" maxlength="120"></label>
        <fieldset class="form-checks">
          <legend>What would you like?</legend>
          <label><input type="checkbox" name="wants" value="Demo fights"> Demo fights</label>
          <label><input type="checkbox" name="wants" value="Try on armour"> Try on armour</label>
          <label><input type="checkbox" name="wants" value="Armour show-and-tell"> Armour show-and-tell</label>
          <label><input type="checkbox" name="wants" value="Questions and photos"> Questions &amp; photos</label>
          <label><input type="checkbox" name="wants" value="Not sure yet"> Not sure yet</label>
        </fieldset>
        <label>Anything else?<textarea name="details" rows="4" maxlength="2500" placeholder="What is the occasion, what is the space like, and anything else we should know."></textarea></label>
        <label class="website-trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <button class="btn btn-ember btn-block" type="submit">Send inquiry</button>
        <p class="form-status" data-community-form-status aria-live="polite">Your message goes straight to the club organizers.</p>
      </form>
    </div>
  </section>
</main>
${footer()}${dock("community")}${scripts()}`;
