using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using GLTFast;
using GLTFast.Logging;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Reavers.Yard
{
    /// <summary>One fighter in the yard: the model as it came from its file, stood up as a Unity human.</summary>
    public sealed class Fighter
    {
        public string Id;
        public GameObject Root;
        public Animator Animator;
        public Avatar Avatar;
        public Dictionary<HumanBodyBones, Transform> Bones;
        public Mover Mover;
        /// <summary>Head to floor, in metres, after scaling.</summary>
        public float Height;

        GltfImport import;

        // What is in the right hand and the left: the object and the file it came from.
        readonly GameObject[] held = new GameObject[2];
        readonly GltfImport[] heldFrom = new GltfImport[2];

        /// <summary>Loads a fighter's model file and stands it on the floor at the given height in metres.</summary>
        public static async Task<Fighter> Load(string id, string url, float height, Transform parent)
        {
            var import = new GltfImport(logger: new ConsoleLogger());
            var settings = new ImportSettings
            {
                NodeNameMethod = NameImportMethod.OriginalUnique,
                AnimationMethod = AnimationMethod.None,
                GenerateMipMaps = true,
                AnisotropicFilterLevel = 4
            };
            if (!await import.Load(url, settings))
            {
                import.Dispose();
                return null;
            }

            var root = new GameObject(id);
            root.transform.SetParent(parent, false);
            var instantiation = new InstantiationSettings { SceneObjectCreation = SceneObjectCreation.Never, SkinUpdateWhenOffscreen = true };
            var instantiator = new GameObjectInstantiator(import, root.transform, settings: instantiation);
            if (!await import.InstantiateMainSceneAsync(instantiator))
            {
                Object.Destroy(root);
                import.Dispose();
                return null;
            }

            var fighter = new Fighter { Id = id, Root = root, import = import };
            fighter.Stand(height);
            return fighter;
        }

        void Stand(float height)
        {
            // Size first, from the model as it arrived, so the skeleton Unity measures is already in metres.
            var bounds = Measure(Root);
            if (bounds.size.y > 1e-4f)
            {
                var scale = height / bounds.size.y;
                Root.transform.localScale = Vector3.one * scale;
                Root.transform.localPosition = new Vector3(-bounds.center.x * scale, -bounds.min.y * scale, -bounds.center.z * scale);
            }
            Height = height;

            Bones = Skeleton.Find(Root.transform);
            Skeleton.StandInTPose(Root.transform, Bones);
            Avatar = Skeleton.Build(Root.transform, Bones);
            Animator = Root.AddComponent<Animator>();
            Animator.avatar = Avatar;
            Animator.applyRootMotion = false;
            Animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            Mover = new Mover(Animator);
        }

        // The box round every mesh of the model in its rest pose, in the root's own space.
        static Bounds Measure(GameObject root)
        {
            var has = false;
            var bounds = new Bounds();
            var toRoot = root.transform.worldToLocalMatrix;
            foreach (var renderer in root.GetComponentsInChildren<Renderer>(true))
            {
                var b = renderer.bounds;
                for (var i = 0; i < 8; i++)
                {
                    var corner = b.center + Vector3.Scale(b.extents, new Vector3((i & 1) == 0 ? -1 : 1, (i & 2) == 0 ? -1 : 1, (i & 4) == 0 ? -1 : 1));
                    var p = toRoot.MultiplyPoint3x4(corner);
                    if (has) bounds.Encapsulate(p); else { bounds = new Bounds(p, Vector3.zero); has = true; }
                }
            }
            return bounds;
        }

        public Transform Bone(HumanBodyBones bone) => Bones != null && Bones.TryGetValue(bone, out var t) ? t : null;

        /// <summary>Puts a weapon or shield in a hand (no id: empties it). The item is sized so its longest side is
        /// <paramref name="length"/> metres and hung on the hand bone; how each one sits in the fist is the holding work.</summary>
        public async Task Hold(bool right, string id, string url, float length)
        {
            var slot = right ? 0 : 1;
            Drop(slot);
            if (string.IsNullOrEmpty(id)) return;
            var hand = Bone(right ? HumanBodyBones.RightHand : HumanBodyBones.LeftHand);
            if (hand == null) throw new InvalidOperationException("the model has no " + (right ? "right" : "left") + " hand");
            if (string.IsNullOrEmpty(url)) throw new InvalidOperationException("no model file was given for " + id);

            var from = new GltfImport(logger: new ConsoleLogger());
            var settings = new ImportSettings { AnimationMethod = AnimationMethod.None, GenerateMipMaps = true, AnisotropicFilterLevel = 4 };
            if (!await from.Load(url, settings))
            {
                from.Dispose();
                throw new InvalidOperationException("the file for " + id + " could not be read");
            }
            var item = new GameObject(id);
            var instantiator = new GameObjectInstantiator(from, item.transform, settings: new InstantiationSettings { SceneObjectCreation = SceneObjectCreation.Never });
            var made = await from.InstantiateMainSceneAsync(instantiator);
            // The fighter may have left the yard, or the hand been given something else, while the file was on its way.
            if (!made || Root == null || held[slot] != null)
            {
                Object.Destroy(item);
                from.Dispose();
                if (!made) throw new InvalidOperationException("the model of " + id + " could not be built");
                return;
            }

            var size = Measure(item).size;
            var longest = Mathf.Max(size.x, size.y, size.z);
            var metres = length > 0f && longest > 1e-4f ? length / longest : 1f;
            item.transform.SetParent(hand, false);
            item.transform.localScale = Vector3.one * (metres / Mathf.Max(hand.lossyScale.x, 1e-6f));
            held[slot] = item;
            heldFrom[slot] = from;
        }

        void Drop(int slot)
        {
            if (held[slot] != null) Object.Destroy(held[slot]);
            heldFrom[slot]?.Dispose();
            held[slot] = null;
            heldFrom[slot] = null;
        }

        public void Dispose()
        {
            Drop(0);
            Drop(1);
            Mover?.Dispose();
            if (Root != null) Object.Destroy(Root);
            if (Avatar != null) Object.Destroy(Avatar);
            import?.Dispose();
        }
    }
}
