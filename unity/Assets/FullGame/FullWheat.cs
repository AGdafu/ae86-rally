using System.IO;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
public class FullWheat : MonoBehaviour {
    public TextAsset planted;
    public Material paint;
    public int quality;
    struct Cell{public Matrix4x4[] plants;public Bounds bounds;}
    Cell[] cells;Mesh[] levels;readonly Plane[] planes=new Plane[6];
    static Vector3 V(BinaryReader r)=>new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
    void Start(){
        using(var r=new BinaryReader(new MemoryStream(planted.bytes))){
            levels=new Mesh[3];
            for(int l=0;l<3;l++){
                int nv=r.ReadInt32(),ni=r.ReadInt32();var v=new Vector3[nv];var c=new Color[nv];
                for(int j=0;j<nv;j++){v[j]=V(r);var rgb=V(r);c[j]=new Color(rgb.x,rgb.y,rgb.z);}
                var ix=new int[ni];System.Buffer.BlockCopy(r.ReadBytes(ni*4),0,ix,0,ni*4);var m=levels[l]=new Mesh{name="Original wheat "+l};
                m.vertices=v;m.colors=c;m.triangles=ix;m.RecalculateNormals();m.UploadMeshData(true);
            }
            var tiles=new List<Cell>();int nt=r.ReadInt32();
            for(int i=0;i<nt;i++){
                int count=r.ReadInt32();for(int offset=0;offset<count;offset+=1023){
                    var arr=new Matrix4x4[Mathf.Min(1023,count-offset)];var bound=new Bounds();
                    for(int j=0;j<arr.Length;j++){var p=V(r);var q=new Quaternion(r.ReadSingle(),r.ReadSingle(),r.ReadSingle(),r.ReadSingle());arr[j]=Matrix4x4.TRS(p,q,V(r));if(j==0)bound=new Bounds(p,Vector3.zero);else bound.Encapsulate(p);}
                    bound.Expand(2);tiles.Add(new Cell{plants=arr,bounds=bound});
                }
            }
            cells=tiles.ToArray();
        }
    }
    void LateUpdate(){
        var cam=Camera.main;GeometryUtility.CalculateFrustumPlanes(cam,planes);
        foreach(var c in cells){
            if(!GeometryUtility.TestPlanesAABB(planes,c.bounds))continue;
            float distance=Vector3.Distance(cam.transform.position,c.bounds.center);
            if(distance>190)continue;
            int level=distance<(quality==0?5:8)?0:distance<(quality==0?11:16)?1:2;
            int n=distance>70?(c.plants.Length+2)/3:c.plants.Length;
            Graphics.DrawMeshInstanced(levels[level],0,paint,c.plants,n,null,ShadowCastingMode.Off,false,0,cam,LightProbeUsage.Off);
        }
    }
    void OnDestroy(){if(levels!=null)foreach(var m in levels)Destroy(m);}
}
