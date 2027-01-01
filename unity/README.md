# The 3D page in Unity

Garrett asked for the 3D fighters page (`/3d`) to be rebuilt in Unity (January 2027). This folder is that work. Nothing in
it is published: the site build copies only the files it names and `assets/`. Until the Unity page is approved and
pushed live, `/3d` is the three.js viewer described in `docs/3D_FIGHTERS.md`.

The page itself already loads `assets/js/yard.js` (from `scripts/viewer/yard.src.js`), which starts Unity where it can
and falls back to the three.js viewer (`assets/js/fighter3d.js`) where it cannot: no Unity build published yet, a
fighter with no Unity copy of its model, a phone that cannot start Unity, or `?picture=classic` in the address. With
no Unity build and no Unity copies in the repository, that fallback is what every visitor gets.

## What is here

- `yard/` is the Unity project (Unity 6.7 LTS, `6000.7.1f1`, Universal Render Pipeline, web build).
  - `Assets/Yard/Runtime/` is what runs in the browser. `Yard.cs` is the only thing the page talks to.
  - `Assets/Yard/Editor/` sets the project up (`YardSetup`), bakes the moves (`MoveBaker`) and builds it (`YardBuild`).
  - `Assets/Yard/Source/` holds what the editor bakes from: `moves.glb` (a fighter with the recorded moves still in
    it) and `studio.png` (the room that polished steel reflects, painted by `tools/studio.py`).
- `tools/to-unity.mjs` makes the copy of a fighter or gear model that the Unity page loads.

## How it is put together

- The page keeps its own HTML buttons (`scripts/viewer/yard.src.js`). They call `SendMessage("Yard", …)`, and Unity
  answers through `window.reaversYard.emit(type, json)` (`Assets/Yard/Plugins/ReaversYard.jslib`). The messages are
  listed below.
- Fighters and gear are **not** inside the Unity build. They are loaded from their own `.glb` files while the page
  runs, so a new fighter is a new model file and a line in `fighters.json`, with no Unity rebuild.
- Every fighter has the same skeleton (Tripo's biped rig). On load it is stood in a T-pose and handed to Unity as a
  human (`Skeleton.cs`), so one set of human moves plays on every fighter. The moves are baked once in the editor from
  the moves recorded on one fighter (`MoveBaker.cs`).
- Unity's glTF loader reads Draco geometry and JPEG or PNG pictures, not meshopt or WebP, hence the Unity copies.

## What the page and Unity say to each other

The page to Unity, `SendMessage("Yard", method, text)`:

| Method | Text | What it does |
| --- | --- | --- |
| `Load` | `{"id","url","height","idle"}` | Puts this fighter in the yard, `height` metres tall, standing in the named idle. |
| `Play` | a move's name | Plays it. A move that does not loop hands back to the idle. |
| `Idle` | a move's name | Changes what the fighter does between moves. |
| `Hold` | `{"side","turn","item":{…gear.json entry…,"url"}}` | Puts the item in the `right` or `left` hand; no item empties it. `turn` is quarter turns of the grip. |
| `Spin` | (empty) | The Turn around button. |

Unity to the page, `window.reaversYard.emit(type, json)`:

| Type | JSON | When |
| --- | --- | --- |
| `ready` | `{}` | The scene has started and can take `Load`. |
| `loading` | `{"fraction"}` | While a fighter's file is on its way (optional). |
| `fighter` | `{"id","height","moves":[…],"move","hands","seconds"}` | The fighter stands in the yard. `moves` become the Moves buttons. |
| `move` | `{"name"}` | The move playing has changed (a strike ended and the idle took over). |
| `held` | `{"side","id"}` | The hand now shows the item (`id` empty: nothing). |
| `error` | `{"text"}` | Something asked for could not be done. |

A fighter is offered in Unity when its line in `fighters.json` has `unity` (and `unityLite` for phones), and a weapon or
shield when its line in `gear.json` has `unity`: the paths of their Unity copies.

The build writes `yard.json` beside its `Build` folder with the names of its four files; the page reads that instead of
guessing them. The published build goes in `assets/unity/yard/`.

## Checking the page side without Unity

`scripts/viewer/yard.src.js` can be driven against a stand-in for Unity's loader: a script that defines
`createUnityInstance`, answers `Load`, `Hold` and `Play` through `window.reaversYard.emit`, and is served as the `loader`
named in a test `yard.json`. Checked that way on 1 January 2027 (phone and desktop sizes): a fighter opens with their
kit, moves, the two-handed rule, Turn grip, Turn around, a shared link's hands and move, the homepage, a model that will
not load, and five ways of falling back to the three.js viewer.

## Commands

The editor needs Garrett's Unity sign-in on the machine that builds (see the project notes).

```
# a Unity copy of a model (needs the @gltf-transform packages, the same toolkit docs/3D_FIGHTERS.md uses)
node unity/tools/to-unity.mjs assets/models/fighters/keston.glb assets/models/fighters/keston-unity.glb
node unity/tools/to-unity.mjs assets/models/fighters/keston.glb unity/yard/Assets/Yard/Source/moves.glb --keep-moves --size 256

# set the project up (moves, floor, reflections, scene), then build it for the website
unity run unity/yard -- -executeMethod Reavers.Yard.Editor.YardSetup.Run
unity run unity/yard -- -executeMethod Reavers.Yard.Editor.YardBuild.Web -yardOut /tmp/yard-web -yardQuick
```
