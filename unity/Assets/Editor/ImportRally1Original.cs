using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEngine.Rendering;

public static class ImportRally1Original {
    static string Folder="Assets/Rally1Original/";
    [Serializable] class Model { public Node[] nodes; public Geometry[] geometries; public Surface[] materials; }
    [Serializable] class Node {
        public string name; public int parent,geometry; public int[] materials;
        public float[] position,rotation,scale;
    }
    [Serializable] class Geometry { public float[] pos,normal,uv,color;public Group[] groups; }
    [Serializable] class Group { public int[] indices;public int material; }
    [Serializable] class Surface {
        public string name;public float[] color,emission; public int map;
        public float emissionScale,roughness,metalness,opacity,cutoff;
        public bool transparent,depthWrite,usesColor;
    }
    static Vector3 Vec(float[] values,int i=0)=>new Vector3(values[i],values[i+1],values[i+2]);
    static Vector3 Mirror(float[] values,int i=0)=>Vector3.Scale(Vec(values,i),new Vector3(1,1,-1));
    static Color Tint(float[] v,float a=1)=>new Color(v[0],v[1],v[2],a);
    static Mesh GeometryAsset(Geometry g,int id){
        var mesh=new Mesh {name="Rally1 geometry "+id,indexFormat=IndexFormat.UInt32};
        int n=g.pos.Length/3;
        mesh.vertices=Enumerable.Range(0,n).Select(i=>Mirror(g.pos,i*3)).ToArray();
        if(g.uv.Length>0)mesh.uv=Enumerable.Range(0,n).Select(i=>new Vector2(g.uv[i*2],g.uv[i*2+1])).ToArray();
        if(g.color.Length>0)mesh.colors=Enumerable.Range(0,n).Select(i=>new Color(g.color[3*i],g.color[3*i+1],g.color[3*i+2])).ToArray();
        mesh.subMeshCount=g.groups.Length;
        for(int j=0;j<g.groups.Length;j++){
            int[] ix=g.groups[j].indices;
            for(int k=0;k<ix.Length;k+=3){int t=ix[k+1];ix[k+1]=ix[k+2];ix[k+2]=t;}
            mesh.SetTriangles(ix,j);
        }
        if(g.normal.Length>0)mesh.normals=Enumerable.Range(0,n).Select(i=>Mirror(g.normal,i*3)).ToArray();
        else mesh.RecalculateNormals();
        mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh,Folder+"Mesh"+id+".asset");return mesh;
    }
    static Material SurfaceAsset(Surface s,int id){
        var m=new Material(Shader.Find("Rally/Rally1 original paint")){name=s.name};
        // Source colors arrive in linear space. Unity serializes the color picker in sRGB.
        m.color=Tint(s.color,s.opacity).gamma;
        if(s.map>=0)m.mainTexture=AssetDatabase.LoadAssetAtPath<Texture2D>(Folder+"Paint"+s.map+".png");
        m.SetFloat("_InkRegion",s.name=="hatch"?1:s.name=="plate"?2:0);
        m.SetTexture("_RearInk",AssetDatabase.LoadAssetAtPath<Texture2D>(Folder+"RearInk.png"));
        m.SetFloat("_HasVertexColor",s.usesColor?1:0);m.SetFloat("_Glossiness",1-s.roughness);
        m.SetFloat("_Metallic",s.metalness);m.SetFloat("_Cutoff",s.cutoff);
        m.SetColor("_EmissionColor",Tint(s.emission)*s.emissionScale);
        if(s.transparent){m.SetFloat("_SrcBlend",(int)BlendMode.SrcAlpha);m.SetFloat("_DstBlend",(int)BlendMode.OneMinusSrcAlpha);m.SetFloat("_ZWrite",s.depthWrite?1:0);m.renderQueue=3000;}
        AssetDatabase.CreateAsset(m,Folder+"Surface"+id+".mat");return m;
    }
    [MenuItem("Rally/Import original Rally1")]
    public static void Build(){Import("Rally1");}
    public static void ImportNewModels(){Import("AE86");Import("FE");}
    static void Import(string vehicle){
        Folder="Assets/"+vehicle+"Original/";
        var model=JsonUtility.FromJson<Model>(File.ReadAllText("NativeSource/"+vehicle+".json"));
        foreach(var path in Directory.GetFiles(Folder,"*.png")){
            var t=(TextureImporter)AssetImporter.GetAtPath(path.Replace('\\','/'));
            t.textureCompression=TextureImporterCompression.Uncompressed;t.wrapMode=TextureWrapMode.Clamp;t.anisoLevel=8;t.maxTextureSize=4096;
            t.sRGBTexture=!path.EndsWith("RearInk.png");t.SaveAndReimport();
        }
        var geometry=model.geometries.Select(GeometryAsset).ToArray();
        var surfaces=model.materials.Select(SurfaceAsset).ToArray();
        var nodes=new Transform[model.nodes.Length];
        for(int i=0;i<nodes.Length;i++){
            var n=model.nodes[i];var go=new GameObject(n.name);var t=nodes[i]=go.transform;
            if(n.parent>=0)t.SetParent(nodes[n.parent],false);
            t.localPosition=Mirror(n.position);t.localRotation=new Quaternion(-n.rotation[0],-n.rotation[1],n.rotation[2],n.rotation[3]);t.localScale=Vec(n.scale);
            if(n.geometry<0)continue;
            go.AddComponent<MeshFilter>().sharedMesh=geometry[n.geometry];
            go.AddComponent<MeshRenderer>().sharedMaterials=model.geometries[n.geometry].groups.Select(g=>surfaces[n.materials[n.materials.Length==1?0:g.material]]).ToArray();
        }
        var root=nodes[0].gameObject;
        var prefab=PrefabUtility.SaveAsPrefabAsset(root,Folder+vehicle+".prefab");
        var count=prefab.GetComponentsInChildren<MeshRenderer>().Length;
        if(count!=model.nodes.Count(n=>n.geometry>=0))throw new Exception("Incomplete vehicle");
        Debug.Log($"RALLY1_IMPORTED {count} meshes / {surfaces.Length} materials / {nodes.Length} nodes");
        UnityEngine.Object.DestroyImmediate(root);AssetDatabase.SaveAssets();
    }
}