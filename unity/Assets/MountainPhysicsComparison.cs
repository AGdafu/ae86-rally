using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public static class MountainPhysicsComparison
{
    const float Step = 1f / 60f;
    struct Pose { public Vector3 p, v, w; public Quaternion q; }
    struct Sample { public float meters; public Pose command, expected; }
    [Serializable] public class Result {
        public string unityVersion, platform, route, model;
        public int samples, fixedColliders;
        public float fixedStepSeconds, maxSingleStepHorizontalMeters, maxSingleStepVerticalMeters,
            maxSingleStepHeadingDegrees, maxSingleStepSpeedKmh, rmsSingleStepHorizontalMeters,
            drivenPathMaxHorizontalMeters, drivenPathMaxVerticalMeters, drivenPathMaxHeadingDegrees;
    }
    static Vector3 ThreePosition(BinaryReader r) { return new Vector3(r.ReadSingle(), r.ReadSingle(), -r.ReadSingle()); }
    static Quaternion ThreeRotation(BinaryReader r) { return new Quaternion(-r.ReadSingle(), -r.ReadSingle(), r.ReadSingle(), r.ReadSingle()); }
    static Pose ReadPose(BinaryReader r) {
        return new Pose { p = ThreePosition(r), q = ThreeRotation(r), v = ThreePosition(r), w = -ThreePosition(r) };
    }
    static Mesh MakeMesh(Vector3[] v, int[] ix) {
        var m = new Mesh { indexFormat = IndexFormat.UInt32 };
        m.vertices = v; m.triangles = ix; m.RecalculateBounds(); return m;
    }
    static Mesh Cylinder(float radius, float half) {
        const int n=24; var v=new Vector3[n*2];var ix=new List<int>();
        for(int i=0;i<n;i++){
            float t=i*Mathf.PI*2/n;int j=(i+1)%n;
            v[i]=new Vector3(radius*Mathf.Sin(t),-half,radius*Mathf.Cos(t));v[i+n]=v[i]+Vector3.up*2*half;
            ix.AddRange(new[]{i,j,j+n,i,j+n,i+n});
            if(i>=1&&i<n-1)ix.AddRange(new[]{0,i+1,i,n,n+i,n+i+1});
        }
        return MakeMesh(v,ix.ToArray());
    }
    // Sample the support surface of the original round cuboid. A convex hull
    // retains the footprint and bevel; Unity PhysX has no native round box.
    static Mesh ChassisHull(Vector3 half,float radius) {
        var v=new List<Vector3>(); var ix=new List<int>();

        for(int axis=0;axis<3;axis++)for(int face=-1;face<=1;face+=2) {
            int start=v.Count;
            for(int i=0;i<=5;i++)for(int j=0;j<=5;j++) {
                var dir=Vector3.zero;dir[axis]=face;dir[(axis+1)%3]=(2*i-5)/5f;dir[(axis+2)%3]=(2*j-5)/5f;
                v.Add(new Vector3(Mathf.Sign(dir.x)*half.x,Mathf.Sign(dir.y)*half.y,Mathf.Sign(dir.z)*half.z)+dir.normalized*radius);
                if(i<5&&j<5){int a=start+i*6+j;if(face>0)ix.AddRange(new[]{a,a+6,a+7,a,a+7,a+1});else ix.AddRange(new[]{a,a+7,a+6,a,a+1,a+7});}
            }
        }
        return MakeMesh(v.ToArray(),ix.ToArray());
    }
    static PhysicsMaterial Material(float friction,float bounce) {
        return new PhysicsMaterial { staticFriction=friction, dynamicFriction=friction,bounciness=bounce };
    }
    static void SetPose(Rigidbody body, Pose p) {body.position=p.p;body.rotation=p.q;}
    public static Vector3[] DrivenPositions;
    public static Quaternion[] DrivenRotations;
    static float Horizontal(Vector3 p) { return new Vector2(p.x,p.z).magnitude; }

    public static int LoadCourse(GameObject root,BinaryReader r) {
            int count=r.ReadInt32();
            for(int c=0;c<count;c++) {
                int kind=r.ReadInt32();var go=new GameObject("Course collider "+c);go.transform.SetParent(root.transform,false);
                go.transform.SetPositionAndRotation(ThreePosition(r),ThreeRotation(r));float mu=r.ReadSingle(), bounce=r.ReadSingle();
                Collider collider;
                if(kind==1){var box=go.AddComponent<BoxCollider>();box.size=new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle())*2;collider=box;}
                else{
                    Mesh mesh;
                    if(kind==10)mesh=Cylinder(r.ReadSingle(),r.ReadSingle());
                    else{int n=r.ReadInt32();var v=new Vector3[n];for(int j=0;j<n;j++)v[j]=ThreePosition(r);
                       int[] ix=new int[r.ReadInt32()];for(int j=0;j<ix.Length;j+=3){ix[j]=r.ReadInt32();ix[j+2]=r.ReadInt32();ix[j+1]=r.ReadInt32();} mesh=MakeMesh(v,ix);}
                    var mc=go.AddComponent<MeshCollider>();mc.convex=kind!=6;mc.sharedMesh=mesh;collider=mc;
                }
                collider.sharedMaterial=Material(mu,bounce);
            }
        return count;
    }
    public static Rigidbody CreateVehicle(GameObject root) {
        return CreateVehicle(root,new Vector3(1,.4f,1.8f),.16f,.4f,5.76f,Vector3.up*.4f,new Vector3(6.527998f,8.1408f,2.2272f),4.5f);
    }
    public static Rigidbody CreateVehicle(GameObject root,Vector3 half,float radius,float offset,float mass,Vector3 center,Vector3 inertia,float damping) {
            var vehicle=new GameObject("Rally1 | solver comparison");vehicle.transform.SetParent(root.transform,false);
            var shape=new GameObject("Rounded chassis");shape.transform.SetParent(vehicle.transform,false);shape.transform.localPosition=Vector3.up*offset;
            var chassis=shape.AddComponent<MeshCollider>();chassis.convex=true;chassis.sharedMesh=ChassisHull(half,radius);chassis.sharedMaterial=Material(0,.02f);
            var body=vehicle.AddComponent<Rigidbody>();body.mass=mass;body.centerOfMass=center;body.inertiaTensorRotation=Quaternion.identity;body.inertiaTensor=inertia;body.linearDamping=.003f;body.angularDamping=damping;
            body.constraints=RigidbodyConstraints.FreezeRotationX|RigidbodyConstraints.FreezeRotationZ;
            body.collisionDetectionMode=CollisionDetectionMode.ContinuousDynamic;body.maxAngularVelocity=100;body.sleepThreshold=0;
        return body;
    }
    public static Result Run() {
        var root=new GameObject("Fir Pass | source collision geometry");
        var file=Resources.Load<TextAsset>("FirPassReference");
        var oldGravity=Physics.gravity;var oldMode=Physics.simulationMode;
        Physics.simulationMode=SimulationMode.Script;Physics.gravity=new Vector3(0,-22,0);
        try { using(var r=new BinaryReader(new MemoryStream(file.bytes))) {
            int count=LoadCourse(root,r);
            var frames=new Sample[r.ReadInt32()];for(int i=0;i<frames.Length;i++)frames[i]=new Sample{meters=r.ReadSingle(),command=ReadPose(r),expected=ReadPose(r)};
            var body=CreateVehicle(root);
            Physics.SyncTransforms();
            var result=new Result{unityVersion=Application.unityVersion,platform=Application.platform.ToString(),route="fir_pass",model="rally1",samples=frames.Length,fixedColliders=count,fixedStepSeconds=Step};
            DrivenPositions=new Vector3[frames.Length];DrivenRotations=new Quaternion[frames.Length];double squared=0;
            for(int run=0;run<2;run++) {
                SetPose(body,frames[0].command);
                for(int i=0;i<frames.Length;i++){
                    var s=frames[i];if(run==0)SetPose(body,s.command);
                    var v=s.command.v;if(run==1&&i>0)v.y=body.linearVelocity.y;
                    body.linearVelocity=v;body.angularVelocity=s.command.w;Physics.Simulate(Step);
                    var diff=body.position-s.expected.p;float h=Horizontal(diff),angle=Quaternion.Angle(body.rotation,s.expected.q);
                    if(run==0){squared+=h*h;result.maxSingleStepHorizontalMeters=Mathf.Max(result.maxSingleStepHorizontalMeters,h);
                       result.maxSingleStepVerticalMeters=Mathf.Max(result.maxSingleStepVerticalMeters,Mathf.Abs(diff.y));
                       result.maxSingleStepHeadingDegrees=Mathf.Max(result.maxSingleStepHeadingDegrees,angle);
                       result.maxSingleStepSpeedKmh=Mathf.Max(result.maxSingleStepSpeedKmh,Mathf.Abs(Horizontal(body.linearVelocity)-Horizontal(s.expected.v))*3.6f);}
                    else{DrivenPositions[i]=body.position;DrivenRotations[i]=body.rotation;result.drivenPathMaxHorizontalMeters=Mathf.Max(result.drivenPathMaxHorizontalMeters,h);result.drivenPathMaxVerticalMeters=Mathf.Max(result.drivenPathMaxVerticalMeters,Mathf.Abs(diff.y));result.drivenPathMaxHeadingDegrees=Mathf.Max(result.drivenPathMaxHeadingDegrees,angle);}
                }
            }
            result.rmsSingleStepHorizontalMeters=(float)Math.Sqrt(squared/frames.Length);return result;
        }}finally{Object.DestroyImmediate(root);Physics.gravity=oldGravity;Physics.simulationMode=oldMode;}
    }
}
