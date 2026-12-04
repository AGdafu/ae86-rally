using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

public class MountainDrive : MonoBehaviour {
    [DllImport("__Internal")] static extern void RallyDriveStep(float x,float z,float fx,float fz,float longitudinal,float lateral,float yaw,float dt,System.IntPtr output);
    Rigidbody body;
    Transform shell;
    Camera chase;
    Vector3 start;
    Quaternion startRotation;
    Vector3 chaseForward;
    float accel,brake;
    readonly float[] command=new float[6];
    GCHandle pin;

    void Start() {
        Physics.gravity=Vector3.down*22;
        Time.fixedDeltaTime=1f/60f;
        Time.maximumDeltaTime=.1f;
        Application.targetFrameRate=120;
        using(var file=new BinaryReader(new MemoryStream(Resources.Load<TextAsset>("FirPassReference").bytes))) {
            MountainPhysicsComparison.LoadCourse(gameObject,file);
            file.ReadInt32(); file.ReadSingle();
            start=new Vector3(file.ReadSingle(),file.ReadSingle(),-file.ReadSingle());
            startRotation=new Quaternion(-file.ReadSingle(),-file.ReadSingle(),file.ReadSingle(),file.ReadSingle());
        }
        body=MountainPhysicsComparison.CreateVehicle(gameObject);
        body.gameObject.layer=2;
        foreach(var shape in body.GetComponentsInChildren<Collider>())shape.gameObject.layer=2;
        body.interpolation=RigidbodyInterpolation.Interpolate;
        shell=MountainReplay.LoadArt();
        shell.SetParent(body.transform,false);
        chase=new GameObject("Chase camera").AddComponent<Camera>();
        chase.clearFlags=CameraClearFlags.SolidColor;chase.backgroundColor=new Color(.58f,.72f,.8f);
        chase.nearClipPlane=.1f;chase.fieldOfView=44;
        pin=GCHandle.Alloc(command,GCHandleType.Pinned);
        Restart();
    }
    void OnDestroy(){if(pin.IsAllocated)pin.Free();}
    void Restart(){
        body.position=start;body.rotation=startRotation;body.linearVelocity=body.angularVelocity=Vector3.zero;
        body.transform.SetPositionAndRotation(start,startRotation);
        chaseForward=startRotation*Vector3.forward;accel=brake=0;
    }
    void FixedUpdate() {
        var f=body.rotation*Vector3.forward;var r=body.rotation*Vector3.right;var v=body.linearVelocity;
#if UNITY_WEBGL && !UNITY_EDITOR
        RallyDriveStep(body.position.x,-body.position.z,f.x,-f.z,Vector3.Dot(f,v),Vector3.Dot(r,v),-body.angularVelocity.y,Time.fixedDeltaTime,pin.AddrOfPinnedObject());
#endif
        if(command[3]>0){Restart();return;}
        body.linearVelocity=f*command[0]+r*command[1]+Vector3.up*v.y;
        body.angularVelocity=Vector3.down*command[2];
        accel=Mathf.Lerp(accel,command[4],Time.fixedDeltaTime*3.8f);
        brake=Mathf.Lerp(brake,command[5],Time.fixedDeltaTime*5.2f);
    }
    float Ground(Vector3 p,float fallback){
        return Physics.Raycast(p+Vector3.up*8,Vector3.down,out var hit,24,Physics.DefaultRaycastLayers)?hit.point.y:fallback;
    }
    void LateUpdate(){
        if(!body)return;
        var car=body.transform;var pos=car.position;var forward=car.forward;
        var blend=1-Mathf.Exp(-10*Time.deltaTime);
        chaseForward=Vector3.Slerp(chaseForward,forward,blend);
        var here=pos-chaseForward*(9.2f-.62f*accel+.48f*brake)+Vector3.up*3.05f;
        here.y=Mathf.Max(here.y,Ground(here,pos.y)+.85f);
        chase.transform.position=here;
        var far=Ground(pos+forward*3.2f,pos.y);var near=Ground(pos-forward*3.2f,pos.y);
        chase.transform.LookAt(pos+chaseForward*3.8f+Vector3.up*(.85f+(far-near)*.59f));
        var pitch=-Mathf.Atan((far-near)/6.4f)*Mathf.Rad2Deg;
        shell.localRotation=Quaternion.Slerp(shell.localRotation,Quaternion.Euler(pitch,0,0),blend);
    }
}