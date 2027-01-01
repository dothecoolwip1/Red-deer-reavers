using System.Collections.Generic;
using System.Threading.Tasks;
using GLTFast;
using GLTFast.Logging;
using UnityEngine;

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

        public void Dispose()
        {
            Mover?.Dispose();
            if (Root != null) Object.Destroy(Root);
            if (Avatar != null) Object.Destroy(Avatar);
            import?.Dispose();
        }
    }
}
