# 3D fighters

Each fighter can have a 3D model. Their profile gets a "See in 3D" button that opens `fighter3d.html?id=<fighter id>`,
where people spin the model, play its moves and put weapons from the club armoury in its hands. Discord can't show
a 3D model inline, so share the 3D page link there instead.

## Adding a fighter's model

1. Export the model as **GLB with 4K textures**. The fighter should stand straight with arms out from the body (a T or A pose) and empty hands.
2. Rig it so it has a skeleton and moves. Tripo (rig, then add preset moves, then export GLB with the moves baked in) or Meshy both work.
   Without a skeleton the model still spins and zooms, but it can't move or hold weapons.
3. In the Reavers app go to **Fighter profiles**, then upload the GLB under "3D model" (or paste a link straight to the `.glb` file) and save.
4. Optional phone copy: the same model with lighter textures, so phones load it quickly and don't run out of memory:

   ```sh
   npx @gltf-transform/cli optimize kolby.glb kolby-phone.glb --texture-size 2048 --texture-compress webp --compress meshopt --simplify false
   ```

   Upload it under "Phone copy". Phones use it by default; computers get the full 4K model. The page has a button to switch.

Files go in the public `reavers-fighter-models` storage bucket (migration `20261224000000_reavers_app_fighter_models.sql`).
The bucket takes files up to 100 MB, but the server's own upload limit may be lower (50 MB by default on self-hosted Supabase).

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

## Fighters done so far

| Fighter | Files | How it was made |
| --- | --- | --- |
| Kolby Verkirk | `assets/models/fighters/kolby.glb` (4K, 9 MB), `kolby-phone.glb` (2K, 2.6 MB) | His 191 MB scan cut to 200k triangles (tangents removed), imported into Tripo, rigged (biped), nine preset moves (Idle, Walk, Run, Slash, Chop, Kick, Take a hit, Victory, Bow) baked into a 4K GLB export. His profile row points at these paths (home ops file `ops/reavers_fighter_models_kolby_2026-12-24.sql` in BuhurtOS). |

Model files over about 20 MB belong in the `reavers-fighter-models` bucket instead of the repo.
