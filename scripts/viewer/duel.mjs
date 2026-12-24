// A duel with no 3D in it: the scoring and round rules, a fight rolled from a seed, and what real duels teach about pace
// and scorelines. The fight simulator page (fight3d.src.js) plays what this makes; `node scripts/viewer/duel.test.mjs` checks it.
//
// The rules are Buhurt International's Duels rules and Duels regulations, version 26.4 (BuhurtOS keeps the official text
// in rules-library/buhurt-international). Section numbers below are theirs.

export const RULES_VERSION = "26.4";

const ZONE_2_1 = { head: 2, torso: 2, arms: 1, legs: 1, hands: 1 };

/** The four duel categories. `kit` is what each fighter carries (gear.json ids); both fighters always carry the same. */
export const CATEGORIES = {
  sword_shield: {
    name: "Sword and shield", kit: { right: "arming-sword", left: "heater-shield" }, format: "total",
    // 2.1.1: head and torso 2 points, legs, arms and hands 1.
    points: zone => ZONE_2_1[zone],
    scoring: "Head and body score 2 points. Arms, hands and legs score 1.",
    attempts: 26, zones: { head: 0.38, torso: 0.22, arms: 0.14, legs: 0.22, hands: 0.04 },
    stopped: { blocked: 0.55, parried: 0.1, missed: 0.2, glanced: 0.15 }
  },
  buckler: {
    name: "Sword and buckler", kit: { right: "arming-sword", left: "buckler" }, format: "rounds",
    // 2.1.2: every counted strike is 1 point.
    points: () => 1,
    scoring: "Every clean strike scores 1 point. First to 5 takes the round.",
    attempts: 24, zones: { head: 0.4, torso: 0.2, arms: 0.2, legs: 0.15, hands: 0.05 },
    stopped: { blocked: 0.35, parried: 0.3, missed: 0.25, glanced: 0.1 }
  },
  longsword: {
    name: "Longsword", kit: { right: "longsword", left: "" }, format: "total",
    // 2.1.4: two hands on the grip, head and torso 2, the rest 1; one hand on the grip, 1 anywhere.
    points: (zone, hands) => (hands === 1 ? 1 : ZONE_2_1[zone]),
    scoring: "With both hands on the grip, head and body score 2 and limbs 1. A one-handed strike scores 1.",
    attempts: 30, zones: { head: 0.4, torso: 0.25, arms: 0.17, legs: 0.12, hands: 0.06 }, oneHanded: 0.08,
    stopped: { parried: 0.5, missed: 0.3, glanced: 0.2 }
  },
  polearm: {
    name: "Polearm", kit: { right: "halberd", left: "" }, format: "total",
    // 2.1.3: hands score nothing, every other legal zone 1.
    points: zone => (zone === "hands" ? 0 : 1),
    scoring: "Every clean strike scores 1 point, except the hands, which score nothing.",
    attempts: 20, zones: { head: 0.4, torso: 0.3, arms: 0.12, legs: 0.13, hands: 0.05 },
    stopped: { parried: 0.4, missed: 0.35, glanced: 0.25 }
  }
};

/** 2.2: round lengths and what wins. Seconds. */
export const FORMAT = {
  // 2.2.2: two main rounds of a minute, 30 seconds between rounds, then 30-second rounds until one fighter leads by 2.
  total: { round: 60, extra: 30, rest: 30, lead: 2, mainRounds: 2 },
  // 2.2.1: a round goes to the first to 5 points, or to whoever leads at one minute. Two round wins take the match. No rest.
  rounds: { round: 60, rest: 0, cap: 5, wins: 2 }
};
/** Regulations 4.2: a reprimand gives the opponent 3 points (1 in sword and buckler). */
export const reprimandPoints = category => (category === "buckler" ? 1 : 3);

/** 1.2: where a strike never counts and earns a penalty instead. */
export const PROHIBITED = ["neck", "base of the skull", "back of the knee", "groin", "foot"];
// What the simulator's fighters can be reprimanded for. The regulations also list a fall and stepping out of the list
// ("fell", "stepped out", which describe() can already call); they join this list once the 3D fighters can show them.
const REPRIMANDS = ["dropped"];

/** A repeatable stream of numbers from 0 to 1 for a seed (mulberry32). */
export function rng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = r => Math.sqrt(-2 * Math.log(1 - r() || 1e-12)) * Math.cos(2 * Math.PI * r());
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (r, weights) => {
  let x = r() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [k, w] of Object.entries(weights)) { x -= w; if (x <= 0) return k; }
  return Object.keys(weights)[0];
};
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const spread = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / Math.max(1, a.length - 1)); };

// ---------- Learning from real duels ----------

/** What the simulator assumes about a category until real duels say otherwise. */
const ASSUMED = {
  sword_shield: { rate: 13, pace: 0.5, form: 0.5 },
  longsword: { rate: 20, pace: 0.3, form: 0.45 },
  polearm: { rate: 7.5, pace: 0.35, form: 0.55 },
  buckler: { rate: 6, pace: 0.25, form: 0.5, pull: 0.3 }
};

/**
 * The chance of each losing score (0 to 4) in a race to 5, when a fighter's edge is drawn with spread `form` and the fighter
 * who is behind is `pull` likelier (in log odds, per point behind) to score next.
 */
function raceShape(form, pull) {
  const out = [0, 0, 0, 0, 0];
  for (let i = 0; i < 31; i++) {
    const d = (i - 15) / 5, w = Math.exp(-d * d / 2);
    // p[a][b]: the chance of standing at a points to b.
    const p = Array.from({ length: 6 }, () => new Array(6).fill(0));
    p[0][0] = 1;
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
      const q = 1 / (1 + Math.exp(-(d * form - pull * (a - b))));
      p[a + 1][b] += p[a][b] * q; p[a][b + 1] += p[a][b] * (1 - q);
    }
    for (let k = 0; k < 5; k++) out[k] += w * (p[5][k] + p[k][5]);
  }
  const all = out.reduce((a, b) => a + b, 0);
  return out.map(v => v / all);
}

/**
 * Reads real duels (assets/models/fight/real-duels.json: per duel, each fighter's points round by round) and returns, per
 * category: `rate` the points a fighter scores in a minute, `pace` how much that swings from one duel to the next, `form`
 * how far apart two fighters usually are on the day (both as spreads of the natural log), and `duels` how many it learned
 * from. Each new duel scored moves these numbers, which is how the simulator keeps up with how people really fight.
 */
export function learn(data) {
  const out = {};
  for (const key of Object.keys(CATEGORIES)) {
    const base = { ...ASSUMED[key], duels: 0 };
    const duels = (data && data.duels && data.duels[key]) || [];
    if (CATEGORIES[key].format === "total") {
      const pace = [], gap = [], noise = [];
      for (const [a, b] of duels) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) continue;
        const minutes = a.reduce((m, _, i) => m + (i < 2 ? 1 : 0.5), 0), A = a.reduce((x, y) => x + y, 0), B = b.reduce((x, y) => x + y, 0);
        if (A + B < 4) continue;
        pace.push(Math.log((A + B) / 2 / minutes));
        gap.push(Math.log((A + 1) / (B + 1)));
        noise.push(1 / (A + 1) + 1 / (B + 1));
      }
      if (pace.length >= 8) {
        base.rate = Math.exp(mean(pace));
        base.pace = clamp(spread(pace), 0.15, 0.8);
        // Part of the gap between two scores is luck on the day; what is left is the fighters themselves.
        base.form = clamp(Math.sqrt(Math.max(0.04, mean(gap.map(g => g * g)) - mean(noise))), 0.2, 1);
        base.duels = pace.length;
      }
    } else {
      // Rounds won 5 to something: how many the loser got says how even the fighters were, and how much a fighter who is
      // behind tends to answer back (real rounds end 5 to 4 far more often than even luck would have it).
      const lost = [0, 0, 0, 0, 0];
      let rounds = 0, counted = 0;
      for (const [a, b] of duels) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) continue;
        let any = false;
        a.forEach((x, i) => { const hi = Math.max(x, b[i]), lo = Math.min(x, b[i]); if (hi === 5 && lo < 5) { lost[lo]++; rounds++; any = true; } });
        if (any) counted++;
      }
      if (rounds >= 20) {
        // The pair that makes the real rounds likeliest.
        let most = -Infinity;
        for (let f = 0.1; f <= 1.5; f += 0.1) for (let c = 0; c <= 1.2; c += 0.05) {
          const shape = raceShape(f, c), fit = shape.reduce((s, p, k) => s + lost[k] * Math.log(Math.max(p, 1e-9)), 0);
          if (fit > most) { most = fit; base.form = f; base.pull = c; }
        }
        base.duels = counted;
      }
    }
    out[key] = base;
  }
  return out;
}

// ---------- The fight ----------

/**
 * How much being bigger helps, as a shift in the natural log of the two fighters' scoring rates (plus favours the first
 * fighter). Reach counts most: 10 cm of height is worth about as much as being 60% heavier. Capped so size never decides it.
 */
export function sizeEdge(a, b) {
  const tall = ((a.height || 180) - (b.height || 180)) / 10 * 0.1;
  const heavy = Math.log((a.weight || 90) / (b.weight || 90)) * 0.2;
  return clamp(tall + heavy, -0.35, 0.35);
}

/**
 * Rolls one duel. `fighters` is two of { name, height (cm), weight (kg) }; `tuning` comes from learn(); `sizeMatters` lets
 * height and weight tilt the odds. Returns `events` in order (what the page plays and explains), `rounds` (each fighter's
 * points per round) and `result`. The same seed always gives the same fight.
 */
export function simulate({ category, fighters, seed = 1, tuning, sizeMatters = true }) {
  const cat = CATEGORIES[category];
  if (!cat) throw new Error(`Unknown duel category: ${category}`);
  const fmt = FORMAT[cat.format], tune = (tuning && tuning[category]) || ASSUMED[category], r = rng(seed);
  // The day: how busy this fight is, and who has the better of it. Nobody is favoured by name or corner.
  // Never busier, quieter or more one-sided than the real fights it learned from: one and a half times their spread
  // either way, which is about where the busiest real round sits.
  const pace = clamp(normal(r), -1.5, 1.5) * tune.pace;
  const edge = clamp(normal(r), -1.5, 1.5) * tune.form + (sizeMatters ? sizeEdge(fighters[0], fighters[1]) : 0);
  const worth = Object.entries(cat.zones).reduce((s, [z, w]) => s + w * cat.points(z, 2), 0) * (1 - (cat.oneHanded || 0)) + (cat.oneHanded || 0);
  const side = [0, 1].map(i => {
    const rate = tune.rate * Math.exp(pace + (i === 0 ? edge : -edge) / 2);
    let attempts = clamp(cat.attempts * Math.exp(pace * 0.5), 14, 44);
    let clean = rate / (attempts * worth);
    if (clean > 0.85) { attempts = Math.min(60, rate / (0.85 * worth)); clean = rate / (attempts * worth); }
    return { rate, gap: 60 / attempts, clean: clamp(clean, 0.04, 0.9), fouls: 0, cards: 0 };
  });
  const events = [], rounds = [[], []], total = [0, 0], wins = [0, 0];
  let out = null;
  const add = e => { events.push(e); return e; };

  const fightRound = (no, seconds, cap) => {
    const score = [0, 0];
    add({ type: "round", round: no, seconds, extra: cat.format === "total" && no > fmt.mainRounds });
    // Every strike lands at a moment of the round. A fighter's strikes come a beat or so apart; two strikes from opposite
    // sides never land in the same instant.
    const next = side.map(s => 0.9 + r() * s.gap);
    let last = -1, t = 0, ended = "time";
    // Something a marshal would reprimand (a dropped weapon) is rare.
    const slip = r() < 0.035 * seconds / 60 ? { t: 3 + r() * (seconds - 6), who: r() < 0.5 ? 0 : 1, why: REPRIMANDS[Math.floor(r() * REPRIMANDS.length)] } : null;
    let slipped = false;
    for (;;) {
      const by = next[0] <= next[1] ? 0 : 1, to = 1 - by;
      t = Math.max(next[by], last + 0.38);
      if (slip && !slipped && slip.t < t && slip.t < seconds) {
        slipped = true;
        const gain = reprimandPoints(category), give = cap ? Math.min(gain, cap - score[1 - slip.who]) : gain;
        score[1 - slip.who] += give;
        add({ type: "reprimand", round: no, t: slip.t, who: slip.who, why: slip.why, points: give, score: [...score] });
        if (cap && score[1 - slip.who] >= cap) { t = slip.t; ended = "cap"; break; }
        next[0] = Math.max(next[0], slip.t + 2.5); next[1] = Math.max(next[1], slip.t + 2.5);
        continue;
      }
      if (t >= seconds) { t = seconds; break; }
      last = t;
      next[by] = t + side[by].gap * (0.55 + r() * 0.9);
      const e = { type: "strike", round: no, t, by, hands: cat.oneHanded && r() < cat.oneHanded ? 1 : 2, zone: pick(r, cat.zones), flank: r() < 0.5 ? "near" : "far", points: 0 };
      const roll = r();
      if (roll < 0.0015) {
        // 1.2 and 4.2: a strike into a prohibited zone, or a thrust. It never counts. The first is a warning, the next a
        // yellow card, and a second yellow card is a red one.
        e.outcome = "foul";
        e.foul = r() < 0.25 ? "thrust" : PROHIBITED[Math.floor(r() * PROHIBITED.length)];
        side[by].fouls++;
        if (side[by].fouls > 1) { side[by].cards++; e.card = side[by].cards > 1 ? "red" : "yellow"; } else e.card = "warning";
      } else if (r() < side[by].clean * Math.exp(-(tune.pull || 0) * (score[by] - score[to]) / 2)) {
        e.outcome = "clean";
        e.points = cat.points(e.zone, e.hands);
        if (cap) e.points = Math.min(e.points, cap - score[by]);
        score[by] += e.points;
      } else e.outcome = pick(r, cat.stopped);
      e.score = [...score];
      add(e);
      if (e.card === "red") { out = by; ended = "red card"; break; }
      if (cap && score[by] >= cap) { ended = "cap"; break; }
    }
    rounds[0].push(score[0]); rounds[1].push(score[1]);
    total[0] += score[0]; total[1] += score[1];
    return add({ type: "end", round: no, t, why: ended, score: [...score], total: [...total] });
  };

  let no = 0;
  if (cat.format === "total") {
    for (;;) {
      no++;
      fightRound(no, no <= fmt.mainRounds ? fmt.round : fmt.extra);
      if (out !== null) break;
      const done = no >= fmt.mainRounds && Math.abs(total[0] - total[1]) >= fmt.lead;
      if (done || no >= 40) break;
      add({ type: "rest", after: no, seconds: fmt.rest, extra: no >= fmt.mainRounds, total: [...total] });
    }
  } else {
    for (;;) {
      no++;
      const end = fightRound(no, fmt.round, fmt.cap);
      if (out !== null) break;
      if (end.score[0] !== end.score[1]) wins[end.score[0] > end.score[1] ? 0 : 1]++;
      end.wins = [...wins];
      if (wins[0] >= fmt.wins || wins[1] >= fmt.wins || no >= 40) break;
    }
  }
  let result;
  if (out !== null) {
    // 2.3: the opponent of a disqualified fighter wins on a technical: 10-0 a round, or 5-0 over two rounds in sword and buckler.
    const winner = 1 - out, tech = cat.format === "total" ? [10 * fmt.mainRounds, 0] : [fmt.wins, 0];
    result = { winner, how: "technical", score: winner === 0 ? tech : [tech[1], tech[0]] };
  } else if (cat.format === "total") result = { winner: total[0] > total[1] ? 0 : 1, how: "points", score: [...total] };
  else result = { winner: wins[0] > wins[1] ? 0 : 1, how: "rounds", score: [...wins] };
  result.rounds = rounds; result.total = [...total];
  add({ type: "result", ...result });
  return { category, seed, events, rounds, result, day: { pace, edge, sides: side.map(s => ({ rate: s.rate, clean: s.clean, gap: s.gap })) } };
}

// ---------- Saying what happened ----------

const WHERE = { head: "the helmet", torso: "the body", arms: "the arm", legs: "the leg", hands: "the hand" };
const pts = n => (n === 1 ? "1 point" : `${n} points`);

/** One plain sentence for an event, with the reason a strike did or did not count. `names` is the two fighters' names. */
export function describe(e, names, category) {
  const cat = CATEGORIES[category];
  if (e.type === "round") return e.extra ? `Extra round: ${e.seconds} seconds.` : `Round ${e.round}. Fight!`;
  if (e.type === "rest") return e.extra ? `Less than 2 points apart at ${e.total[0]} to ${e.total[1]}: another 30-second round.` : `Rest: ${e.seconds} seconds.`;
  if (e.type === "reprimand") {
    const what = { dropped: "drops the weapon", fell: "goes down", "stepped out": "steps out of the list" }[e.why];
    return `${names[e.who]} ${what}: a reprimand, ${pts(e.points)} to ${names[1 - e.who]}.`;
  }
  if (e.type === "end") {
    if (e.why === "red card") return `Stop fight!`;
    const lead = e.why === "cap" ? `${names[e.score[0] > e.score[1] ? 0 : 1]} reaches 5.` : "Time!";
    return `${lead} Round ${e.round}: ${names[0]} ${e.score[0]}, ${names[1]} ${e.score[1]}.`;
  }
  if (e.type === "result") {
    if (e.how === "technical") return `${names[e.winner]} wins on a technical: ${names[1 - e.winner]} is disqualified.`;
    if (e.how === "rounds") return `${names[e.winner]} wins ${e.score[e.winner]} rounds to ${e.score[1 - e.winner]}.`;
    return `${names[e.winner]} wins ${e.score[e.winner]} to ${e.score[1 - e.winner]}.`;
  }
  if (e.type !== "strike") return "";
  const a = names[e.by], b = names[1 - e.by], shield = cat.kit.left === "buckler" ? "buckler" : "shield";
  if (e.outcome === "foul") {
    const what = e.foul === "thrust" ? `${a} thrusts: thrusts are not allowed.` : `${a} hits the ${e.foul}: a prohibited zone.`;
    const penalty = e.card === "red" ? "Second yellow card: red card." : e.card === "yellow" ? "Yellow card." : "No score, and a warning.";
    return `${what} ${penalty}`;
  }
  if (e.outcome === "clean") {
    if (e.points === 0) return `${a} strikes ${WHERE[e.zone]}: hands score nothing in polearm.`;
    const one = e.hands === 1 ? " with one hand on the grip" : "";
    return `${a} lands a clean strike on ${WHERE[e.zone]}${one}: ${pts(e.points)}.`;
  }
  if (e.outcome === "blocked") return `${b} takes it on the ${shield}: no score.`;
  if (e.outcome === "parried") return `${b} parries: no score.`;
  if (e.outcome === "missed") return `${a} falls short: no score.`;
  return `${a} only grazes ${WHERE[e.zone]}: not a clean strike, no score.`;
}
