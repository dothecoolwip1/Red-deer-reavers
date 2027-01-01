using System.Runtime.InteropServices;
using UnityEngine;

namespace Reavers.Yard
{
    /// <summary>What Unity tells the page: "ready", "fighter", "move", "error". The page's buttons stay ordinary HTML and
    /// talk back through SendMessage("Yard", ...), so the site keeps its own look and its screen-reader support.</summary>
    public static class Bridge
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void ReaversYardEmit(string type, string json);
#endif

        public static void Emit(string type, string json = "{}")
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            ReaversYardEmit(type, json);
#else
            Debug.Log($"[yard] {type} {json}");
#endif
        }

        public static void Error(string what)
        {
            Debug.LogError(what);
            Emit("error", JsonUtility.ToJson(new Note { text = what }));
        }

        [System.Serializable] public struct Note { public string text; }
    }
}
