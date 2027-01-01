# The 3D page in Unity

Garrett asked for the 3D fighters page (`/3d`) to be rebuilt in Unity (January 2027). This folder is that work. Nothing in
it is published: the site build copies only the files it names and `assets/`. Until the Unity page is approved and
pushed live, `/3d` is the three.js viewer described in `docs/3D_FIGHTERS.md`.

## What is here

- `yard/` is the Unity project (Unity 6.7 LTS, `6000.7.1f1`, Universal Render Pipeline, web build).
  - `Assets/Yard/Runtime/` is what runs in the browser. `Yard.cs` is the only thing the page talks to.
  - `Assets/Yard/Editor/` sets the project up (`YardSetup`), bakes the moves (`MoveBaker`) and builds it (`YardBuild`).
  - `Assets/Yard/Source/` holds what the editor bakes from: `moves.glb` (a fighter with the recorded moves still in
    it) and `studio.png` (the room that polished steel reflects, painted by `tools/studio.py`).
- `tools/to-unity.mjs` makes the copy of a fighter or gear model that the Unity page loads.

## How it is put together

- The page keeps its own HTML buttons. They call `SendMessage("Yard", "Load" | "Play" | "Idle" | "Spin", text)`, and
  Unity answers through `window.reaversYard.emit(type, json)` (`Assets/Yard/Plugins/ReaversYard.jslib`).
- Fighters and gear are **not** inside the Unity build. They are loaded from their own `.glb` files while the page
  runs, so a new fighter is a new model file and a line in `fighters.json`, with no Unity rebuild.
- Every fighter has the same skeleton (Tripo's biped rig). On load it is stood in a T-pose and handed to Unity as a
  human (`Skeleton.cs`), so one set of human moves plays on every fighter. The moves are baked once in the editor from
  the moves recorded on one fighter (`MoveBaker.cs`).
- Unity's glTF loader reads Draco geometry and JPEG or PNG pictures, not meshopt or WebP, hence the Unity copies.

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
