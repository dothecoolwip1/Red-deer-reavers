using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace Reavers.Yard.Editor
{
    /// <summary>Builds the yard for the website. From the command line:
    /// Unity -batchmode -projectPath unity/yard -executeMethod Reavers.Yard.Editor.YardBuild.Web -quit
    /// Add -yardOut &lt;folder&gt; for where it goes, -yardQuick for a fast, larger build while working on it, and
    /// -yardVersion &lt;text&gt; to stamp it. Beside the build it writes yard.json, which tells the page what the files are called.</summary>
    public static class YardBuild
    {
        [MenuItem("Reavers/Build for the website")]
        public static void Web()
        {
            var output = Argument("-yardOut") ?? "Build/web";
            var quick = Array.IndexOf(Environment.GetCommandLineArgs(), "-yardQuick") >= 0;
            var target = NamedBuildTarget.WebGL;

            PlayerSettings.SetIl2CppCodeGeneration(target, Il2CppCodeGeneration.OptimizeSize);
            PlayerSettings.SetManagedStrippingLevel(target, ManagedStrippingLevel.High);
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.stripUnusedMeshComponents = true;
            PlayerSettings.runInBackground = false;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.nameFilesAsHashes = false;
            PlayerSettings.WebGL.decompressionFallback = false;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.exceptionSupport = quick ? WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly : WebGLExceptionSupport.None;
            PlayerSettings.WebGL.debugSymbolMode = WebGLDebugSymbolMode.Off;
            PlayerSettings.WebGL.initialMemorySize = 96;
            PlayerSettings.WebGL.memoryGrowthMode = WebGLMemoryGrowthMode.Geometric;
            PlayerSettings.WebGL.maximumMemorySize = 1024;
            UnityEditor.WebGL.UserBuildSettings.codeOptimization =
                quick ? UnityEditor.WebGL.WasmCodeOptimization.BuildTimes : UnityEditor.WebGL.WasmCodeOptimization.DiskSizeLTO;
            AssetDatabase.SaveAssets();

            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { "Assets/Yard/Yard.unity" },
                locationPathName = output,
                target = BuildTarget.WebGL,
                options = BuildOptions.None
            });
            var summary = report.summary;
            Debug.Log($"Yard web build: {summary.result}, {summary.totalSize / 1048576f:0.0} MB, {summary.totalTime.TotalMinutes:0.0} min, " +
                      $"{summary.totalErrors} errors, {summary.totalWarnings} warnings, to {summary.outputPath}");
            if (summary.result == BuildResult.Succeeded) WriteList(output);
            if (Application.isBatchMode) EditorApplication.Exit(summary.result == BuildResult.Succeeded ? 0 : 1);
        }

        // yard.json: the names of the build's four files, which change with how it was packed (.br, .gz or neither).
        static void WriteList(string output)
        {
            string loader = "", data = "", framework = "", code = "";
            foreach (var path in Directory.GetFiles(Path.Combine(output, "Build")))
            {
                var name = Path.GetFileName(path);
                if (name.EndsWith(".loader.js")) loader = name;
                else if (name.Contains(".framework.js")) framework = name;
                else if (name.Contains(".data")) data = name;
                else if (name.Contains(".wasm")) code = name;
            }
            var version = Argument("-yardVersion") ?? DateTime.UtcNow.ToString("yyyyMMddHHmm");
            File.WriteAllText(Path.Combine(output, "yard.json"),
                $"{{\"loader\":\"{loader}\",\"data\":\"{data}\",\"framework\":\"{framework}\",\"code\":\"{code}\",\"version\":\"{version}\"}}\n");
            Debug.Log($"Yard web build: files listed in {Path.Combine(output, "yard.json")} ({loader}, {data}, {framework}, {code})");
        }

        static string Argument(string name)
        {
            var args = Environment.GetCommandLineArgs();
            var at = Array.IndexOf(args, name);
            return at >= 0 && at + 1 < args.Length ? args[at + 1] : null;
        }
    }
}
