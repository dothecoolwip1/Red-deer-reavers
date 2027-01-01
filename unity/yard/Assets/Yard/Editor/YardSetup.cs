using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Reavers.Yard.Editor
{
    /// <summary>Makes everything the yard needs that is not a script: the moves, the floor, the reflections, and the one
    /// scene. Safe to run again; it replaces what it made last time. Run it from the menu or from the command line:
    /// Unity -batchmode -projectPath unity/yard -executeMethod Reavers.Yard.Editor.YardSetup.Run -quit</summary>
    public static class YardSetup
    {
        const string Content = "Assets/Yard/Content";
        const string Scene = "Assets/Yard/Yard.unity";
        const string Studio = "Assets/Yard/Source/studio.png";

        [MenuItem("Reavers/Set up the yard")]
        public static void Run()
        {
            Directory.CreateDirectory(Content);
            AssetDatabase.Refresh();
            MoveBaker.Bake();

            var floor = Floor();
            var reflections = Reflections();
            var keep = LoaderMaterials();

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var yard = new GameObject("Yard").AddComponent<Yard>();
            yard.moves = AssetDatabase.LoadAssetAtPath<MoveLibrary>(MoveBaker.Library);
            yard.floorMaterial = floor;
            yard.reflections = reflections;
            yard.keepInBuild = keep;
            EditorSceneManager.SaveScene(scene, Scene);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Scene, true) };

            PlayerSettings.companyName = "Red Deer Reavers";
            PlayerSettings.productName = "Reavers yard";
            AssetDatabase.SaveAssets();
            Debug.Log($"Yard set up: {yard.moves.moves.Count} moves, {keep.Length} loader materials kept, reflections {(reflections != null ? "yes" : "no")}.");
        }

        static Material Floor()
        {
            var path = Content + "/Floor.mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (material == null)
            {
                material = new Material(Shader.Find("Universal Render Pipeline/Lit"));
                AssetDatabase.CreateAsset(material, path);
            }
            material.SetColor("_BaseColor", new Color(0.055f, 0.045f, 0.042f));
            material.SetFloat("_Smoothness", 0.28f);
            material.SetFloat("_Metallic", 0f);
            EditorUtility.SetDirty(material);
            return material;
        }

        // The picture of a lit room that polished steel reflects. A flat picture of the whole room all round, which Unity
        // folds into a cube and blurs for rougher metal.
        static Cubemap Reflections()
        {
            if (!File.Exists(Studio)) return null;
            var importer = (TextureImporter)AssetImporter.GetAtPath(Studio);
            if (importer.textureShape != TextureImporterShape.TextureCube)
            {
                var settings = new TextureImporterSettings();
                importer.ReadTextureSettings(settings);
                settings.textureShape = TextureImporterShape.TextureCube;
                settings.generateCubemap = TextureImporterGenerateCubemap.Cylindrical;
                settings.cubemapConvolution = TextureImporterCubemapConvolution.Specular;
                settings.mipmapEnabled = true;
                settings.sRGBTexture = true;
                importer.SetTextureSettings(settings);
                importer.maxTextureSize = 512;
                importer.SaveAndReimport();
            }
            return AssetDatabase.LoadAssetAtPath<Cubemap>(Studio);
        }

        // Fighters and gear are loaded from their own files while the page runs, with the loader's own shader. A build only
        // carries the shader versions something in it uses, so the yard holds on to the materials of the models the editor
        // imported: same kind of material, so the same shader versions.
        static Material[] LoaderMaterials()
        {
            var found = new List<Material>();
            foreach (var guid in AssetDatabase.FindAssets("t:GameObject", new[] { "Assets/Yard/Source" }))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                found.AddRange(AssetDatabase.LoadAllAssetsAtPath(path).OfType<Material>());
            }
            return found.ToArray();
        }
    }
}
