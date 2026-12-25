# 3D fighters

The 3D fighters have a page of their own: **reddeerreavers.com/3d** (`fighter3d.html`; `_redirects` sends `/3d` there). People pick a
fighter, spin them, play their moves and put weapons from the club armoury in their hands. It is **not** linked from fighter
profiles and nothing is stored in the database (Garrett, Dec 24 2026). Discord can't show a 3D model inline, so share the
page link there; the Share button copies `/3d?f=<fighter>` with what the fighter is holding and the move playing
(`&r=<right hand>&l=<left hand>&m=<move>`), so the link opens the same way.

## Adding a fighter

1. Get the model as **GLB with 4K textures**. Best is a fighter standing straight with arms out from the body (T or A pose)
   and empty hands. Arms hanging against the body confuse automatic rigs (the first Kolby model had this problem).
2. Cut it to about 200k triangles and remove tangents (they render black after simplifying), upload it to Tripo
   (upload grant, PUT, import), rig it (biped), add preset moves (retarget) and export GLB 4096 with the moves baked in.
3. Check the rig: `scripts/models/fix-hands.mjs in.glb x dry` prints how far each hand's skin is from the end of its forearm.
   If a hand is misplaced, run it for real (`ONLY=R` or `ONLY=L`): it moves the hand bone into the fist, gives the fist's skin
   to it, and takes arm weights off the legs and body.
4. Make the phone copy:

   ```sh
   npx @gltf-transform/cli optimize kolby.glb kolby-phone.glb --texture-size 2048 --texture-compress webp --compress meshopt --simplify false
   ```

5. Put both in `assets/models/fighters/` and add the fighter to `assets/models/fighters/fighters.json`
   (`id` for the link, `name`, `model`, `modelLite`). Phones get the lighter copy; the page has a button to switch.
   `right` and `left` name the gear the fighter opens with (ids from `gear.json`); leave them out for empty hands.

Look at every move on the page with a sword and a shield before shipping: moves that lift the arms high can drag scanned
armour that was modelled touching the arms.

## The armoury

The weapons and shields live in `assets/models/gear/`, listed in `gear.json`. They were made in Tripo (Dec 24 2026) and shrunk
for the web with:

```sh
npx @gltf-transform/cli optimize in.glb assets/models/gear/<id>.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify-ratio 0.04 --simplify-error 0.0005
```

Each entry in `gear.json`:

- `kind`: `blade` (swords, falchion, axe), `polearm`, `shield` or `buckler`
- `hand`: `right`, `left` or `either`. `twoHanded: true` puts the other hand on it too.
- `length`: the real length in metres, so it's sized to the fighter whatever units the model uses
- Weapons:
  - `grip`: where the hand holds it, as a fraction of its height from the bottom
  - `hands` (two-handed): where the second hand sits, in metres along the shaft from the first (minus is toward the butt)
- Shields and bucklers:
  - `front`: the way the face looks in the file, as a direction `[x, y, z]`. Files are rarely square to their axes (the
    steel heater sits 44° off), so measure it; don't guess from the thinnest side.
  - `gripAt`: the point in the file `[x, y, z]` where the fist goes: the middle of the bar or strap it holds
  - `hold`: `fist` (a centre grip: bar behind the boss, shield punched out in front) or `strap` (forearm across the back)
  - `lie` (strapped): degrees the forearm lies off the back of a curved shield, whose edge comes back round the arm

Weapon files must stand upright with the grip at the bottom. "Turn grip" on the page turns a held weapon a quarter turn.

To add a shield: render the file alone from the back, find the bar or strap, and read `front` and `gripAt` off the mesh
(a plane fitted to the face gives `front`). If the model has a sculpted hand on its handle, flatten it into the plate
first (the steel heater had one). Then look at it on both fighters in every move, close up from behind.

Gear files and both lists are asked for with the release number (`?v=`) the page gives the script, so a file changed in
place is picked up at the next release. Bump `V` in `scripts/pages/partials.mjs` and `CACHE` in `sw.js` together.

## The viewer code

`scripts/viewer/fighter3d.src.js` (three.js), bundled into `assets/js/fighter3d.js` with `npm run viewer`. Commit both.

## How weapons are held

The viewer measures each fist from the arm's own skin in the rest pose (the end of the forearm), not from finger bones, so it
copes with rigs whose finger bones are bunched up. The handle runs across the fist, a blade comes out of the thumb side (a real
thumb bone decides that when there is one), a polearm's head out of the little-finger side, and shields strap to the forearm
with the face out from the back of the hand. Hands with real finger bones close into a fist round the handle. Walks and runs
are kept on the spot.

## Fighters done so far

| Fighter | Files | How it was made |
| --- | --- | --- |
| Kolby Verkirk (`?f=kolby`) | `assets/models/fighters/kolby.glb` (4K JPEG, 10.6 MB), `kolby-phone.glb` (2K WebP, 2.9 MB) | Rebuilt Dec 24 2026 from Garrett's new T-pose model (52 MB, faced +X so turned -90°), cut to 200k triangles, rigged (biped) on Tripo. Hands came out right, no repair. All nine moves: Idle, Walk, Run, Slash, Chop, Kick, Bow, Victory, Take a hit. |
| Keston Piche (`?f=keston`) | `assets/models/fighters/keston.glb` (4K JPEG, 9.1 MB), `keston-phone.glb` (2K WebP, 2.5 MB) | Garrett's T-pose model (190 MB) cut to 200k triangles, rigged (biped) on Tripo. Hands came out right, no repair. All nine moves. |

Model files over about 20 MB are too big for the repo; host them elsewhere and link the `model` field to an https address.

## Slash and Chop (Dec 24 2026)

Tripo's `slash` and `chop` presets turned out to be the same clip, so both moves were remade as pell strikes with
`tripo_text_to_motion` (Slash: a diagonal cut down then a flat cut back; Chop: an overhead blow down onto the post),
retargeted onto each rig and spliced into the GLBs in place of the old clips. The generated motions swung with the left
arm, so they were mirrored left to right before splicing. The viewer orders moves by name, so spliced clips keep their place.

## Idles (Dec 24 2026)

Each fighter has a "Masculine idle" and a "Feminine idle" (made with `tripo_text_to_motion`, spliced in place of the old
Idle). `"idle"` in `fighters.json` picks the one a fighter starts in: Keston masculine, Kolby feminine.

## Shield guard (Dec 24 2026)

The moves were made empty-handed, so a strapped shield flailed with the arm. With a shield in a hand the viewer now holds
that arm in a guard worked out against the chest (upper arm down by the side, forearm up and across the front, palm in),
laid on top of every frame, and stands the shield upright on the forearm facing forward. Bucklers are unchanged.

Later the same day: the guard keeps the full turn of the chest but only 20% of its lean, so shields stay upright through
Kick and Bow. Bucklers get their own guard (fist punched out in front of the chest, buckler facing forward).

## Homepage

`/3d` with no `?f=` shows a card for every fighter in `fighters.json` (its `poster` picture, 480×640 WebP rendered from the
viewer), each linking to `/3d?f=<id>`. The viewer has an "All fighters" link back.

## Arms that hold something (Dec 24 2026, later)

The moves were made empty-handed, so everything a hand holds is laid on top of each frame of a move:

- **Shields**: the fist goes on the shield's own handle (`gripAt`). The arm takes a guard worked out against the chest
  (`POSES.strap`, `fist`, `buckler`) and kept as turns relative to it.
- **Two-handed weapons**: the leading arm holds the weapon at the ready (`POSES.polearm`, `blade`) in every move except
  Slash, Chop and Victory, where it follows the move. The other hand is put on the shaft every frame (two-bone IK).
- **A one-handed weapon beside a shield**: an arm swinging as if empty-handed drives the weapon straight through the shield.
  So the weapon arm is held at the ready beside the shield's edge (`POSES.ward`) with a little of the move showing through.
  For Slash, Chop and Victory the viewer reads each strike once when the gear is picked up (`readStrike`): it opens the
  swing out round the shoulder by the least that lets it pass the shield, and where the weapon would still go through, the
  strike lands at the shield's edge, comes back to the ready and rejoins the move as the arm comes out again.
- Each shield's outline and each weapon's width are measured from the mesh when it is picked up; nothing about a
  particular shield is written into the code.
- Every move is eased into its own first pose over its last moments, so a loop has no twitch at the join.
- The camera steps back and looks higher while a polearm or a raised sword needs the room.
- The "Stand" (T-pose) button is gone: the page always plays a move.

`window.__fighter3d` exposes the scene, the mixer and a `frame(dt)` step for tests. The checks used for this pass: render
every move at several moments for each loadout and look at them; and cast each weapon's centre line against the shield's
triangles at 30 moments of every move (24 weapon and shield pairs, both fighters: no crossings).

## Holiday looks (Dec 24 2026)

On some days the fighters dress up: a Santa hat and falling snow through December, bunny ears, whiskers, a cotton tail
and painted eggs over Easter. It is all in `scripts/viewer/festive.src.js` and nothing is downloaded for it: the hats,
ears and eggs are built in code and fitted to each fighter's own helmet, which is measured when the fighter loads (its
top, the level a hat band sits at, how wide it is there and how it narrows above). A new fighter needs nothing done.

- **Which day gets what** is the `LOOKS` list at the top of the file: each look has a name (the words on its button)
  and the days it is on. The first look in the list that is on wins. Dates use the visitor's own calendar day.
  Christmas is December 1 to 30; Easter is the week before Easter Sunday through Easter Monday.
- **Quiet days.** Remembrance Day (November 11) and the National Day for Truth and Reconciliation (September 30) get
  no look, on purpose. The poppy is the Royal Canadian Legion's registered mark and needs its written permission on a
  website, so it is not used.
- **Trying a look on any day:** add `look=` to the link, for example `/3d?f=keston&look=easter`. `look=off` shows none.
- **Turning it off.** The button in the corner of the picture ("Plain armour") takes the look off; the phone or
  computer remembers that for the look, and the same button puts it back.
- **Adding a look:** add it to `LOOKS`, a function that builds what is worn to `WEAR` and what is in the air or on
  the floor to `AIR`. Things that sit on the head are built in metres from the head bone (x to the fighter's left, y
  up, z forward) using the measurements in `fit`. Run `node scripts/viewer/festive.test.mjs` (the calendar), then look
  at both fighters from the front, the side and behind, and through a few moves.
- Visitors who ask their device for less motion get the hat and the snowy floor but no falling snow.

## Fight simulator (Dec 24 2026)

`/3d/fight` (forwards to `fight3d.html`): pick two fighters, set each one's height and weight, and watch a duel in 3D with
a scoreboard and a line that says why each blow did or did not count. Both fighters always carry the same weapons (the
duel category's kit). Who wins is random; height and weight give a small edge (`sizeMatters` in `duel.mjs`, Garrett's
choice).

- `scripts/viewer/duel.mjs`: the rules and the dice, with no 3D in it. `simulate()` rolls a whole duel from a seed by the
  Buhurt International duel rules (version in `RULES_VERSION`): points by zone, round lengths, extra rounds, sword and
  buckler's race to 5, warnings and cards for prohibited zones and thrusts, reprimands. `describe()` writes each call.
  Checks: `node scripts/viewer/duel.test.mjs`.
- `assets/models/fight/real-duels.json`: round-by-round scores of real duels, with no names. `learn()` reads it when the
  page opens and sets how busy fights are and how far apart the scores end up, so the simulator improves whenever duels
  are added to the file. Sim fights are never busier or more one-sided than one and a half times the real spread.
- `scripts/viewer/duellist.src.js`: how a fighter moves in a duel (stance, feet, each blow solved onto the place it lands,
  shield blocks, parries, misses, a dropped weapon). `scripts/viewer/rig.src.js` is the fighter itself, shared with the
  viewer.
- `scripts/viewer/fight3d.src.js` and `scripts/pages/fight3d.page.mjs`: the page. The duel is laid out on a clock; each
  blow is handed to the fighters a moment before it lands. The link keeps the choices and, after a fight, its seed
  (`s=`), so a shared link shows the same fight.
- `READY` in `fight3d.src.js` lists the categories that are finished and shown. A link can open any category with `c=`
  (`sword_shield`, `buckler`, `longsword`, `polearm`) for testing.
- Holiday looks apply here too (and `?look=`), unless the visitor chose "Plain armour" on a fighter's page.
- Reprimands: only a dropped weapon is simulated. A fall and stepping out of the list are in the regulations and in
  `describe()`, and wait until the fighters can show them.

### How a blow is swung (Dec 24 2026)

Garrett's note on the first preview: swings "go behind the back, through the person". Counted over all 100 kinds of
blow (5 targets, forehand and backhand, 5 outcomes, both fighters), 78 passed through something. The cause was not one
bad pose. The blade was wound back by turning the landing pose round a fixed line with no regard for the body, and it
came home by blending joint angles, which took it through the fighter's own shield.

A one-handed sword beside a shield is now thrown the way the sword-and-heater manuals teach it:

- Between blows the sword stands cocked by the helmet, fist beside the cheek, blade up and back (`READY`).
- A forehand goes out round the weapon side, the fist first and the blade whipping round after it. A backhand is thrown
  in front of the face and over the top of the fighter's own shield, which drops to let it over (`BLOWS.one`, `lower`).
- The hips start a moment before the arm; a low blow crouches into it (`trunk()` in `update`).
- A blow that is stopped comes back the way it went. One that misses or skids off swings on, then comes back the same
  road (`strike()`).
- The shield does not swing with the body. It is carried over to its own side so its edge stands clear of the weapon
  shoulder, and it stays off the fighter's own legs and helmet (`aside`, `clearShield()`).
- Every frame the blade is steered round the fighter's own helmet, trunk, legs, shield arm and shield, and round the
  other fighter until it lands (`fouls()`, `steer()`); the fist keeps its distance from the body (`keepOff()`).
- A blow that misses is thrown from proper range at where the other fighter stood; they slip back out of it.
- A fighter caught by a clean blow has carried the shield across to the wrong side, or lifted it too high for a blow
  to the leg behind it.

Two-handed weapons (Dec 25 2026) are thrown the same way, from guards of their own (`BLOWS.blade`, `BLOWS.polearm`):

- **Longsword**: the hands start by the weapon shoulder for a forehand and by the other shoulder for a backhand, blade
  up and back, and the cut comes down from there. The blow lands with the end of the blade. The feet go to where the
  blow has all its room (`far`, `wide` in `solve()`); only where the other fighter stands closer than that does it land
  nearer the middle of the blade, so the fists are never drawn back into the body.
- **A one-handed strike** with the longsword (duel rule 2.1.4, 1 point anywhere; `plan.hands === 1`): the other hand
  leaves the grip as the sword is thrown, is held in by the chest (down by the hip for a backhand), and takes the grip
  again as the sword comes home (`one` in `update`).
- **Polearm**: carried at port arms between blows (`READY.polearm`: across the body, head up past the weapon shoulder,
  butt outside the leading hip). It is placed by its other hand (`hand` in `BLOWS.polearm` is where that hand ends up),
  and turns the short way round, the head round one side and the butt round the other. The butt is kept out of the
  fighter's own helmet, trunk and thighs like the blade is (`buttIn()`), and a blow that misses turns on less far.
- A polearm parries with the shaft between the two hands, its head kept up, or laid level over the helmet (`parry()`).
  A sword parries with the blade.
- A stopped blow springs back off what it hit, but not into the fighter's own body (`away`).

Checked the same way, with the butt of the polearm, both arms against the helmet and the two forearms against each
other added to the tests. State on Dec 25 2026: longsword 7 of 80 kinds brush something
(25 before), polearm 6 of 80 (76 before), a one-handed longsword 5 of 80, all by 2 to 7 cm or for a moment. What is
left is nearly all Kolby, whose arms are short: her leading arm passes 4 to 6 cm inside the test's rounded helmet on a
backhand to the head, her fist comes within a few cm of her own body on low backhands, and the butt of her polearm
brushes her thigh as one missed blow comes home. Nothing enters the other fighter by more than 4 cm, and that only for
a moment after a blow has landed or missed. On the same code sword and shield measured 14 of 100 and sword and buckler
12 of 100: the count moves by one or two from run to run, as each blow starts from where the last one ended.

How to check, after any change to a blow. A landing pose that looks right says nothing about the swing, so check the
whole motion:

1. Step the page's clock (`window.__fight3d.frame(dt, false)`) through every kind of blow with
   `window.__fight3d.bout.blow({ by, zone, flank, outcome, hands: 2, points: 1 }, landsAt)`.
2. At every step test the blade (fist to tip) against the fighter's own helmet, trunk, legs and shield arm as rounded
   rods, against the triangles of the fighter's own shield (blade, hand and both arm bones), and against the other
   fighter before and after the landing. Test both shields and the weapon arm against the other fighter too.
3. Film each kind from the front, the side and above, a frame every few hundredths of a second, at a size where a
   hand is a hand, and look at all of them.

State on Dec 24 2026: 12 of 100 kinds still brush something, by 2 to 4 cm or for under a tenth of a second. Eleven
do it after the blow has landed or missed, as the blade comes away or home (seven are misses that pass the other
fighter 2 to 4 cm too close). In one, Keston's forehand to the body, his weapon arm grazes the edge of his own shield
for three hundredths of a second in the wind-up. No shield or arm enters the other fighter in any kind.

Sword and buckler (Dec 24 2026) uses the same swing. A buckler is held out at arm's length, so two fighters at
fighting distance had their bucklers standing in one another: it is now drawn back toward the chest as the two close
(`me.drawn`: never past half way to the other fighter, less 12 cm). Measured the same way: 10 of 100 kinds brush
something for a moment (mostly misses), and no buckler or arm enters the other fighter.

Sources read for this: "A Closed Form for Sword and Heater" (Cariadoc's Miscellany) and the College of St Ursula's
sword and shield notes (the snap, the offside blow thrown in front of the body, "the arm places the shot; the hip and
body power it", lowering the shield as an offside leg shot comes over); for how games do it, the BetterCombat mod
(attacks as an angle and a wind-up fraction) and write-ups on laying inverse kinematics over a base swing so the blow
reaches its target with the shoulders still attached.
