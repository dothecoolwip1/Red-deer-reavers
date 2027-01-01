using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace Reavers.Yard
{
    /// <summary>Plays moves on one fighter and blends from each into the next. A move that does not loop hands back to the
    /// fighter's idle when it ends.</summary>
    public sealed class Mover
    {
        const float Blend = 0.25f;

        sealed class Track
        {
            public AnimationClipPlayable playable;
            public MoveLibrary.Move move;
            public float weight, target;
        }

        readonly PlayableGraph graph;
        readonly AnimationMixerPlayable mixer;
        readonly List<Track> tracks = new List<Track>();
        MoveLibrary.Move idle;
        Track now;

        public string Playing => now != null ? now.move.name : "";
        public System.Action<string> Changed;

        public Mover(Animator animator)
        {
            graph = PlayableGraph.Create("Fighter moves");
            graph.SetTimeUpdateMode(DirectorUpdateMode.GameTime);
            mixer = AnimationMixerPlayable.Create(graph, 0);
            AnimationPlayableOutput.Create(graph, "Fighter", animator).SetSourcePlayable(mixer);
            graph.Play();
        }

        public void SetIdle(MoveLibrary.Move move)
        {
            idle = move;
            if (now == null || now.move.loops) Play(move);
        }

        public void Play(MoveLibrary.Move move)
        {
            if (move.clip == null) return;
            if (now != null && now.move.clip == move.clip && move.loops) return;
            foreach (var t in tracks) t.target = 0f;
            var playable = AnimationClipPlayable.Create(graph, move.clip);
            playable.SetApplyFootIK(false);
            playable.SetApplyPlayableIK(false);
            if (!move.loops) playable.SetDuration(move.clip.length);
            var first = tracks.Count == 0;
            mixer.AddInput(playable, 0, first ? 1f : 0f);
            now = new Track { playable = playable, move = move, weight = first ? 1f : 0f, target = 1f };
            tracks.Add(now);
            Changed?.Invoke(move.name);
        }

        /// <summary>Call once a frame.</summary>
        public void Update(float dt)
        {
            if (now != null && !now.move.loops && idle.clip != null && now.playable.GetTime() >= now.move.clip.length - Blend) Play(idle);

            var step = dt / Blend;
            for (var i = tracks.Count - 1; i >= 0; i--)
            {
                var t = tracks[i];
                t.weight = Mathf.MoveTowards(t.weight, t.target, step);
                if (t.weight <= 0f && t.target <= 0f)
                {
                    mixer.DisconnectInput(i);
                    t.playable.Destroy();
                    tracks.RemoveAt(i);
                    // Close the gap so that inputs and tracks stay in step.
                    for (var j = i; j < tracks.Count; j++)
                    {
                        mixer.DisconnectInput(j + 1);
                        mixer.ConnectInput(j, tracks[j].playable, 0);
                    }
                    mixer.SetInputCount(tracks.Count);
                }
            }
            // Weights always add up to one, so a half-blended pose never sinks toward the rest pose.
            var total = 0f;
            foreach (var t in tracks) total += t.weight;
            for (var i = 0; i < tracks.Count; i++) mixer.SetInputWeight(i, total > 0f ? tracks[i].weight / total : 0f);
        }

        public void Dispose()
        {
            if (graph.IsValid()) graph.Destroy();
        }
    }
}
