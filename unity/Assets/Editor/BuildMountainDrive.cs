using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
public static class BuildMountainDrive {
    public static void Build() {
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        new GameObject("Rally1Drive").AddComponent<MountainDrive>();
        string path="Assets/FirPassDrive.unity";EditorSceneManager.SaveScene(scene,path);
        PlayerSettings.companyName="AE86 Rally";PlayerSettings.productName="Rally1 Fir Pass";
        PlayerSettings.WebGL.compressionFormat=WebGLCompressionFormat.Disabled;
        var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{scenes=new[]{path},locationPathName="WebDrive",target=BuildTarget.WebGL,options=BuildOptions.None});
        if(report.summary.result!=BuildResult.Succeeded)throw new System.Exception(report.summary.result.ToString());
    }
}
