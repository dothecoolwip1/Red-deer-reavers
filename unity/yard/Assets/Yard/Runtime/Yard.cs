using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace Reavers.Yard
{
    /// <summary>The yard itself and the only thing the page talks to. The page's buttons call
    /// SendMessage("Yard", "Load" | "Play" | "Idle" | "Hold" | "Spin", text) and hear back through <see cref="Bridge"/>.
    /// What each message carries is listed in unity/README.md.</summary>
    public sealed class Yard : MonoBehaviour
    {
        [Serializable]
        struct LoadRequest
        {
            public string id;
            public string url;
            public float height;
            public string idle;
        }

        [Serializable]
        struct FighterNote
        {
            public string id;
            public float height;
            public string[] moves;
            /// <summary>The move playing as the fighter arrives: its idle.</summary>
            public string move;
            /// <summary>Whether the model has both hands, so it can hold things.</summary>
            public bool hands;
            public float seconds;
        }

        [Serializable] struct MoveNote { public string name; }

        // One entry of the site's gear list (assets/models/gear/gear.json), with the address of its model file.
        [Serializable]
        struct GearItem
        {
            public string id;
            public string url;
            public string kind;
            public float length;
        }

        [Serializable]
        struct HoldRequest
        {
            public string side;
            public int turn;
            public GearItem item;
        }

        [Serializable]
        struct HeldNote
        {
            public string side;
            public string id;
        }

        public MoveLibrary moves;
        public Material floorMaterial;
        public Cubemap reflections;
        /// <summary>Materials of the kind the model loader makes, held only so a build carries their shader versions.</summary>
        public Material[] keepInBuild;

        OrbitCamera orbit;
        Fighter fighter;
        int loading;

        void Awake()
        {
            gameObject.name = "Yard";
            Application.targetFrameRate = -1;
#if UNITY_WEBGL && !UNITY_EDITOR
            // The page keeps its own keys (scrolling, the menu, forms): Unity only listens while its picture has the focus.
            WebGLInput.captureAllKeyboardInput = false;
#endif
            BuildStage();
        }

        void Start() { Bridge.Emit("ready"); }

        // Camera, lights and floor, made here so the scene file stays empty and everything about the look is in one place.
        void BuildStage()
        {
            var night = new Color(0.035f, 0.03f, 0.03f);
            var eye = Camera.main != null ? Camera.main.gameObject : new GameObject("Camera", typeof(Camera), typeof(AudioListener));
            eye.tag = "MainCamera";
            var lens = eye.GetComponent<Camera>();
            lens.fieldOfView = 32f;
            lens.nearClipPlane = 0.05f;
            lens.farClipPlane = 120f;
            lens.clearFlags = CameraClearFlags.SolidColor;
            lens.backgroundColor = night;
            lens.allowHDR = true;
            orbit = eye.GetComponent<OrbitCamera>();
            if (orbit == null) orbit = eye.AddComponent<OrbitCamera>();

            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.50f, 0.46f, 0.42f);
            RenderSettings.ambientEquatorColor = new Color(0.26f, 0.22f, 0.20f);
            RenderSettings.ambientGroundColor = new Color(0.07f, 0.05f, 0.04f);
            if (reflections != null)
            {
                RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
                RenderSettings.customReflectionTexture = reflections;
            }
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = night;
            RenderSettings.fogStartDistance = 9f;
            RenderSettings.fogEndDistance = 26f;

            var key = Sun("Key light", new Color(1f, 0.91f, 0.80f), 2.2f, new Vector3(1.5f, 3f, 2f));
            key.shadows = LightShadows.Soft;
            key.shadowStrength = 0.85f;
            Sun("Rim light", new Color(0.78f, 0.25f, 0.16f), 1.4f, new Vector3(-2f, 1.5f, -2f));

            var floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "Floor";
            Destroy(floor.GetComponent<Collider>());
            floor.transform.localScale = Vector3.one * 6f;
            if (floorMaterial != null) floor.GetComponent<Renderer>().sharedMaterial = floorMaterial;
        }

        // A light that shines from the given place toward the fighter.
        static Light Sun(string name, Color color, float strength, Vector3 from)
        {
            var go = new GameObject(name);
            go.transform.rotation = Quaternion.LookRotation(-from.normalized, Vector3.up);
            var light = go.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = color;
            light.intensity = strength;
            light.shadows = LightShadows.None;
            return light;
        }

        void Update()
        {
            fighter?.Mover?.Update(Time.deltaTime);
        }

        /// <summary>Page: put this fighter in the yard. Text is {"id","url","height","idle"}.</summary>
        public async void Load(string json)
        {
            LoadRequest request;
            try { request = JsonUtility.FromJson<LoadRequest>(json); }
            catch (Exception e) { Bridge.Error("Could not read the fighter to load: " + e.Message); return; }
            if (string.IsNullOrEmpty(request.url)) { Bridge.Error("No model file was given for the fighter."); return; }

            var mine = ++loading;
            var started = Time.realtimeSinceStartup;
            Fighter next;
            try { next = await Fighter.Load(request.id, request.url, request.height > 0.5f ? request.height : 1.8f, transform); }
            catch (Exception e) { Bridge.Error("The fighter's model could not be loaded: " + e.Message); return; }
            if (next == null) { Bridge.Error("The fighter's model could not be loaded."); return; }
            if (mine != loading) { next.Dispose(); return; }   // the visitor picked someone else meanwhile

            fighter?.Dispose();
            fighter = next;
            fighter.Mover.Changed = name => Bridge.Emit("move", JsonUtility.ToJson(new MoveNote { name = name }));
            var standing = "";
            if (moves != null && moves.TryGet(string.IsNullOrEmpty(request.idle) ? "Masculine idle" : request.idle, out var idle))
            {
                fighter.Mover.SetIdle(idle);
                standing = idle.name;
            }
            orbit.Frame(fighter.Height, true);

            var names = new string[moves != null ? moves.moves.Count : 0];
            for (var i = 0; i < names.Length; i++) names[i] = moves.moves[i].name;
            Bridge.Emit("fighter", JsonUtility.ToJson(new FighterNote
            {
                id = fighter.Id, height = fighter.Height, moves = names, move = standing,
                hands = fighter.Bone(HumanBodyBones.RightHand) != null && fighter.Bone(HumanBodyBones.LeftHand) != null,
                seconds = Time.realtimeSinceStartup - started
            }));
        }

        /// <summary>Page: play this move, by the name on its button.</summary>
        public void Play(string name)
        {
            if (fighter == null || moves == null) return;
            if (moves.TryGet(name, out var move)) fighter.Mover.Play(move);
        }

        /// <summary>Page: stand like this between moves ("Masculine idle" or "Feminine idle").</summary>
        public void Idle(string name)
        {
            if (fighter == null || moves == null) return;
            if (moves.TryGet(name, out var move)) fighter.Mover.SetIdle(move);
        }

        /// <summary>Page: put this in a hand, or empty it. Text is {"side","turn","item":{"id","url","kind","length"}}; no item
        /// (or one with no id) empties the hand. Answers "held" {"side","id"} once it shows, or "error".</summary>
        public async void Hold(string json)
        {
            HoldRequest request;
            try { request = JsonUtility.FromJson<HoldRequest>(json); }
            catch (Exception e) { Bridge.Error("Could not read what to hold: " + e.Message); return; }
            if (fighter == null) { Bridge.Error("There is no fighter to hold anything yet."); return; }

            var right = request.side != "left";
            var id = request.item.id ?? "";
            try { await fighter.Hold(right, id, request.item.url, request.item.length); }
            catch (Exception e) { Bridge.Error("That could not be put in the hand: " + e.Message); return; }
            Bridge.Emit("held", JsonUtility.ToJson(new HeldNote { side = right ? "right" : "left", id = id }));
        }

        /// <summary>Page: the Turn around button.</summary>
        public void Spin(string _) { orbit.Spin(180f); }

        void OnDestroy() { fighter?.Dispose(); }
    }
}
