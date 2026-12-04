from pathlib import Path
p=Path(__file__).resolve().parents[1]
f=p/'Assets/MountainPhysicsComparison.cs';s=f.read_text()
s=s.replace('static Mesh RallyHull()', 'static Mesh ChassisHull(Vector3 half,float radius)').replace('        var half=new Vector3(1,.4f,1.8f);','').replace('dir.normalized*.16f','dir.normalized*radius')
s=s.replace('public static Rigidbody CreateVehicle(GameObject root) {','''public static Rigidbody CreateVehicle(GameObject root) {
        return CreateVehicle(root,new Vector3(1,.4f,1.8f),.16f,.4f,5.76f,Vector3.up*.4f,new Vector3(6.527998f,8.1408f,2.2272f),4.5f);
    }
    public static Rigidbody CreateVehicle(GameObject root,Vector3 half,float radius,float offset,float mass,Vector3 center,Vector3 inertia,float damping) {''').replace('shape.transform.localPosition=Vector3.up*.4f','shape.transform.localPosition=Vector3.up*offset').replace('chassis.sharedMesh=RallyHull()','chassis.sharedMesh=ChassisHull(half,radius)').replace('body.mass=5.76f;body.centerOfMass=Vector3.up*.4f','body.mass=mass;body.centerOfMass=center').replace('body.inertiaTensor=new Vector3(6.527998f,8.1408f,2.2272f)','body.inertiaTensor=inertia').replace('body.angularDamping=4.5f','body.angularDamping=damping')
f.write_text(s)
f=p/'Assets/Editor/BuildFirPassHost.cs';s=f.read_text().replace('        string path=', '''        host.ae86Model=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/AE86Original/AE86.prefab");
        host.feModel=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/FEOriginal/FE.prefab");
        string path=''');f.write_text(s)
f=p/'Assets/Plugins/FirPassPhysics.jslib';s=f.read_text().replace('+16','+20');f.write_text(s)
f=p/'Assets/FirPassPhysicsHost.cs';s=f.read_text().replace('float[16]','float[20]').replace('public GameObject rally1Model;', '''public GameObject rally1Model,ae86Model,feModel;
    GameObject course;
    string currentTrack,currentCar;
    CourseContactProbe probe;
    [DllImport("__Internal")] static extern void SelectMeshSet(string name);
    void SendModel(string id,GameObject prefab){
#if UNITY_WEBGL && !UNITY_EDITOR
        SelectMeshSet(id);OriginalVehicleGeometry.Send(prefab);
#endif
    }''')
a=s.index('        using(var reader');b=s.index('        buffer =',a);s=s[:a]+s[b:]
s=s.replace('OriginalVehicleGeometry.Send(rally1Model);','SendModel("rally1",rally1Model);SendModel("ae86",ae86Model);SendModel("fe",feModel);')
a=s.index('    [Preserve] public void Advance()')
s=s[:a]+'''    void ReleaseGeometry(GameObject root){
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
            using(var r=new BinaryReader(new MemoryStream(data.bytes)))MountainPhysicsComparison.LoadCourse(course,r);
            currentTrack=parts[0];
        }
        if(currentCar!=parts[1]){
            var position=car?car.position:Vector3.zero;var heading=car?car.rotation:Quaternion.identity;
            var speed=car?car.linearVelocity:Vector3.zero;var spin=car?car.angularVelocity:Vector3.zero;
            if(car)ReleaseGeometry(car.gameObject);
            switch(parts[1]){
                case "rally1":car=MountainPhysicsComparison.CreateVehicle(gameObject);break;
                case "ae86":car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(.8f,.36f,1.78f),.16f,.4f,4.10112f,Vector3.zero,new Vector3(4.508498f,5.206235f,1.052074f),4.5f);break;
                case "fe":car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(1.08f,.28f,1.95f),.12f,.3f,4.717441f,Vector3.zero,new Vector3(6.102638f,7.813498f,1.957424f),.9f);break;
                default:throw new System.ArgumentException("Unknown car: "+parts[1]);
            }
            car.position=position;car.rotation=heading;car.linearVelocity=speed;car.angularVelocity=spin;
            probe=car.gameObject.AddComponent<CourseContactProbe>();currentCar=parts[1];
        }
        Physics.SyncTransforms();
    }
'''+s[a:]
s=s.replace('        Physics.Simulate(1f/60f);','        probe.BeginStep();Physics.Simulate(1f/60f);').replace('        state[14]++;','        state[14]++;state[15]=probe.colliderIndex;state[16]=probe.normal.x;state[17]=probe.normal.y;state[18]=-probe.normal.z;')
f.write_text(s)
f=p/'Assets/Plugins/FirPassMesh.jslib';s=f.read_text().replace(' FirPassMesh:', ''' SelectMeshSet:function(name){
  var id=UTF8ToString(name),sets=window.rallyMeshSets||(window.rallyMeshSets={});
  window.firPassVehicle=sets[id]=[];
 },
 FirPassMesh:''');f.write_text(s)
