using System;
using System.Collections.Generic;
using UnityEngine;

namespace Reavers.Yard
{
    /// <summary>The moves the page can ask for, by the name on the button. Made in the editor (Reavers/Bake moves) as
    /// human moves, so they play on any fighter.</summary>
    public sealed class MoveLibrary : ScriptableObject
    {
        [Serializable]
        public struct Move
        {
            public string name;
            public AnimationClip clip;
            public bool loops;
        }

        public List<Move> moves = new List<Move>();

        public bool TryGet(string name, out Move move)
        {
            foreach (var m in moves)
            {
                if (string.Equals(m.name, name, StringComparison.OrdinalIgnoreCase)) { move = m; return true; }
            }
            move = default;
            return false;
        }
    }
}
