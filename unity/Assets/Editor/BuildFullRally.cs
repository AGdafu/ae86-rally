using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

public static class BuildFullRally {
    const string Root="Assets/FullGame/";
    static T Asset<T>(string path) where T:UnityEngine.Object {
        return AssetDatabase.LoadAssetAtPath<T>(path) ?? throw new IOException("Missing "+path);
    }
    static Material Surface(string tex){
        string path=Root+"Baked/"+(tex==""?"paint":tex)+".mat";
        var mat=AssetDatabase.LoadAssetAtPath<Material>(path);
        if(!mat){mat=new Material(Shader.Find("Rally/Full course"));if(tex!="")mat.mainTexture=Asset<Texture2D>(Root+tex+".png");AssetDatabase.CreateAsset(mat,path);}
        return mat;
    }
    static string Bake(string id){
        string output=Root+"Baked/"+id+"_race.unity",geometry=Root+"Baked/"+id+".asset";
        string input="NativeSource/FullGame/"+id+".batch";
        var inputDate=File.GetLastWriteTimeUtc(input);
        if(id=="monza_stylized"&&File.GetLastWriteTimeUtc("NativeSource/FullGame/envelope.batch")>inputDate)inputDate=File.GetLastWriteTimeUtc("NativeSource/FullGame/envelope.batch");
        if(File.Exists(output)&&File.Exists(geometry)&&File.GetLastWriteTimeUtc(output)>inputDate)return output;
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        using(var r=new BinaryReader(File.OpenRead(input))){
            int chunks=r.ReadInt32();
            for(int i=0;i<chunks;i++){
                string tex=Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32()));int nv=r.ReadInt32(),ni=r.ReadInt32();
                var positions=new Vector3[nv];var normals=new Vector3[nv];var uv=new Vector2[nv];var colors=new Color32[nv];
                for(int j=0;j<nv;j++){
                    positions[j]=new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());normals[j]=new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
                    uv[j]=new Vector2(r.ReadSingle(),r.ReadSingle());colors[j]=new Color32(r.ReadByte(),r.ReadByte(),r.ReadByte(),r.ReadByte());
                }
                int[] indices=new int[ni];Buffer.BlockCopy(r.ReadBytes(ni*4),0,indices,0,ni*4);
                var mesh=new Mesh{name=id+" "+i,indexFormat=nv>65535?IndexFormat.UInt32:IndexFormat.UInt16};
                mesh.vertices=positions;mesh.normals=normals;mesh.uv=uv;mesh.colors32=colors;mesh.triangles=indices;
                if(i==0)AssetDatabase.CreateAsset(mesh,geometry);else AssetDatabase.AddObjectToAsset(mesh,geometry);
                var obj=new GameObject(mesh.name);obj.AddComponent<MeshFilter>().sharedMesh=mesh;var renderer=obj.AddComponent<MeshRenderer>();
                renderer.sharedMaterial=Surface(tex);renderer.shadowCastingMode=ShadowCastingMode.Off;renderer.receiveShadows=false;
                renderer.lightProbeUsage=LightProbeUsage.Off;renderer.reflectionProbeUsage=ReflectionProbeUsage.Off;
            }
        }
        if(id=="monza_stylized")BakeOriginalVisuals.Enclosure();
        if(id=="fir_pass")BakeOriginalVisuals.Fir();
        if(id=="countryside")BakeOriginalVisuals.Wheat();
        AssetDatabase.SaveAssets();EditorSceneManager.SaveScene(scene,output);return output;
    }
    [MenuItem("Rally/Build full Unity game")]
    public static void Build(){
        if(!AssetDatabase.IsValidFolder(Root+"Baked"))AssetDatabase.CreateFolder("Assets/FullGame","Baked");
        var scenes=new List<string>();foreach(string id in FullRallyGame.Ids)scenes.Add(Bake(id));
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var game=new GameObject("AE86 Rally").AddComponent<FullRallyGame>();
        var camera=new GameObject("Chase camera").AddComponent<Camera>();camera.tag="MainCamera";camera.clearFlags=CameraClearFlags.SolidColor;camera.cullingMask=0;
        camera.fieldOfView=48;camera.nearClipPlane=.10f;camera.allowHDR=false;
        var sun=new GameObject("Course sun").AddComponent<Light>();sun.type=LightType.Directional;sun.shadowCustomResolution=1024;
        game.routeFiles=Array.ConvertAll(FullRallyGame.Ids,id=>Asset<TextAsset>(Root+id+".json"));
        game.covers=Array.ConvertAll(FullRallyGame.Ids,id=>Asset<Texture2D>(Root+id+"_cover.jpg"));
        game.models=new[]{Asset<GameObject>("Assets/AE86Original/AE86.prefab"),Asset<GameObject>("Assets/Rally1Original/Rally1.prefab"),Asset<GameObject>("Assets/FEOriginal/FE.prefab")};
        game.interfaceFont=Asset<Font>(Root+"RallyUI.otf");
        game.routeMaps=Array.ConvertAll(FullRallyGame.Ids,id=>Asset<Texture2D>(Root+id+"_hud.png"));
        game.mapData=Asset<TextAsset>(Root+"mapBounds.json");
        game.originalSky=BakeOriginalVisuals.MaterialAsset("original-sky","Rally/Original sky");
        game.originalSky.SetTexture("_Cloud",Asset<Texture2D>(Root+"MeadowClouds.png"));EditorUtility.SetDirty(game.originalSky);
        game.originalCar=BakeOriginalVisuals.MaterialAsset("original-car","Rally/Original full-game paint");
        game.carCovers=Array.ConvertAll(new[]{"ae86","rally1","fe"},id=>Asset<Texture2D>(Root+id+"_car.jpg"));
        string rain=Root+"Baked/rain.mat";game.rainMaterial=AssetDatabase.LoadAssetAtPath<Material>(rain);
        if(!game.rainMaterial){game.rainMaterial=new Material(Shader.Find("Rally/Full rain"));AssetDatabase.CreateAsset(game.rainMaterial,rain);}
        string shade=Root+"Baked/contact.mat";game.contactMaterial=AssetDatabase.LoadAssetAtPath<Material>(shade);
        if(!game.contactMaterial){game.contactMaterial=new Material(Shader.Find("Rally/Contact shade"));AssetDatabase.CreateAsset(game.contactMaterial,shade);}
        string boot=Root+"FullRally.unity";EditorSceneManager.SaveScene(scene,boot);scenes.Insert(0,boot);
        PlayerSettings.companyName="AE86 Rally";PlayerSettings.productName="AE86 Rally";
        PlayerSettings.WebGL.template="PROJECT:FullGame";PlayerSettings.WebGL.compressionFormat=WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback=true;PlayerSettings.WebGL.threadsSupport=false;PlayerSettings.WebGL.initialMemorySize=512;
        PlayerSettings.WebGL.dataCaching=false;
        var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{scenes=scenes.ToArray(),locationPathName="WebFullGame",target=BuildTarget.WebGL,options=BuildOptions.None});
        if(report.summary.result!=BuildResult.Succeeded)throw new Exception(report.summary.result.ToString());
        File.Copy("NativeSource/FullGame/OFL.txt","WebFullGame/OFL.txt",true);
    }
}
