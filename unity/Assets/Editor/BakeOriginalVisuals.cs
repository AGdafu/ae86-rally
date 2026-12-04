using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
public static class BakeOriginalVisuals{
    const string Dir="Assets/FullGame/";
    public static Material MaterialAsset(string name,string shader){
        string path=Dir+"Baked/"+name+".mat";var m=AssetDatabase.LoadAssetAtPath<Material>(path);
        if(!m){m=new Material(Shader.Find(shader));AssetDatabase.CreateAsset(m,path);}
        return m;
    }
    static Vector3 V(BinaryReader r)=>new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
    public static void Fir(){
        var mesh=new Mesh{name="Original procedural road and terrain",indexFormat=IndexFormat.UInt32};
        using(var r=new BinaryReader(File.OpenRead("NativeSource/FullGame/fir-land.batch"))){
            int nv=r.ReadInt32(),ni=r.ReadInt32();var pos=new Vector3[nv];var normal=new Vector3[nv];var c=new Color[nv];var coords=new List<Vector4>(nv);var bank=new List<Vector2>(nv);
            for(int i=0;i<nv;i++){pos[i]=V(r);normal[i]=V(r);var rgb=V(r);c[i]=new Color(rgb.x,rgb.y,rgb.z);coords.Add(new Vector4(r.ReadSingle(),r.ReadSingle(),r.ReadSingle(),r.ReadSingle()));bank.Add(new Vector2(r.ReadSingle(),0));}
            var ix=new int[ni];System.Buffer.BlockCopy(r.ReadBytes(ni*4),0,ix,0,ni*4);mesh.vertices=pos;mesh.normals=normal;mesh.colors=c;mesh.SetUVs(0,coords);mesh.SetUVs(1,bank);mesh.triangles=ix;
        }
        AssetDatabase.CreateAsset(mesh,Dir+"Baked/mountain-road.asset");var go=new GameObject(mesh.name);go.AddComponent<MeshFilter>().sharedMesh=mesh;
        var surface=MaterialAsset("mountain-land","Rally/Original mountain surface");surface.SetTexture("_Grain",AssetDatabase.LoadAssetAtPath<Texture2D>(Dir+"RoadGrain.png"));EditorUtility.SetDirty(surface);
        go.AddComponent<MeshRenderer>().sharedMaterial=surface;
    }
    public static void Wheat(){
        var field=new GameObject("Original wheat fields").AddComponent<FullWheat>();
        field.planted=AssetDatabase.LoadAssetAtPath<TextAsset>(Dir+"Wheat.bytes");field.paint=MaterialAsset("wheat","Rally/Full course");field.paint.enableInstancing=true;EditorUtility.SetDirty(field.paint);
    }
    public static void Enclosure(){
        using(var r=new BinaryReader(File.OpenRead("NativeSource/FullGame/envelope.batch"))){
            int count=r.ReadInt32();for(int i=0;i<count;i++){bool line=r.ReadInt32()==1;int n=r.ReadInt32();var v=new Vector3[n];var colors=new Color[n];var ix=new int[n];
                for(int j=0;j<n;j++){v[j]=V(r);colors[j]=new Color(r.ReadSingle(),r.ReadSingle(),r.ReadSingle(),r.ReadSingle());ix[j]=j;}
                var m=new Mesh{name=line?"Enclosure seams":"Enclosure panels",vertices=v,colors=colors};m.SetIndices(ix,line?MeshTopology.Lines:MeshTopology.Triangles,0);AssetDatabase.CreateAsset(m,Dir+"Baked/enclosure"+i+".asset");
                var obj=new GameObject(m.name);obj.AddComponent<MeshFilter>().sharedMesh=m;obj.AddComponent<MeshRenderer>().sharedMaterial=MaterialAsset("enclosure","Rally/Monza translucent enclosure");
            }
        }
    }
}
