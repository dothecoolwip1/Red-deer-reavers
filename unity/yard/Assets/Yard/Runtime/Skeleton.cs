using System.Collections.Generic;
using UnityEngine;

namespace Reavers.Yard
{
    /// <summary>Turns a fighter's own skeleton (the biped rig Tripo gives every model) into a Unity human, so one set of
    /// moves plays on every fighter whatever their build. Done when a fighter loads, which is why a new fighter is a new
    /// model file and not a new Unity build.</summary>
    public static class Skeleton
    {
        // Tripo's bone names and the human bone each one is.
        static readonly (string bone, HumanBodyBones human)[] Names =
        {
            ("Hip", HumanBodyBones.Hips), ("Waist", HumanBodyBones.Spine), ("Spine01", HumanBodyBones.Chest),
            ("Spine02", HumanBodyBones.UpperChest), ("NeckTwist01", HumanBodyBones.Neck), ("Head", HumanBodyBones.Head),
            ("L_Clavicle", HumanBodyBones.LeftShoulder), ("L_Upperarm", HumanBodyBones.LeftUpperArm),
            ("L_Forearm", HumanBodyBones.LeftLowerArm), ("L_Hand", HumanBodyBones.LeftHand),
            ("R_Clavicle", HumanBodyBones.RightShoulder), ("R_Upperarm", HumanBodyBones.RightUpperArm),
            ("R_Forearm", HumanBodyBones.RightLowerArm), ("R_Hand", HumanBodyBones.RightHand),
            ("L_Thigh", HumanBodyBones.LeftUpperLeg), ("L_Calf", HumanBodyBones.LeftLowerLeg),
            ("L_Foot", HumanBodyBones.LeftFoot), ("L_ToeBase", HumanBodyBones.LeftToes),
            ("R_Thigh", HumanBodyBones.RightUpperLeg), ("R_Calf", HumanBodyBones.RightLowerLeg),
            ("R_Foot", HumanBodyBones.RightFoot), ("R_ToeBase", HumanBodyBones.RightToes),
            ("L_Thumb1", HumanBodyBones.LeftThumbProximal), ("L_Thumb2", HumanBodyBones.LeftThumbIntermediate), ("L_Thumb3", HumanBodyBones.LeftThumbDistal),
            ("L_Index1", HumanBodyBones.LeftIndexProximal), ("L_Index2", HumanBodyBones.LeftIndexIntermediate), ("L_Index3", HumanBodyBones.LeftIndexDistal),
            ("L_Mid1", HumanBodyBones.LeftMiddleProximal), ("L_Mid2", HumanBodyBones.LeftMiddleIntermediate), ("L_Mid3", HumanBodyBones.LeftMiddleDistal),
            ("L_Ring1", HumanBodyBones.LeftRingProximal), ("L_Ring2", HumanBodyBones.LeftRingIntermediate), ("L_Ring3", HumanBodyBones.LeftRingDistal),
            ("L_Pinky1", HumanBodyBones.LeftLittleProximal), ("L_Pinky2", HumanBodyBones.LeftLittleIntermediate), ("L_Pinky3", HumanBodyBones.LeftLittleDistal),
            ("R_Thumb1", HumanBodyBones.RightThumbProximal), ("R_Thumb2", HumanBodyBones.RightThumbIntermediate), ("R_Thumb3", HumanBodyBones.RightThumbDistal),
            ("R_Index1", HumanBodyBones.RightIndexProximal), ("R_Index2", HumanBodyBones.RightIndexIntermediate), ("R_Index3", HumanBodyBones.RightIndexDistal),
            ("R_Mid1", HumanBodyBones.RightMiddleProximal), ("R_Mid2", HumanBodyBones.RightMiddleIntermediate), ("R_Mid3", HumanBodyBones.RightMiddleDistal),
            ("R_Ring1", HumanBodyBones.RightRingProximal), ("R_Ring2", HumanBodyBones.RightRingIntermediate), ("R_Ring3", HumanBodyBones.RightRingDistal),
            ("R_Pinky1", HumanBodyBones.RightLittleProximal), ("R_Pinky2", HumanBodyBones.RightLittleIntermediate), ("R_Pinky3", HumanBodyBones.RightLittleDistal)
        };

        /// <summary>The bones of one fighter by their human name.</summary>
        public static Dictionary<HumanBodyBones, Transform> Find(Transform root)
        {
            var byName = new Dictionary<string, Transform>();
            foreach (var t in root.GetComponentsInChildren<Transform>(true))
            {
                if (!byName.ContainsKey(t.name)) byName.Add(t.name, t);
            }
            var bones = new Dictionary<HumanBodyBones, Transform>();
            foreach (var (bone, human) in Names)
            {
                if (byName.TryGetValue(bone, out var t)) bones[human] = t;
            }
            return bones;
        }

        /// <summary>Stands the fighter in the pose Unity measures every move from: arms straight out to the sides with the
        /// palms down, legs straight down, feet forward. The models arrive close to it (arms a little low and bent), and
        /// whatever is left over would show up as the same offset in every move.</summary>
        public static void StandInTPose(Transform root, Dictionary<HumanBodyBones, Transform> bones)
        {
            if (!bones.TryGetValue(HumanBodyBones.LeftUpperArm, out var leftArm) || !bones.TryGetValue(HumanBodyBones.RightUpperArm, out var rightArm)) return;
            var up = root.up;
            var left = Vector3.ProjectOnPlane(leftArm.position - rightArm.position, up).normalized;
            var forward = Vector3.Cross(up, left);

            Arm(bones, HumanBodyBones.LeftUpperArm, HumanBodyBones.LeftLowerArm, HumanBodyBones.LeftHand, HumanBodyBones.LeftMiddleProximal,
                HumanBodyBones.LeftIndexProximal, HumanBodyBones.LeftLittleProximal, left, forward);
            Arm(bones, HumanBodyBones.RightUpperArm, HumanBodyBones.RightLowerArm, HumanBodyBones.RightHand, HumanBodyBones.RightMiddleProximal,
                HumanBodyBones.RightIndexProximal, HumanBodyBones.RightLittleProximal, -left, forward);
            Leg(bones, HumanBodyBones.LeftUpperLeg, HumanBodyBones.LeftLowerLeg, HumanBodyBones.LeftFoot, HumanBodyBones.LeftToes, up, forward);
            Leg(bones, HumanBodyBones.RightUpperLeg, HumanBodyBones.RightLowerLeg, HumanBodyBones.RightFoot, HumanBodyBones.RightToes, up, forward);
        }

        static void Arm(Dictionary<HumanBodyBones, Transform> bones, HumanBodyBones upper, HumanBodyBones lower, HumanBodyBones hand,
            HumanBodyBones middle, HumanBodyBones index, HumanBodyBones little, Vector3 out_, Vector3 forward)
        {
            if (!bones.TryGetValue(upper, out var u) || !bones.TryGetValue(lower, out var l) || !bones.TryGetValue(hand, out var h)) return;
            Aim(u, l.position, out_);
            Aim(l, h.position, out_);
            if (bones.TryGetValue(middle, out var m)) Aim(h, m.position, out_);
            // Palm down: with the arm straight out, the index knuckle sits forward of the little-finger knuckle.
            if (bones.TryGetValue(index, out var i) && bones.TryGetValue(little, out var p))
            {
                var across = Vector3.ProjectOnPlane(i.position - p.position, out_);
                if (across.sqrMagnitude > 1e-8f) h.rotation = Quaternion.FromToRotation(across, forward) * h.rotation;
            }
        }

        static void Leg(Dictionary<HumanBodyBones, Transform> bones, HumanBodyBones upper, HumanBodyBones lower, HumanBodyBones foot,
            HumanBodyBones toes, Vector3 up, Vector3 forward)
        {
            if (!bones.TryGetValue(upper, out var u) || !bones.TryGetValue(lower, out var l) || !bones.TryGetValue(foot, out var f)) return;
            Aim(u, l.position, -up);
            Aim(l, f.position, -up);
            if (bones.TryGetValue(toes, out var t))
            {
                var along = Vector3.ProjectOnPlane(t.position - f.position, up);
                if (along.sqrMagnitude > 1e-8f) f.rotation = Quaternion.FromToRotation(along, forward) * f.rotation;
            }
        }

        // Turns a bone, by the shortest way, so that the point it leads to lies in the given direction from it.
        static void Aim(Transform bone, Vector3 toward, Vector3 direction)
        {
            var now = toward - bone.position;
            if (now.sqrMagnitude < 1e-10f) return;
            bone.rotation = Quaternion.FromToRotation(now, direction) * bone.rotation;
        }

        /// <summary>Builds the Unity human for a fighter standing in the T-pose. Null, with the reason logged, if Unity will
        /// not take the skeleton.</summary>
        public static Avatar Build(Transform root, Dictionary<HumanBodyBones, Transform> bones)
        {
            var human = new List<HumanBone>();
            foreach (var pair in bones)
            {
                human.Add(new HumanBone
                {
                    boneName = pair.Value.name,
                    humanName = HumanTrait.BoneName[(int)pair.Key],
                    limit = new HumanLimit { useDefaultValues = true }
                });
            }
            var skeleton = new List<SkeletonBone>();
            foreach (var t in root.GetComponentsInChildren<Transform>(true))
            {
                skeleton.Add(new SkeletonBone { name = t.name, position = t.localPosition, rotation = t.localRotation, scale = t.localScale });
            }
            var description = new HumanDescription
            {
                human = human.ToArray(),
                skeleton = skeleton.ToArray(),
                upperArmTwist = 0.5f, lowerArmTwist = 0.5f, upperLegTwist = 0.5f, lowerLegTwist = 0.5f,
                armStretch = 0.05f, legStretch = 0.05f, feetSpacing = 0f, hasTranslationDoF = false
            };
            var avatar = AvatarBuilder.BuildHumanAvatar(root.gameObject, description);
            avatar.name = root.name + " human";
            if (!avatar.isValid || !avatar.isHuman)
            {
                Debug.LogError($"Unity did not accept the skeleton of {root.name} as a human ({bones.Count} bones matched).");
                return null;
            }
            return avatar;
        }
    }
}
