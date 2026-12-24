# 3D fighters

The 3D fighters have a page of their own: **reddeerreavers.com/3d** (`fighter3d.html`; `_redirects` sends `/3d` there). People pick a
fighter, spin them, play their moves and put weapons from the club armoury in their hands. It is **not** linked from fighter
profiles and nothing is stored in the database (Garrett, Dec 24 2026). Discord can't show a 3D model inline, so share the
page link there; the Share button copies `/3d?f=<fighter>`.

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

Look at every move on the page with a sword and a shield before shipping: moves that lift the arms high can drag scanned
armour that was modelled touching the arms.

## The armoury

The weapons and shields live in `assets/models/gear/`, listed in `gear.json`. They were made in Tripo (Dec 24 2026) and shrunk
for the web with:

```sh
npx @gltf-transform/cli optimize in.glb assets/models/gear/<id>.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify-ratio 0.04 --simplify-error 0.0005
```

Each entry in `gear.json`:

- `kind`: `blade` (swords, falchion, axe), `polearm`, `shield` (strapped along the forearm) or `buckler` (held in the fist)
- `hand`: `right`, `left` or `either`. `twoHanded: true` empties the other hand.
- `length`: the real length in metres, so it's sized to the fighter whatever units the model uses
- `grip`: where the hand holds it, as a fraction of its height from the bottom
- `face` (shields): which way the front looks in the file (`x`, `-x`, `z` or `-z`), when the thinnest side doesn't make it obvious

The files must stand upright with the grip at the bottom. "Turn grip" on the page turns a held item a quarter turn.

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
