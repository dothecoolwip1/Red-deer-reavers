// Checks the duel engine against the rules it claims to follow and against the real duels it learns from.
// Run: node scripts/viewer/duel.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATEGORIES, FORMAT, describe, learn, reprimandPoints, simulate, sizeEdge } from "./duel.mjs";

const data = JSON.parse(fs.readFileSync(new URL("../../assets/models/fight/real-duels.json", import.meta.url), "utf8"));
const tuning = learn(data);
const same = [{ name: "A", height: 180, weight: 90 }, { name: "B", height: 180, weight: 90 }];
const N = 3000;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// The scoring table, straight from Duels rules 2.1.
assert.deepEqual(["head", "torso", "arms", "legs", "hands"].map(z => CATEGORIES.sword_shield.points(z, 2)), [2, 2, 1, 1, 1]);
assert.deepEqual(["head", "torso", "arms", "legs", "hands"].map(z => CATEGORIES.buckler.points(z, 2)), [1, 1, 1, 1, 1]);
assert.deepEqual(["head", "torso", "arms", "legs", "hands"].map(z => CATEGORIES.polearm.points(z, 2)), [1, 1, 1, 1, 0]);
assert.deepEqual(["head", "torso", "arms", "legs", "hands"].map(z => CATEGORIES.longsword.points(z, 2)), [2, 2, 1, 1, 1]);
assert.deepEqual(["head", "torso", "arms", "legs", "hands"].map(z => CATEGORIES.longsword.points(z, 1)), [1, 1, 1, 1, 1]);
assert.equal(reprimandPoints("buckler"), 1);
assert.equal(reprimandPoints("polearm"), 3);

for (const category of Object.keys(CATEGORIES)) {
  const cat = CATEGORIES[category], fmt = FORMAT[cat.format];
  const stats = { wins: [0, 0], rate: [], margin: [], extra: 0, rounds: [], technical: 0, fouls: 0, reprimands: 0, strikes: 0, clean: 0, seconds: 0, lost: [0, 0, 0, 0, 0] };
  for (let seed = 1; seed <= N; seed++) {
    const fight = simulate({ category, fighters: same, seed, tuning });
    const again = simulate({ category, fighters: same, seed, tuning });
    assert.deepEqual(fight.events, again.events, "the same seed gives the same fight");
    const { events, result, rounds } = fight;
    assert.equal(events.at(-1).type, "result");
    let round = null, score = [0, 0], lastT = -1, lastBy = null;
    const sums = [0, 0];
    for (const e of events) {
      if (e.type === "round") {
        round = e; score = [0, 0]; lastT = -1; lastBy = null;
        if (cat.format === "total") assert.equal(e.seconds, e.round <= 2 ? 60 : 30, "two main rounds of a minute, then 30-second rounds");
        else assert.equal(e.seconds, 60);
      } else if (e.type === "strike") {
        stats.strikes++;
        assert.ok(e.t > lastT && e.t < round.seconds, "strikes come in order inside the round");
        if (lastBy !== null && lastBy !== e.by) assert.ok(e.t - lastT >= 0.379, "two strikes from opposite sides never land together");
        lastT = e.t; lastBy = e.by;
        if (e.outcome === "clean") {
          stats.clean++;
          const full = cat.points(e.zone, e.hands);
          assert.ok(e.points === full || (fmt.cap && e.points === Math.min(full, fmt.cap - score[e.by])), "a clean strike scores what the rules say");
        } else assert.equal(e.points, 0, "only a clean strike scores");
        if (e.outcome === "foul") { stats.fouls++; assert.ok(["warning", "yellow", "red"].includes(e.card)); }
        score[e.by] += e.points;
        assert.deepEqual(e.score, score);
        if (fmt.cap) assert.ok(score[0] <= fmt.cap && score[1] <= fmt.cap, "a sword and buckler round stops at 5");
      } else if (e.type === "reprimand") {
        stats.reprimands++;
        score[1 - e.who] += e.points;
        assert.ok(e.points <= reprimandPoints(category));
        assert.deepEqual(e.score, score);
      } else if (e.type === "end") {
        assert.deepEqual(e.score, score);
        sums[0] += score[0]; sums[1] += score[1];
        stats.seconds += e.t;
        if (fmt.cap && e.why === "cap") { assert.equal(Math.max(...score), fmt.cap); stats.lost[Math.min(...score)]++; }
        if (e.why === "time") assert.equal(e.t, round.seconds);
      }
      assert.ok(describe(e, ["A", "B"], category).length > 0, `every event can be told: ${e.type}`);
    }
    assert.deepEqual(result.total, sums);
    assert.deepEqual(rounds.map(x => x.reduce((a, b) => a + b, 0)), sums);
    if (result.how === "technical") stats.technical++;
    else if (cat.format === "total") {
      assert.ok(rounds[0].length >= 2, "at least the two main rounds");
      assert.ok(Math.abs(sums[0] - sums[1]) >= 2, "the winner leads by at least 2");
      assert.equal(result.winner, sums[0] > sums[1] ? 0 : 1);
      // No extra round is fought once the lead is 2 or more after the main rounds.
      for (let k = 2; k < rounds[0].length; k++) {
        const a = rounds[0].slice(0, k).reduce((x, y) => x + y, 0), b = rounds[1].slice(0, k).reduce((x, y) => x + y, 0);
        assert.ok(Math.abs(a - b) < 2, "an extra round is only fought while the fighters are less than 2 apart");
      }
      if (rounds[0].length > 2) stats.extra++;
      const minutes = rounds[0].reduce((m, _, i) => m + (i < 2 ? 1 : 0.5), 0);
      stats.rate.push(sums[0] / minutes, sums[1] / minutes);
      stats.margin.push(Math.abs(sums[0] - sums[1]));
    } else {
      let w = [0, 0];
      rounds[0].forEach((a, i) => { if (a !== rounds[1][i]) w[a > rounds[1][i] ? 0 : 1]++; });
      assert.deepEqual(result.score, w);
      assert.equal(Math.max(...w), 2, "two round wins take a sword and buckler match");
      stats.rounds.push(rounds[0].length);
    }
    stats.wins[result.winner]++;
  }
  // Nobody is favoured: with two fighters the same size each corner wins about half.
  const share = stats.wins[0] / N;
  assert.ok(Math.abs(share - 0.5) < 0.035, `${category}: first corner wins ${(share * 100).toFixed(1)}%`);
  const real = data.duels[category];
  let line = `${cat.name}: learned from ${tuning[category].duels} real duels; first corner wins ${(share * 100).toFixed(1)}%; ` +
    `${(stats.strikes / N).toFixed(0)} strikes a fight, ${(100 * stats.clean / stats.strikes).toFixed(0)}% clean; ` +
    `fouls in ${(100 * stats.fouls / N).toFixed(0)}% of fights, reprimands in ${(100 * stats.reprimands / N).toFixed(0)}%, technical wins ${(100 * stats.technical / N).toFixed(1)}%`;
  if (cat.format === "total") {
    const rr = [], rm = [];
    let rx = 0;
    for (const [a, b] of real) { const minutes = a.reduce((m, _, i) => m + (i < 2 ? 1 : 0.5), 0), A = a.reduce((x, y) => x + y, 0), B = b.reduce((x, y) => x + y, 0); rr.push(A / minutes, B / minutes); rm.push(Math.abs(A - B)); if (a.length > 2) rx++; }
    line += `\n  points a fighter a minute: simulated ${mean(stats.rate).toFixed(1)}, real ${mean(rr).toFixed(1)}; winning margin: simulated ${mean(stats.margin).toFixed(1)}, real ${mean(rm).toFixed(1)}; ` +
      `extra rounds: simulated ${(100 * stats.extra / N).toFixed(0)}%, real ${(100 * rx / real.length).toFixed(0)}%`;
    assert.ok(Math.abs(mean(stats.rate) / mean(rr) - 1) < 0.2, `${category}: simulated pace within 20% of the real one`);
    assert.ok(Math.abs(mean(stats.margin) / mean(rm) - 1) < 0.35, `${category}: simulated margins within 35% of the real ones`);
  } else {
    const lost = [0, 0, 0, 0, 0]; let n = 0;
    for (const [a, b] of real) a.forEach((x, i) => { const hi = Math.max(x, b[i]), lo = Math.min(x, b[i]); if (hi === 5 && lo < 5) { lost[lo]++; n++; } });
    const all = stats.lost.reduce((x, y) => x + y, 0);
    line += `\n  loser's points in a round won 5 to something (0,1,2,3,4): simulated ${stats.lost.map(v => (100 * v / all).toFixed(0)).join(" ")}%, real ${lost.map(v => (100 * v / n).toFixed(0)).join(" ")}%; ` +
      `rounds a match: simulated ${mean(stats.rounds).toFixed(2)}; a round lasts ${(stats.seconds / stats.rounds.reduce((x, y) => x + y, 0)).toFixed(0)} s`;
  }
  console.log(line);
}

// Size: a small edge when it is switched on, none when it is off.
const big = [{ name: "A", height: 195, weight: 110 }, { name: "B", height: 170, weight: 75 }];
assert.ok(sizeEdge(big[0], big[1]) > 0 && sizeEdge(big[0], big[1]) <= 0.35);
assert.equal(sizeEdge(same[0], same[1]), 0);
for (const sizeMatters of [true, false]) {
  let w = 0;
  for (let seed = 1; seed <= N; seed++) if (simulate({ category: "longsword", fighters: big, seed, tuning, sizeMatters }).result.winner === 0) w++;
  console.log(`Longsword, 195 cm and 110 kg against 170 cm and 75 kg, size ${sizeMatters ? "counts" : "is looks only"}: the bigger fighter wins ${(100 * w / N).toFixed(0)}%`);
  if (sizeMatters) assert.ok(w / N > 0.55 && w / N < 0.8); else assert.ok(Math.abs(w / N - 0.5) < 0.035);
}
console.log("\nOne sword and shield duel, as the page would tell it:");
const show = simulate({ category: "sword_shield", fighters: [{ name: "Keston" }, { name: "Kolby" }], seed: 7, tuning });
for (const e of show.events.filter((e, i) => e.type !== "strike" || i < 14)) console.log(`  ${e.t !== undefined ? e.t.toFixed(1).padStart(5) : "     "}  ${describe(e, ["Keston", "Kolby"], "sword_shield")}`);
console.log("All duel checks passed.");
