using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class BuildCourseInspectionScenes
{
    const string Folder = "Assets/OriginalCourses/";
    [MenuItem("Rally/Build course inspection scenes")]
    public static void Build()
    {
        foreach (string id in new[] { "fir_pass", "monza_stylized", "countryside", "alpine_snow" })
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var scenery = new GameObject("Original course artwork");
            // glTFast mirrors X. The game's physics bridge mirrors Z instead.
            scenery.transform.rotation = Quaternion.Euler(0, 180, 0);
            foreach (var file in new[] { Folder + id + ".glb", Folder + id + "-props.glb" })
            {
                if (!File.Exists(file)) continue;
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(file);
                if (!prefab) throw new IOException("Missing imported artwork: " + file);
                PrefabUtility.InstantiatePrefab(prefab, scenery.transform);
            }
            int renderers = scenery.GetComponentsInChildren<Renderer>(true).Length;
            if (renderers == 0) throw new IOException("No course renderers: " + id);
            var fixedCourse = new GameObject("Course collision");
            int count;
            using (var r = new BinaryReader(File.OpenRead("Assets/Resources/Courses/" + id + ".bytes")))
                count = MountainPhysicsComparison.LoadCourse(fixedCourse, r);
            // Save generated native meshes and materials so reopening the scene keeps its colliders.
            string asset = Folder + id + "-surfaces.asset";
            bool first = true;
            foreach (var collider in fixedCourse.GetComponentsInChildren<Collider>())
            {
                var surface = collider.sharedMaterial;
                surface.name = collider.name + " surface";
                if (first) { AssetDatabase.CreateAsset(surface, asset); first = false; }
                else AssetDatabase.AddObjectToAsset(surface, asset);
                if (collider is MeshCollider mc)
                {
                    mc.sharedMesh.name = collider.name;
                    AssetDatabase.AddObjectToAsset(mc.sharedMesh, asset);
                }
            }
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(46, -35, 0);
            var camera = new GameObject("Inspection camera").AddComponent<Camera>();
            Vector3 target = id == "monza_stylized" ? new Vector3(40, 0, -105)
                           : id == "countryside" ? new Vector3(-120, 7, 31) : scenery.GetComponentInChildren<Renderer>().bounds.center;
            camera.transform.position = target + new Vector3(-22, 15, -18);
            camera.transform.LookAt(target);
            camera.farClipPlane = 1500;
            string path = Folder + id + ".unity";
            AssetDatabase.SaveAssets();
            if (!EditorSceneManager.SaveScene(scene, path)) throw new IOException("Could not save " + path);
            var loaded = EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
            var root = Array.Find(loaded.GetRootGameObjects(), go => go.name == "Course collision");
            var colliders = root.GetComponentsInChildren<Collider>(true);
            if (colliders.Length != count) throw new IOException("Collider count mismatch: " + id);
            foreach (var col in colliders)
                if (!col.sharedMaterial || (col is MeshCollider mesh && !mesh.sharedMesh))
                    throw new IOException("Missing persisted data on " + col.name);
            Debug.Log($"COURSE_INSPECTED {id}: {renderers} renderers, {count} colliders");
        }
    }
}