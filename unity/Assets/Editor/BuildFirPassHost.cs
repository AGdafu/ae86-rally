using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
public static class BuildFirPassHost {
    public static void Build() {
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var host=new GameObject("FirPassPhysics").AddComponent<FirPassPhysicsHost>();
        host.rally1Model=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Rally1Original/Rally1.prefab");
        host.ae86Model=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/AE86Original/AE86.prefab");
        host.feModel=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/FEOriginal/FE.prefab");
        string path="Assets/FirPassHost.unity";EditorSceneManager.SaveScene(scene,path);
        PlayerSettings.companyName="AE86 Rally";PlayerSettings.productName="Rally1 Fir Pass";
        PlayerSettings.WebGL.compressionFormat=WebGLCompressionFormat.Disabled;
        var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{scenes=new[]{path},locationPathName="WebFirPassPhysics",target=BuildTarget.WebGL,options=BuildOptions.None});
        if(report.summary.result!=BuildResult.Succeeded)throw new System.Exception(report.summary.result.ToString());
    }
}
