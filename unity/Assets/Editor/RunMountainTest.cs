using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;

public static class RunMountainTest {
    [MenuItem("Rally/Run Fir Pass physics comparison")]
    public static void Run() {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var result=MountainPhysicsComparison.Run();string json=JsonUtility.ToJson(result,true);
        string dir=Path.Combine(Path.GetDirectoryName(Application.dataPath),"Measurements");
        Directory.CreateDirectory(dir);File.WriteAllText(Path.Combine(dir,"unity-editor.json"),json);
        Debug.Log(json);
    }
}
