using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace Reavers.Yard.Editor
{
    /// <summary>Turns the moves recorded on one fighter's own skeleton into human moves that play on every fighter.
    /// The source is a fighter model with its moves still in it (Assets/Yard/Source/moves.glb). For each frame the
    /// fighter is put in the recorded pose and Unity is asked what that pose is in human terms (how far each joint is
    /// bent); those numbers are the new move.</summary>
    public static class MoveBaker
    {
        public const string Source = "Assets/Yard/Source/moves.glb";
        public const string Folder = "Assets/Yard/Content/Moves";
        public const string Library = "Assets/Yard/Content/Moves.asset";
        const float Rate = 30f;

        static readonly HashSet<string> Loops = new HashSet<string> { "Walk", "Run", "Masculine idle", "Feminine idle" };

        [MenuItem("Reavers/Bake moves")]
        public static void Bake()
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(Source);
            if (prefab == null) throw new FileNotFoundException("The fighter model with the recorded moves is missing.", Source);
            var clips = AssetDatabase.LoadAllAssetsAtPath(Source).OfType<AnimationClip>().Where(c => !c.name.StartsWith("__")).ToList();
            if (clips.Count == 0) throw new InvalidDataException($"{Source} holds no moves. Convert it with --keep-moves.");

            var actor = Object.Instantiate(prefab);
            actor.name = "Baker";
            actor.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
            try
            {
                var all = actor.GetComponentsInChildren<Transform>(true);
                var rest = all.ToDictionary(t => t, t => (t.localPosition, t.localRotation, t.localScale));

                var bones = Skeleton.Find(actor.transform);
                Skeleton.StandInTPose(actor.transform, bones);
                var avatar = Skeleton.Build(actor.transform, bones);
                if (avatar == null) throw new InvalidDataException("The skeleton in the source model was not accepted as a human.");
                var handler = new HumanPoseHandler(avatar, actor.transform);

                Directory.CreateDirectory(Folder);
                var library = AssetDatabase.LoadAssetAtPath<MoveLibrary>(Library);
                if (library == null)
                {
                    library = ScriptableObject.CreateInstance<MoveLibrary>();
                    AssetDatabase.CreateAsset(library, Library);
                }
                library.moves.Clear();

                foreach (var clip in clips)
                {
                    var baked = BakeOne(clip, actor.transform, rest, handler);
                    var path = $"{Folder}/{Safe(clip.name)}.anim";
                    var old = AssetDatabase.LoadAssetAtPath<AnimationClip>(path);
                    if (old != null)
                    {
                        // Keep the file (and so its id) and replace what is in it.
                        EditorUtility.CopySerialized(baked, old);
                        Object.DestroyImmediate(baked);
                        baked = old;
                    }
                    else AssetDatabase.CreateAsset(baked, path);
                    library.moves.Add(new MoveLibrary.Move { name = clip.name, clip = baked, loops = Loops.Contains(clip.name) });
                    Debug.Log($"Baked move \"{clip.name}\": {clip.length:0.00} s, human = {baked.isHumanMotion}");
                }
                handler.Dispose();
                EditorUtility.SetDirty(library);
                AssetDatabase.SaveAssets();
            }
            finally
            {
                Object.DestroyImmediate(actor);
            }
        }

        static AnimationClip BakeOne(AnimationClip clip, Transform root, Dictionary<Transform, (Vector3, Quaternion, Vector3)> rest, HumanPoseHandler handler)
        {
            // The recorded curves, gathered per bone.
            var tracks = new Dictionary<Transform, Track>();
            foreach (var binding in AnimationUtility.GetCurveBindings(clip))
            {
                if (binding.type != typeof(Transform)) continue;
                var bone = string.IsNullOrEmpty(binding.path) ? root : root.Find(binding.path);
                if (bone == null) continue;
                if (!tracks.TryGetValue(bone, out var track)) tracks[bone] = track = new Track();
                track.Add(binding.propertyName, AnimationUtility.GetEditorCurve(clip, binding));
            }

            var frames = Mathf.Max(2, Mathf.CeilToInt(clip.length * Rate) + 1);
            var muscles = HumanTrait.MuscleCount;
            var keys = new Keyframe[7 + muscles][];
            for (var i = 0; i < keys.Length; i++) keys[i] = new Keyframe[frames];
            var pose = new HumanPose();
            var last = Quaternion.identity;

            for (var f = 0; f < frames; f++)
            {
                var time = Mathf.Min(f / Rate, clip.length);
                foreach (var pair in rest)
                {
                    pair.Key.localPosition = pair.Value.Item1;
                    pair.Key.localRotation = pair.Value.Item2;
                    pair.Key.localScale = pair.Value.Item3;
                }
                foreach (var pair in tracks) pair.Value.Apply(pair.Key, time);

                handler.GetHumanPose(ref pose);
                var q = pose.bodyRotation;
                if (f > 0 && Quaternion.Dot(q, last) < 0f) q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
                last = q;
                keys[0][f] = new Keyframe(time, pose.bodyPosition.x);
                keys[1][f] = new Keyframe(time, pose.bodyPosition.y);
                keys[2][f] = new Keyframe(time, pose.bodyPosition.z);
                keys[3][f] = new Keyframe(time, q.x);
                keys[4][f] = new Keyframe(time, q.y);
                keys[5][f] = new Keyframe(time, q.z);
                keys[6][f] = new Keyframe(time, q.w);
                for (var m = 0; m < muscles; m++) keys[7 + m][f] = new Keyframe(time, pose.muscles[m]);
            }

            var baked = new AnimationClip { name = clip.name, frameRate = Rate };
            string[] body = { "RootT.x", "RootT.y", "RootT.z", "RootQ.x", "RootQ.y", "RootQ.z", "RootQ.w" };
            for (var i = 0; i < keys.Length; i++)
            {
                var curve = new AnimationCurve(keys[i]);
                for (var k = 0; k < curve.length; k++) curve.SmoothTangents(k, 0f);
                var property = i < 7 ? body[i] : MuscleProperty(HumanTrait.MuscleName[i - 7]);
                AnimationUtility.SetEditorCurve(baked, EditorCurveBinding.FloatCurve("", typeof(Animator), property), curve);
            }

            var settings = AnimationUtility.GetAnimationClipSettings(baked);
            settings.loopTime = Loops.Contains(clip.name);
            settings.stopTime = clip.length;
            // Everything stays in the pose: the fighter is moved by the page, never by a move.
            settings.loopBlendOrientation = true; settings.keepOriginalOrientation = true;
            settings.loopBlendPositionY = true; settings.keepOriginalPositionY = true;
            settings.loopBlendPositionXZ = true; settings.keepOriginalPositionXZ = true;
            AnimationUtility.SetAnimationClipSettings(baked, settings);
            return baked;
        }

        // Unity names a finger's muscle one way in its list and another way on a move's curves.
        static string MuscleProperty(string muscle)
        {
            foreach (var side in new[] { "Left", "Right" })
            {
                foreach (var finger in new[] { "Thumb", "Index", "Middle", "Ring", "Little" })
                {
                    var prefix = $"{side} {finger} ";
                    if (muscle.StartsWith(prefix)) return $"{side}Hand.{finger}.{muscle.Substring(prefix.Length)}";
                }
            }
            return muscle;
        }

        static string Safe(string name) => string.Concat(name.Select(c => char.IsLetterOrDigit(c) ? c : '-')).Trim('-');

        sealed class Track
        {
            readonly AnimationCurve[] position = new AnimationCurve[3], rotation = new AnimationCurve[4], scale = new AnimationCurve[3];

            public void Add(string property, AnimationCurve curve)
            {
                var axis = "xyzw".IndexOf(property[property.Length - 1]);
                if (axis < 0) return;
                if (property.Contains("LocalRotation") || property.Contains("localRotation")) rotation[axis] = curve;
                else if (axis < 3 && (property.Contains("LocalPosition") || property.Contains("localPosition"))) position[axis] = curve;
                else if (axis < 3 && (property.Contains("LocalScale") || property.Contains("localScale"))) scale[axis] = curve;
            }

            public void Apply(Transform bone, float time)
            {
                if (position[0] != null && position[1] != null && position[2] != null)
                    bone.localPosition = new Vector3(position[0].Evaluate(time), position[1].Evaluate(time), position[2].Evaluate(time));
                if (rotation[0] != null && rotation[1] != null && rotation[2] != null && rotation[3] != null)
                {
                    var q = new Quaternion(rotation[0].Evaluate(time), rotation[1].Evaluate(time), rotation[2].Evaluate(time), rotation[3].Evaluate(time));
                    var length = Mathf.Sqrt(Quaternion.Dot(q, q));
                    if (length > 1e-6f) bone.localRotation = new Quaternion(q.x / length, q.y / length, q.z / length, q.w / length);
                }
                if (scale[0] != null && scale[1] != null && scale[2] != null)
                    bone.localScale = new Vector3(scale[0].Evaluate(time), scale[1].Evaluate(time), scale[2].Evaluate(time));
            }
        }
    }
}
