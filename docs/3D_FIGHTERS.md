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

`scripts/viewer/fighter3d.src.js` (three.js) is the page: buttons, camera, the link. It is bundled into
`assets/js/fighter3d.js` with `npm run viewer`. Commit both. It is built from three more files in the same folder:

- `rig.src.js` loads a fighter and its gear, holds the gear in the hands and plays the recorded moves.
- `drill.src.js` is the pell work: Slash and Chop for a fighter holding a weapon (see "Pell work" below).
- `festive.src.js` is the holiday looks.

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

Since Dec 25 2026 these recorded clips only play for a fighter with empty hands or a shield alone. With a weapon in the
hand, Slash and Chop are pell work built in code (see "Pell work" below).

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

On some days the fighters dress up: a Santa hat and falling snow through December, a party hat and fireworks at New
Year (added Dec 25 2026), bunny ears, whiskers, a cotton tail and painted eggs over Easter. It is all in `scripts/viewer/festive.src.js` and nothing is downloaded for it: the hats,
ears and eggs are built in code and fitted to each fighter's own helmet, which is measured when the fighter loads (its
top, the level a hat band sits at, how wide it is there and how it narrows above). A new fighter needs nothing done.

- **Which day gets what** is the `LOOKS` list at the top of the file: each look has a name (the words on its button)
  and the days it is on. The first look in the list that is on wins. Dates use the visitor's own calendar day.
  Christmas is December 1 to 30; New Year is December 31 and January 1; Easter is the week before Easter Sunday
  through Easter Monday. Seven more (added Dec 25 2026) each run for the week that ends on the day:

  | Day | Worn | Round the fighter |
  | --- | --- | --- |
  | Valentine's Day (Feb 14) | heart boppers on springs | hearts floating up |
  | St. Patrick's Day (Mar 17) | green top hat with a buckle | shamrocks falling |
  | Victoria Day (Monday before May 25) | gold crown | fireworks |
  | Canada Day (Jul 1) | red, white and red feather plume | red and white maple leaves falling |
  | Heritage Day (first Monday of August) | cowboy hat | nothing |
  | Thanksgiving (second Monday of October) | wreath of autumn leaves | leaves falling, pumpkins on the floor |
  | Halloween (Oct 31) | witch's hat | bats, carved pumpkins |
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
- Visitors who ask their device for less motion get the hat and the snowy floor but no falling snow, and at New Year
  three bursts that hang still in the sky.
- **Fireworks** are aimed at the picture, not at the floor plan: each rocket picks a place on the screen to one side
  of the fighter and bursts a few metres beyond, so they show on a tall phone screen as well as a wide one. The first
  ones are aimed on the second frame, once the page has turned the camera to the fighter. The picture has no
  background of its own, so a spark dims by turning see-through; one drawn dark shows as a black mark on the page.
- The fighters' homepage gets falling snow in December and, for a look that has `bits` in the `LOOKS` list, confetti
  in those colours (`.f3d-snow`, `.f3d-confetti`).
- **Dark things do not show.** The page behind the picture is nearly black, so the witch's hat and the bats are
  violet, not black.
- **Bats** are flat cut-outs that always face the picture. A bat built in the round shows only the edge of its wings
  from the side, which is where it is mostly seen from.
- **Falling and floating pieces** (`adrift`) are one shape drawn many times: leaves tumble down, hearts float up. They
  keep half a metre clear of the fighter, grow out of nothing where they start and shrink to nothing where they end.
  With reduced motion they hang still, and so do the bats.
- **Maple leaves** are drawn as the leaf grows on the tree, not as the 11-point leaf of the flag, and the flag is not
  used. Canadian Heritage asks for a request before the flag or that leaf is used in public, on non-commercial pages
  too: https://www.canada.ca/en/canadian-heritage/services/commercial-use-symbols-canada.html
- **Trying looks without reloading (for checking):** in the browser's console, `__fighter3d.festive.wear("halloween")`
  puts a look on the fighter that is open, and `wear(null)` takes it off.

## Pell work: Slash and Chop (Dec 25 2026)

Garrett on the recorded moves and on the first fight preview: Slash and Chop "should be more like hitting a pell", and
swings "go behind the back, through the person". Filmed from four sides, the recorded Slash and Chop were a wide squat
with the weapon never making a clear cut, and a recorded clip cannot know what is in the hand. So for a fighter holding
a weapon the two moves are no longer clips. A roped post (a pell) fades in, the fighter turns to it in a fighting
stance, and strikes it (`scripts/viewer/drill.src.js`):

- **Slash** is a round of three cuts: forehand to the top band, backhand to the top band, forehand to the middle band.
- **Chop** is two blows straight down onto the top of the post.
- **Kick** and the other moves are the recorded clips, unchanged.
- With **empty hands or a shield alone** the recorded Slash and Chop still play.
- A weapon in the **left hand only** strikes left-handed (the whole stance is mirrored, `hs`).

The rounds are in `DRILLS` (when each blow lands, which side it comes from, where). The swing itself came from the
fight simulator that was dropped the same day (branch `claude/fight-sim-179814544031706`, not merged).

### How a blow is swung

A one-handed weapon beside a shield is thrown the way the sword-and-heater manuals teach it:

- Between blows the sword stands cocked by the helmet, fist beside the cheek, blade up and back (`READY`).
- A forehand goes out round the weapon side, the fist first and the blade whipping round after it. A backhand is thrown
  in front of the face and over the top of the fighter's own shield, which drops to let it over (`BLOWS.one`, `lower`).
- The hips start a moment before the arm (`trunk()` in `update`), the feet stay planted and step when the body has to
  move in or out (`feet`), and the legs are placed on the feet each frame.
- The blade stays on the post for a moment (`stick`), springs back off it and comes home the way it went.
- The shield does not swing with the body. It is carried over to its own side, stays off the fighter's own legs and
  helmet (`aside`, `clearShield()`), and gives way sideways where the fighter's own blade would pass through it on the
  way to a low blow (`me.give`: Kolby's arms are short, so her shield hangs nearer the line of her cut).
- Every frame the weapon is steered round the fighter's own helmet, trunk, legs, shield arm and shield
  (`fouls()`, `steer()`), and the fist keeps its distance from the body (`keepOff()`).

Two-handed weapons are thrown the same way from guards of their own (`BLOWS.blade`, `BLOWS.polearm`):

- **Longsword**: hands by the weapon shoulder for a forehand, by the other shoulder for a backhand, blade up and back.
- **Polearm** (the halberd): carried at port arms between blows. It is placed by its other hand (`hand` in
  `BLOWS.polearm`), and the butt is kept out of the helmet, trunk and thighs like the blade is (`buttIn()`).
- Both hands have to reach the weapon, so it is brought in to where the other arm reaches before it is steered, not
  after (`strike()`); otherwise the steering is done for a place the weapon never is.
- Room and hand heights go by **arm length**, not body height. Kolby's arms are 0.46 m, Keston's 0.63 m, and a place
  that suits him is out of her reach. A blow with too little room steps back out instead of in (`cramped`).

### Weapons are measured, then turned in the fist

The weapon files do not sit the same way in the hand. The arming sword is straight with its edge to the front; the
falchion's edge is a quarter turn round; the longsword leans 11° and has its edge a quarter turn round; the axe's haft
leans 11° with the bit 13 cm out to one side; the halberd's blade is 38 cm out. Swung as they sit, the falchion and
longsword land with the flat, and the axe lands with its haft, the head past the post.

So each weapon is measured from its own mesh when a drill is built (`shape`): the line of the grip, the tip and butt,
which way the edge faces, and for an axe or halberd where the head is and how far it stands out. While the drill is on
the weapon is turned in the fist so the edge leads (`fitWeapon()`, eased in and out over 0.3 s), and a weapon with a
head lands with the head, not the haft. The hold in the recorded moves is not changed.

### The page

- The fighter's idle plays underneath a drill. A drill started straight after another move must start the idle itself
  (`me.on`), or that move keeps playing under it.
- Pose changes between a clip and a drill are eased over 0.35 s (`keep()`, `easeIn()` in `fighter3d.src.js`).
- The drill is built again after every change of gear or turn of the grip (`regear()`), and Turn around restarts it.
- The fighter stands a little behind the middle of the floor and the post in front (`BEHIND`), so the wind-up behind
  the fighter and the post in front take the same room and the picture has no empty half. The camera also backs off
  enough to keep the post's foot in the picture (`reframe()`).
- The link keeps the move (`m=Slash`), and the holiday looks stay on.

### How to check, after any change to a blow

A landing pose that looks right says nothing about the swing, so check the whole motion. All of it runs in a browser
from the console's test handle, `window.__fighter3d`:

1. Stop the page's loop (`renderer.setAnimationLoop(null)`), pick the gear with the page's own buttons, call
   `show("Slash", false)`, and step `drill.update(1 / 60)` through two rounds (`DRILLS.Slash.every * drill.pace`
   seconds each).
2. At every step ask `drill.me.fouled()` (the weapon inside the fighter's own body or shield), `fouled(0.025)` (within
   2.5 cm of the post: a touch, which should happen at every landing and nowhere else) and `fouled(-0.02)` (2 cm or
   more inside the post).
3. Do that for every loadout on both fighters: three one-handed weapons with each of eight things in the left hand
   (nothing, four shields, three weapons), the longsword, the halberd, and each one-handed weapon in the left hand
   alone. That is 29 loadouts a fighter, each with Slash and Chop.
4. Film each kind of weapon from the visitor's side, the far side and above, with close-ups at the landings, and look
   at them. Then look at the real page at phone size, pressing the real buttons.

State on Dec 25 2026, both fighters, 29 loadouts each, Slash and Chop, two rounds: the weapon is never inside the
fighter's own body or shield, every blow touches the post when it is due and nothing touches it between blows, and no
shield comes nearer the post than 5 cm. One reading is left on purpose: on Chop the axe's bit goes 2 to 4 cm into the
top of the post for a few hundredths of a second (Kolby with every loadout, Keston left-handed), which reads as the
axe biting. The second weapon of a fighter with one in each hand is held low across the front and is not in the
measurement; it was looked at on film only.

Sources read for the swing: "A Closed Form for Sword and Heater" (Cariadoc's Miscellany) and the College of St Ursula's
sword and shield notes (the snap, the offside blow thrown in front of the body, "the arm places the shot; the hip and
body power it", lowering the shield as an offside shot comes over); for how games do it, the BetterCombat mod (attacks
as an angle and a wind-up fraction) and write-ups on laying inverse kinematics over a base swing so the blow reaches
its target with the shoulders still attached.
