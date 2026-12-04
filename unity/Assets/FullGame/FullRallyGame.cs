using System;
using System.Collections;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

public partial class FullRallyGame : MonoBehaviour {
    [Serializable] public class Course { public string id; public float width,yaw; public Vector3 spawn; public Vector3[] points; }
    public TextAsset[] routeFiles;
    public GameObject[] models;
    public Texture2D[] covers,carCovers;
    readonly System.Collections.Generic.Dictionary<Material,Material> vehiclePaints=new System.Collections.Generic.Dictionary<Material,Material>();
    float[] routeLengths;float fuel=1,tyres=1;
    public Font interfaceFont;
    public Material rainMaterial,contactMaterial;
    Transform contactShade;
    public static readonly string[] Ids={"monza_stylized","fir_pass","countryside","alpine_snow"};
    static readonly string[] Tracks={"蒙扎城市训练场","杉岭山路","麦岭乡道","霜峡雪岭"};
    static readonly string[] Cars={"AE86","Rally1","FE 红线"};
    static readonly string[] Weather={"晴天","小雨","中雨","大雨","小雾","大雾"};
    static readonly string[] Hours={"清晨","正午","夕阳","夜晚"};
    static readonly string[] Quality={"低","中","高"};
    readonly float[] top={150,200,240},power={1,1.42f,1.68f},grip={5.1f,5.35f,7.45f},brakes={13.2f,15.4f,26.4f};
    readonly float[] gearEnd={45,76,112,148,180,225};
    readonly float[] gearPower={7.2f,6.1f,4.7f,3.05f,2.35f,1.9f};
    Course[] routes; Course Route=>routes[track]; Camera cam; Light sun; Rigidbody car; GameObject collisions;
    Transform shell; Vector3 chaseDir; Transform[] wheels; Quaternion[] wheelBase; float wheelRoll;
    int track=1,vehicle=1,weather,hour,quality,gear=1,lap=1,nearest,sector,mode,loaded=-1;
    float velocity,steering,pedal,brake,hand,lapTime,lastLap,bestLap,yaw,shiftDelay;
    bool timed,diagnostics;
    Texture2D[] maps; Rect[] bounds;
    float fps,fpsTime; int frameCount,draws,tris;
    readonly int[] counters=new int[2]; GCHandle counterPin;
    Mesh rainMesh; GameObject rainObject; Vector3[] drops; int[] rainIndices; float rainClock;
    [DllImport("__Internal")] static extern void FullPerfSwitch(int enabled);
    [DllImport("__Internal")] static extern void FullPerfRead(IntPtr counters);
    [DllImport("__Internal")] static extern void FullPerfState(int track,int car,int mode,float fps,float speed,int gear,int lap,float clock,float steer,float brake,float hand,int weather,int hour,int quality,int draws,int tris,float x,float z);
    void Awake(){
        Application.targetFrameRate=60; QualitySettings.vSyncCount=0;
        Physics.simulationMode=SimulationMode.FixedUpdate;Physics.gravity=Vector3.down*22;
        Time.fixedDeltaTime=1f/60;Time.maximumDeltaTime=.125f;
        routes=Array.ConvertAll(routeFiles,f=>JsonUtility.FromJson<Course>(f.text));
        quality=PlayerPrefs.GetInt("fullQuality",0);cam=Camera.main;sun=FindFirstObjectByType<Light>();
        BuildMaps();routeLengths=Array.ConvertAll(routes,r=>{float length=0;for(int i=0;i<r.points.Length;i++)length+=Vector3.Distance(r.points[i],r.points[(i+1)%r.points.Length]);return length;});CreateRain();OriginalAtmosphere();
        var shade=new GameObject("Vehicle contact shade");contactShade=shade.transform;
        var patch=new Mesh{name="Vehicle contact footprint",vertices=new[]{new Vector3(-1,0,-1),new Vector3(-1,0,1),new Vector3(1,0,1),new Vector3(1,0,-1)},uv=new[]{Vector2.zero,Vector2.up,Vector2.one,Vector2.right},triangles=new[]{0,1,2,0,2,3}};
        shade.AddComponent<MeshFilter>().sharedMesh=patch;shade.AddComponent<MeshRenderer>().sharedMaterial=contactMaterial;shade.SetActive(false);
        counterPin=GCHandle.Alloc(counters,GCHandleType.Pinned);
        diagnostics=Array.Exists(Application.absoluteURL.Split('?')[Application.absoluteURL.Contains("?")?1:0].Split('&'),q=>q=="perf");
#if UNITY_WEBGL && !UNITY_EDITOR
        FullPerfSwitch(diagnostics?1:0);
#endif
        StartCoroutine(CountFrames());
    }
    void Update(){
        Showroom();
        if(Input.GetKeyDown(KeyCode.F8)){diagnostics=!diagnostics;
#if UNITY_WEBGL && !UNITY_EDITOR
            FullPerfSwitch(diagnostics?1:0);
#endif
        }
        if(mode==2){
            if(Input.GetKeyDown(KeyCode.Escape)){Pause();return;}
            if(Input.GetKeyDown(KeyCode.R))ResetCar();
        }else if(mode==3&&Input.GetKeyDown(KeyCode.Escape))Menu();
        fpsTime+=Time.unscaledDeltaTime;frameCount++;
        if(fpsTime>=.5f){fps=frameCount/fpsTime;frameCount=0;fpsTime=0;}
    }
    IEnumerator CountFrames(){var end=new WaitForEndOfFrame();while(true){yield return end;
#if UNITY_WEBGL && !UNITY_EDITOR
        if(diagnostics){FullPerfRead(counterPin.AddrOfPinnedObject());draws=counters[0];tris=counters[1];
            FullPerfState(track,vehicle,mode,fps,velocity,gear,lap,lapTime,steering,brake,hand,weather,hour,quality,draws,tris,car?car.position.x:0,car?car.position.z:0);}
#endif
    }}
    void OnDestroy(){if(counterPin.IsAllocated)counterPin.Free();}
    void StartRace(){if(mode!=0)return;mode=1;StartCoroutine(LoadRace());}
    IEnumerator LoadRace(){
        yield return null;
        if(loaded!=track){
            if(loaded>=0){yield return SceneManager.UnloadSceneAsync(Ids[loaded]+"_race");ReleaseCourse();yield return Resources.UnloadUnusedAssets();}
            yield return SceneManager.LoadSceneAsync(Ids[track]+"_race",LoadSceneMode.Additive);
            collisions=new GameObject("Race collision");var file=Resources.Load<TextAsset>("Courses/"+Ids[track]);
            using(var reader=new BinaryReader(new MemoryStream(file.bytes)))MountainPhysicsComparison.LoadCourse(collisions,reader);
            loaded=track;
        }
        if(vehicle==1)car=MountainPhysicsComparison.CreateVehicle(gameObject);
        else if(vehicle==0)car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(.8f,.36f,1.78f),.16f,.4f,4.10112f,Vector3.up*.4f,new Vector3(4.508498f,5.206235f,1.052074f),4.5f);
        else car=MountainPhysicsComparison.CreateVehicle(gameObject,new Vector3(1.08f,.28f,1.95f),.12f,.3f,4.717441f,Vector3.up*.3f,new Vector3(6.102638f,7.813498f,1.957424f),.9f);
        car.name=Cars[vehicle];car.interpolation=RigidbodyInterpolation.Interpolate;
        foreach(var c in car.GetComponentsInChildren<Collider>())c.gameObject.layer=2;
        shell=Instantiate(models[vehicle],car.transform,false).transform;
        OriginalPaint(shell);
        wheels=Array.FindAll(shell.GetComponentsInChildren<Transform>(),t=>t.name=="FrontLeft"||t.name=="FrontRight"||t.name=="RearLeft"||t.name=="RearRight");
        wheelBase=Array.ConvertAll(wheels,t=>t.localRotation);
        contactShade.localScale=new Vector3(vehicle==0?1.13f:1.30f,1,vehicle==2?2.48f:2.22f);
        OriginalAtmosphere();Shader.SetGlobalFloat("_MountainLength",routeLengths[1]);var wheat=FindFirstObjectByType<FullWheat>();if(wheat)wheat.quality=quality;
        ResetCar();mode=2;
    }
    void ReleaseCourse(){
        foreach(var c in collisions.GetComponentsInChildren<Collider>()){if(c is MeshCollider mc)Destroy(mc.sharedMesh);Destroy(c.sharedMaterial);}
        collisions.SetActive(false);Destroy(collisions);
    }
    void Menu(){
        Time.timeScale=1;mode=0;rainObject.SetActive(false);contactShade.gameObject.SetActive(false);
        var shape=car.GetComponentInChildren<MeshCollider>();Destroy(shape.sharedMesh);Destroy(shape.sharedMaterial);car.gameObject.SetActive(false);Destroy(car.gameObject);car=null;
        cam.cullingMask=0;
    }
    void Pause(){mode=3;Time.timeScale=0;}
    void Resume(){mode=2;Time.timeScale=1;}
    void ResetCar(){
        var rotation=Quaternion.Euler(0,Route.yaw,0);
        car.position=Route.spawn;car.rotation=rotation;car.transform.SetPositionAndRotation(Route.spawn,rotation);
        car.linearVelocity=car.angularVelocity=Vector3.zero;car.WakeUp();Physics.SyncTransforms();
        cam.cullingMask=~(1<<9);chaseDir=rotation*Vector3.forward;
        steering=pedal=brake=hand=velocity=yaw=wheelRoll=shiftDelay=0;gear=lap=1;fuel=tyres=1;lapTime=lastLap=0;timed=false;sector=0;
        bestLap=PlayerPrefs.GetFloat("best-"+Route.id+"-"+vehicle+"-"+weather,0);nearest=Closest(car.position);Follow(1);
    }
    int Closest(Vector3 pos){
        int best=0;float min=float.MaxValue;
        for(int i=0;i<Route.points.Length;i++){var q=Route.points[i]-pos;float d=q.x*q.x+q.z*q.z;if(d<min){min=d;best=i;}}
        return best;
    }
    void FixedUpdate(){
        if(mode!=2)return;
        const float dt=1f/60;
        var f=car.rotation*Vector3.forward;var r=car.rotation*Vector3.right;var v=car.linearVelocity;
        float longitudinal=Vector3.Dot(v,f), lateral=Vector3.Dot(v,r),kmh=Mathf.Abs(longitudinal)*3.6f;
        bool gas=Input.GetKey(KeyCode.W)||Input.GetKey(KeyCode.UpArrow);
        bool slow=Input.GetKey(KeyCode.S)||Input.GetKey(KeyCode.DownArrow);
        float steer=(Input.GetKey(KeyCode.D)||Input.GetKey(KeyCode.RightArrow)?1:0)-(Input.GetKey(KeyCode.A)||Input.GetKey(KeyCode.LeftArrow)?1:0);
        bool reverse=slow&&!gas&&(longitudinal<.24f);
        pedal=Mathf.MoveTowards(pedal,gas&&longitudinal>-.3f?1:0,dt*4);
        brake=Mathf.MoveTowards(brake,(slow&&!reverse)||(gas&&longitudinal<-.3f)?1:0,dt*8);
        hand=Mathf.MoveTowards(hand,Input.GetKey(KeyCode.Space)?1:0,dt*9);
        steering=Mathf.MoveTowards(steering,steer,dt*(steer==0?8:6));
        var offset=car.position-Route.points[nearest];bool off=offset.x*offset.x+offset.z*offset.z>Route.width*Route.width*.25f;
        float progress=(float)nearest/Route.points.Length;
        float traction=off?.73f:1;
        if(track==3&&!off)traction=progress>.67f&&progress<.96f?.67f:progress>.318f&&progress<.67f?.83f:1;
        if(weather>=1&&weather<=3)traction*=1-.045f*weather;
        int maxGear=vehicle==0?5:6;
        float ratio=top[vehicle]/gearEnd[maxGear-1];int target=1;
        while(target<maxGear&&kmh>gearEnd[target-1]*ratio*.97f)target++;
        if(reverse||longitudinal<-.55f)gear=-1;
        else if(target!=gear){gear=target;shiftDelay=.10f;}
        shiftDelay=Mathf.Max(0,shiftDelay-dt);
        int g=Mathf.Max(gear-1,0);
        float cap=top[vehicle]*(off?(vehicle==2?.76f:.91f):1)/3.6f;
        float accel=gearPower[g]*power[vehicle]*traction*(shiftDelay>0?.18f:1)*Mathf.Clamp01((cap-longitudinal)*.7f);
        longitudinal+=dt*(pedal*accel-(reverse&&longitudinal>-8?4.5f:0));
        float drag=.08f+Mathf.Abs(longitudinal)*.012f+hand*2.2f+brake*brakes[vehicle]*traction;
        longitudinal=Mathf.MoveTowards(longitudinal,0,dt*drag);
        float slipGrip=Mathf.Lerp(grip[vehicle],.7f,hand)*traction;
        lateral*=Mathf.Exp(-slipGrip*dt);
        float yawTarget=steering*Mathf.Sign(longitudinal)*Mathf.Min(Mathf.Abs(longitudinal)*.30f,1.75f)*Mathf.Lerp(1,.47f,kmh/top[vehicle])*(1+hand*.57f);
        yaw=Mathf.Lerp(yaw,yawTarget,dt*(vehicle==2?8:6));
        car.linearVelocity=f*longitudinal+r*lateral+Vector3.up*v.y;
        car.angularVelocity=Vector3.up*yaw;
        velocity=Mathf.Sqrt(v.x*v.x+v.z*v.z)*3.6f;
        float wear=velocity/3.6f*dt/(10*routeLengths[track]);fuel=Mathf.Max(0,fuel-wear);tyres=Mathf.Max(0,tyres-wear-(hand*.7f+brake*.4f)*dt*.002f);
        int next=Closest(car.position),n=Route.points.Length;
        if(timed)lapTime+=dt;
        if(sector<3&&next>=(sector+1)*n/4&&next<(sector+1)*n/4+24)sector++;
        if(nearest>n*.88f&&next<n*.12f&&longitudinal>0){
            if(timed&&sector==3){lastLap=lapTime;lap++;if(bestLap==0||lastLap<bestLap){bestLap=lastLap;PlayerPrefs.SetFloat("best-"+Route.id+"-"+vehicle+"-"+weather,bestLap);PlayerPrefs.Save();}}
            if(!timed||sector==3){timed=true;lapTime=0;sector=0;}
        }
        nearest=next;
        if(car.position.y<Route.points[nearest].y-18)ResetCar();
    }
    void LateUpdate(){if(mode!=2)return;Follow(1-Mathf.Exp(-10*Time.deltaTime));UpdateRain();}
    void Follow(float blend){
        Vector3 p=car.transform.position,forward=car.transform.forward;
        chaseDir=Vector3.Slerp(chaseDir,forward,blend);
        var pos=p-chaseDir*((vehicle==0?7.85f:9.2f)-pedal*.62f+brake*.48f)+Vector3.up*(vehicle==1?3.05f:vehicle==0?3.1f:3.65f);
        if(Physics.Raycast(pos+Vector3.up*5,Vector3.down,out var hit,14))pos.y=Mathf.Max(pos.y,hit.point.y+1.15f);
        float grade=0;
        if(Physics.Raycast(p+chaseDir*3.2f+Vector3.up*5,Vector3.down,out var ahead,13)&&Physics.Raycast(p-chaseDir*3.2f+Vector3.up*5,Vector3.down,out var behind,13))grade=(ahead.point.y-behind.point.y)/6.4f;
        cam.transform.position=pos;cam.transform.LookAt(p+chaseDir*3.8f+Vector3.up*((vehicle==1?.64f:.9f)+grade*3.8f));
        cam.fieldOfView=2*Mathf.Atan(Mathf.Tan((48+pedal*3-brake*1.4f)*Mathf.Deg2Rad*.5f)/(vehicle==1?1.10f:1))*Mathf.Rad2Deg;
        Vector3 nose=p+forward*1.55f,tail=p-forward*1.55f;
        bool contact=Physics.Raycast(nose+Vector3.up*3,Vector3.down,out var a,8);
        bool rear=Physics.Raycast(tail+Vector3.up*3,Vector3.down,out var b,8);
        contactShade.gameObject.SetActive(contact&&rear);
        if(contact&&rear){
            var normal=(a.normal+b.normal).normalized;
            contactShade.SetPositionAndRotation((a.point+b.point)*.5f+normal*.026f,Quaternion.LookRotation(Vector3.ProjectOnPlane(forward,normal),normal));
            shell.localRotation=Quaternion.Slerp(shell.localRotation,Quaternion.Euler(-Mathf.Atan2(a.point.y-b.point.y,3.1f)*Mathf.Rad2Deg,0,0),blend);
        }
        wheelRoll=(wheelRoll+Vector3.Dot(car.linearVelocity,forward)*Time.deltaTime*145)%360;
        for(int i=0;i<wheels.Length;i++)wheels[i].localRotation=wheelBase[i]*Quaternion.Euler(wheelRoll,wheels[i].name.StartsWith("Front")?steering*18:0,0);
    }
    void OriginalPaint(Transform model){
        foreach(var renderer in model.GetComponentsInChildren<MeshRenderer>()){
            var slots=renderer.sharedMaterials;
            for(int i=0;i<slots.Length;i++){
                var source=slots[i];
                if(!vehiclePaints.TryGetValue(source,out var native)){native=new Material(source);native.shader=originalCar.shader;native.renderQueue=source.renderQueue;vehiclePaints[source]=native;}
                slots[i]=native;
            }
            renderer.sharedMaterials=slots;
        }
    }
    void CreateRain(){
        drops=new Vector3[600];rainIndices=new int[drops.Length];for(int i=0;i<drops.Length;i++)rainIndices[i]=i;
        rainMesh=new Mesh{name="Local rain"};rainMesh.MarkDynamic();rainMesh.vertices=drops;
        rainObject=new GameObject("Weather rain");rainObject.AddComponent<MeshFilter>().sharedMesh=rainMesh;
        var rr=rainObject.AddComponent<MeshRenderer>();rr.sharedMaterial=rainMaterial;rr.shadowCastingMode=ShadowCastingMode.Off;rainObject.SetActive(false);
    }
    void UpdateRain(){
        bool wet=weather>=1&&weather<=3;rainObject.SetActive(wet);if(!wet)return;
        rainClock+=Time.deltaTime;int count=(weather*60+quality*24)*2;
        Vector3 pos=car.transform.position;
        for(int i=0;i<count;i+=2){
            float x=Mathf.Repeat(i*13.713f+rainClock*2-pos.x,28)-14;
            float z=Mathf.Repeat(i*8.337f+rainClock*1.5f-pos.z,28)-14;
            float y=Mathf.Repeat(i*4.121f-rainClock*(12+weather*2)-pos.y,12);
            drops[i]=new Vector3(x,y,z);drops[i+1]=drops[i]+new Vector3(.11f,-.42f-weather*.09f,.14f);
        }
        rainObject.transform.position=pos;rainMesh.vertices=drops;rainMesh.SetIndices(rainIndices,0,count,MeshTopology.Lines,0,false);
        rainMesh.bounds=new Bounds(Vector3.up*5,new Vector3(30,15,30));
    }
}
