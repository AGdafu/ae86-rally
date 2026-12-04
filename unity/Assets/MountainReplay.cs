using System;
using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

public class MountainReplay : MonoBehaviour
{
    Camera chase;
    Transform car;
    float time;
    bool paused;
#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] static extern void MountainResult(string json);
#endif
    public static Transform LoadArt(){
        Transform car=null;
        var mat=new Material(Resources.Load<Shader>("ReplayColors"));
        var art=Resources.Load<TextAsset>("FirPassArt");
        using(var f=new BinaryReader(new MemoryStream(art.bytes))){
            int count=f.ReadInt32(),courseCount=f.ReadInt32();
            var pos=new List<Vector3>();var rgb=new List<Color32>();var idx=new List<int>();
            for(int c=0;c<count;c++){
                int n=f.ReadInt32(),offset=pos.Count;
                for(int i=0;i<n;i++)pos.Add(new Vector3(f.ReadSingle(),f.ReadSingle(),-f.ReadSingle()));
                for(int i=0;i<n;i++)rgb.Add(new Color32(f.ReadByte(),f.ReadByte(),f.ReadByte(),255));
                n=f.ReadInt32();
                for(int i=0;i<n;i+=3){int a=f.ReadInt32(),b=f.ReadInt32(),d=f.ReadInt32();idx.Add(offset+a);idx.Add(offset+d);idx.Add(offset+b);}
                if(c+1!=courseCount&&c+1!=count)continue;
                var obj=new GameObject(c+1==courseCount?"杉岭山路":"Rally1");
                var mesh=new Mesh{indexFormat=IndexFormat.UInt32};
                mesh.SetVertices(pos);mesh.SetColors(rgb);mesh.SetTriangles(idx,0);mesh.RecalculateNormals();mesh.RecalculateBounds();
                obj.AddComponent<MeshFilter>().sharedMesh=mesh;obj.AddComponent<MeshRenderer>().sharedMaterial=mat;
                if(c+1==count)car=obj.transform;pos.Clear();rgb.Clear();idx.Clear();
            }
        }
        return car;
    }
    void Start(){
        var result=MountainPhysicsComparison.Run();var json=JsonUtility.ToJson(result);
        Debug.Log("R1_FIR_PASS_RESULT "+json);
#if UNITY_WEBGL && !UNITY_EDITOR
        MountainResult(json);
#endif
        car=LoadArt();
        chase=new GameObject("Chase view").AddComponent<Camera>();chase.clearFlags=CameraClearFlags.SolidColor;chase.backgroundColor=new Color(.58f,.72f,.8f);chase.fieldOfView=50;
    }
    public void TogglePause(){paused=!paused;}
    public void Restart(){time=0;paused=false;}
    void LateUpdate(){
        if(!car)return;
        var p=MountainPhysicsComparison.DrivenPositions;var q=MountainPhysicsComparison.DrivenRotations;
        if(!paused)time=(time+Time.deltaTime*60)%p.Length;int i=(int)time,j=Math.Min(i+1,p.Length-1);
        car.SetPositionAndRotation(Vector3.Lerp(p[i],p[j],time-i),Quaternion.Slerp(q[i],q[j],time-i));
        chase.transform.position=car.position-car.forward*8.5f+Vector3.up*3.2f;chase.transform.LookAt(car.position+Vector3.up*.85f+car.forward*2);
    }
}
