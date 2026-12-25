// Checks the holiday calendar (festive.src.js). Run: node scripts/viewer/festive.test.mjs
import assert from "node:assert/strict";
import { LOOKS, easterSunday, lookById, lookFor } from "./festive.src.js";

const day = (y, m, d) => new Date(y, m - 1, d, 15, 30);
const id = date => { const look = lookFor(date); return look ? look.id : null; };
const ymd = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

// Easter Sunday, against published dates.
for (const [y, m, d] of [[2024, 3, 31], [2025, 4, 20], [2026, 4, 5], [2027, 3, 28], [2028, 4, 16], [2029, 4, 1], [2030, 4, 21], [2038, 4, 25]]) assert.equal(ymd(easterSunday(y)), `${y}-${m}-${d}`);

// Christmas runs through December up to the 30th.
assert.equal(id(day(2026, 11, 30)), null);
assert.equal(id(day(2026, 12, 1)), "christmas");
assert.equal(id(day(2026, 12, 24)), "christmas");
assert.equal(id(day(2026, 12, 25)), "christmas");
assert.equal(id(day(2026, 12, 30)), "christmas");
assert.equal(id(new Date(2026, 11, 1, 0, 0, 1)), "christmas");
assert.equal(id(new Date(2026, 11, 30, 23, 59, 59)), "christmas");
// New Year: the last day of the year and the first of the next, and no longer.
assert.equal(id(day(2026, 12, 31)), "newyear");
assert.equal(id(new Date(2026, 11, 31, 0, 0, 1)), "newyear");
assert.equal(id(day(2027, 1, 1)), "newyear");
assert.equal(id(new Date(2027, 0, 1, 23, 59, 59)), "newyear");
assert.equal(id(day(2027, 1, 2)), null);

// Easter: the week before Easter Sunday through Easter Monday (2027: March 28).
assert.equal(id(day(2027, 3, 20)), null);
assert.equal(id(day(2027, 3, 21)), "easter");
assert.equal(id(day(2027, 3, 26)), "easter");
assert.equal(id(day(2027, 3, 28)), "easter");
assert.equal(id(day(2027, 3, 29)), "easter");
assert.equal(id(day(2027, 3, 30)), null);

// The two quiet days never get a look, in any year.
for (let y = 2026; y <= 2040; y++) { assert.equal(id(day(y, 11, 11)), null, `Remembrance Day ${y}`); assert.equal(id(day(y, 9, 30)), null, `September 30 ${y}`); }

// Every look has a name for its button and no two looks are on the same day.
for (const look of LOOKS) { assert.ok(look.name && look.id); assert.equal(lookById(look.id), look); }
for (let y = 2026; y <= 2040; y++) for (let n = 0; n < 366; n++) {
  const date = new Date(y, 0, 1 + n), t = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const on = LOOKS.filter(l => l.days(date.getFullYear()).some(([a, b]) => t >= a.getTime() && t <= b.getTime()));
  assert.ok(on.length <= 1, `${ymd(date)}: ${on.map(l => l.id).join(" and ")}`);
}
assert.equal(lookById("nothing"), null);
console.log("All holiday calendar checks passed.");
