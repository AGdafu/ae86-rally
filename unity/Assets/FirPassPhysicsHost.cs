using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Scripting;

// The host samples input and renders at display refresh rate. Each call advances
// the same Unity chassis and course as the standalone Fir Pass comparison.
public class FirPassPhysicsHost : MonoBehaviour {
    [DllImport("__Internal")] static extern void FirPassBuffer(System.IntPtr address);
    [DllImport("__Internal")] static extern void FirPassBaleBuffer(System.IntPtr address,int length);
    readonly float[] state = new float[23];
    GCHandle buffer;
    public GameObject rally1Model,ae86Model,feModel;
    GameObject course;
    string currentTrack,currentCar;
    CourseContactProbe probe;
    [DllImport("__Internal")] static extern void SelectMeshSet(string name);
    void SendModel(string id,GameObject prefab){
#if UNITY_WEBGL && !UNITY_EDITOR
        SelectMeshSet(id);OriginalVehicleGeometry.Send(prefab);
#endif
    }
    Rigidbody car;
    Rigidbody[] bales=System.Array.Empty<Rigidbody>();
    MeadowBaleImpact[] baleImpacts=System.Array.Empty<MeadowBaleImpact>();
    Pose[] baleStart=System.Array.Empty<Pose>();
    float[] balePoses=System.Array.Empty<float>();
    GCHandle baleBuffer;
    void LoadBales(BinaryReader reader,int count){
        if(baleBuffer.IsAllocated)baleBuffer.Free();
        baleImpacts=new MeadowBaleImpact[count];bales=new Rigidbody[count];baleStart=new Pose[count];balePoses=new float[count*7];
        for(int i=0;i<count;i++){
            var center=new Vector3(reader.ReadSingle(),reader.ReadSingle(),-reader.ReadSingle());
            var rotation=Quaternion.AngleAxis(-reader.ReadSingle()*Mathf.Rad2Deg,Vector3.up);
            float scale=reader.ReadSingle();
            var bale=new GameObject("Loose hay bale "+i);bale.transform.SetParent(course.transform,false);
            bale.transform.SetPositionAndRotation(center,rotation);
            bale.AddComponent<BoxCollider>().size=new Vector3(2.12f,1.10f,1.17f)*scale;
            var body=bale.AddComponent<Rigidbody>();body.mass=.062f;body.angularDamping=.65f;
            body.collisionDetectionMode=CollisionDetectionMode.ContinuousDynamic;
            baleImpacts[i]=bale.AddComponent<MeadowBaleImpact>();baleImpacts[i].variation=i%3;
            bales[i]=body;baleStart[i]=new Pose(center,rotation);
        }
        // Older courses end after the poses. New courses group the stored stacks by corner.
        if(reader.BaseStream.Position<reader.BaseStream.Length && count>0){
            var stacks=new Dictionary<int,List<Rigidbody>>();
            for(int i=0;i<count;i++){
                int stack=reader.ReadInt32();
                if(stack==0)continue;
                if(!stacks.TryGetValue(stack,out var group))stacks[stack]=group=new List<Rigidbody>();
                group.Add(bales[i]);baleImpacts[i].storedStack=group;
                bales[i].constraints=RigidbodyConstraints.FreezeAll;
            }
        }
        if(count>0)baleBuffer=GCHandle.Alloc(balePoses,GCHandleType.Pinned);
        WriteBales();
#if UNITY_WEBGL && !UNITY_EDITOR
        FirPassBaleBuffer(count>0?baleBuffer.AddrOfPinnedObject():System.IntPtr.Zero,balePoses.Length);
#endif
    }
    void WriteBales(){
        for(int i=0;i<bales.Length;i++){
            var p=bales[i].position;var q=bales[i].rotation;int k=i*7;
            balePoses[k]=p.x;balePoses[k+1]=p.y;balePoses[k+2]=-p.z;
            balePoses[k+3]=-q.x;balePoses[k+4]=-q.y;balePoses[k+5]=q.z;balePoses[k+6]=q.w;
        }
    }
    [Preserve] public void ResetBales(){
        for(int i=0;i<bales.Length;i++){
            var body=bales[i];
            baleImpacts[i].RestoreContact();
            if(baleImpacts[i].storedStack!=null)body.constraints=RigidbodyConstraints.FreezeAll;
            body.linearVelocity=Vector3.zero;body.angularVelocity=Vector3.zero;
            body.transform.SetPositionAndRotation(baleStart[i].position,baleStart[i].rotation);
            body.WakeUp();
        }
        Physics.SyncTransforms();
        WriteBales();
    }
    void Start() {
        Physics.simulationMode = SimulationMode.Script;
        Physics.gravity = Vector3.down * 22;
        buffer = GCHandle.Alloc(state, GCHandleType.Pinned);
        Physics.SyncTransforms();
#if UNITY_WEBGL && !UNITY_EDITOR
        SendModel("rally1",rally1Model);SendModel("ae86",ae86Model);SendModel("fe",feModel);
        FirPassBuffer(buffer.AddrOfPinnedObject());
#endif
    }
    void ReleaseGeometry(GameObject root){
        root.SetActive(false);
        foreach(var c in root.GetComponentsInChildren<Collider>(true)){
            if(c is MeshCollider mesh)Destroy(mesh.sharedMesh);
            Destroy(c.sharedMaterial);
        }
        Destroy(root);
    }
    [Preserve] public void Select(string selection){
        var parts=selection.Split('/');
        if(currentTrack!=parts[0]){
            var data=Resources.Load<TextAsset>("Courses/"+parts[0]);
            if(!data)throw new System.ArgumentException("Unknown track: "+parts[0]);
            if(course)ReleaseGeometry(course);
            course=new GameObject(parts[0]);course.transform.SetParent(transform,false);
            using(var r=new BinaryReader(new MemoryStream(data.bytes))){
                MountainPhysicsComparison.LoadCourse(course,r);
                LoadBales(r,parts[0]=="meadow_run"?r.ReadInt32():0);
            }
            currentTrack=parts[0];
        }
        if(currentCar!=parts[1]){
            var position=car?car.position:Vector3.zero;var heading=car?car.rotation:Quaternion.identity;
            var speed=car?car.linearVelocity:Vector3.zero;var spin=car?car.angularVelocity:Vector3.zero;
            if(car)ReleaseGeometry(car.gameObject);
            switch(parts[1]){
                case "rally1":car=MountainPhysicsComparison.CreateVehicle(gameObject);break;
                case "ae86":car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(.8f,.36f,1.78f),.16f,.4f,4.10112f,Vector3.up*.4f,new Vector3(4.508498f,5.206235f,1.052074f),4.5f);break;
                case "fe":car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(1.08f,.28f,1.95f),.12f,.3f,4.717441f,Vector3.up*.3f,new Vector3(6.102638f,7.813498f,1.957424f),.9f);break;
                default:throw new System.ArgumentException("Unknown car: "+parts[1]);
            }
            car.position=position;car.rotation=heading;car.linearVelocity=speed;car.angularVelocity=spin;
            probe=car.gameObject.AddComponent<CourseContactProbe>();currentCar=parts[1];
        }
        Physics.SyncTransforms();
    }
    [Preserve] public void Advance() {
        // A parked car settles vertically onto its wheels without sliding down the start apron.
        var planarLock=RigidbodyConstraints.FreezePositionX|RigidbodyConstraints.FreezePositionZ;
        var constraints=state[22]!=0 ? car.constraints|planarLock : car.constraints&~planarLock;
        if(car.constraints!=constraints)car.constraints=constraints;
        if(state[13] != 0) {
            car.position = new Vector3(state[0], state[1], -state[2]);
            car.rotation = new Quaternion(-state[3],-state[4],state[5],state[6]);
        }
        car.linearVelocity = new Vector3(state[7],state[8],-state[9]);
        car.angularVelocity = new Vector3(-state[10],-state[11],state[12]);
        foreach(var impact in baleImpacts)impact.RearmWhenClear();
        // Only ordinary dirt that supported the previous step can catch a low hop.
        // Sweep the actual chassis so an axle clearing a ramp or a drop keeps its flight.
        bool followDirt = currentTrack=="meadow_run" && state[13]==0 && probe.colliderIndex==0;
        float previousY=car.position.y;
        probe.BeginStep();Physics.Simulate(1f/60f);
        if(followDirt && probe.colliderIndex<0 &&
           car.SweepTest(Vector3.down,out var dirt,.22f,QueryTriggerInteraction.Ignore) &&
           dirt.collider.transform==course.transform.GetChild(0) && dirt.normal.y>.7f &&
           Vector3.Dot(car.linearVelocity,dirt.normal)<1.25f){
            car.position+=Vector3.down*dirt.distance;
            var velocity=car.linearVelocity;
            velocity.y=-(dirt.normal.x*velocity.x+dirt.normal.z*velocity.z)/dirt.normal.y;
            car.linearVelocity=velocity;
            probe.colliderIndex=0;probe.normal=dirt.normal;probe.point=dirt.point;
        }
        // A flat convex chassis catches individual dirt facets when the axles
        // straddle a crest. Keep rolling momentum along the commanded line,
        // allowing for climbing work, drag, braking and real obstacle contacts.
        if(followDirt && probe.colliderIndex==0 && !probe.hitObstacle && probe.normal.y>.70f){
            var line=new Vector3(state[7],0,-state[9]);
            float speed=line.magnitude;
            if(speed>3f){
                line/=speed;
                float climb=Mathf.Max(0,car.position.y-previousY);
                float rolling=Mathf.Sqrt(Mathf.Max(0,speed*speed-44f*climb))-.024f;
                var velocity=car.linearVelocity;
                float lost=rolling-Vector3.Dot(velocity,line);
                if(lost>0)car.linearVelocity=velocity+line*lost;
            }
        }
        WriteBales();
        var p=car.position; var q=car.rotation; var v=car.linearVelocity; var a=car.angularVelocity;
        state[0]=p.x;state[1]=p.y;state[2]=-p.z;
        state[3]=-q.x;state[4]=-q.y;state[5]=q.z;state[6]=q.w;
        state[7]=v.x;state[8]=v.y;state[9]=-v.z;
        state[10]=-a.x;state[11]=-a.y;state[12]=a.z;state[13]=0;
        state[14]++;state[15]=probe.colliderIndex;state[16]=probe.normal.x;state[17]=probe.normal.y;state[18]=-probe.normal.z;
        state[19]=probe.point.x;state[20]=probe.point.y;state[21]=-probe.point.z;
    }
    void OnDestroy(){if(buffer.IsAllocated)buffer.Free();if(baleBuffer.IsAllocated)baleBuffer.Free();}
}
