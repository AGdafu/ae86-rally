using System;
using UnityEngine;
public partial class FullRallyGame {
    static readonly Color Ink=new Color(.03f,.05f,.054f),Panel=new Color(.10f,.13f,.14f),Line=new Color(.27f,.30f,.31f),Paper=Color.white,Muted=new Color(.78f,.81f,.80f),Amber=new Color(.915f,1,.28f);
    static readonly string[] Short={"AE86 新手","R1 甩尾","FE 红线"},Badge={"86","R1","FE"},Info={"轻巧的后驱街车，适合练刹车点和入弯节奏。","四驱拉力车出弯加速快，入弯前要留足刹车距离。","低重心方程式赛车，适合用干净的走线跑高速弯。"};
    static readonly Color[] BadgeColors={Amber,new Color(1,.80f,.27f),new Color(.93f,.20f,.20f)};
    public Texture2D[] routeMaps;public TextAsset mapData;
    [Serializable] class MapRects { public MapBox[] maps; }
    [Serializable] class MapBox { public float x,y,width,height; }
    MapBox[] mapRects;GUIStyle type;Vector2 scroll;float uiScale,uiX,uiY;
    Camera showroomCam;RenderTexture showroomTarget;GameObject showroomCar;int showroomId=-1;float orbit=-32;bool dragging;
    void BuildMaps(){mapRects=JsonUtility.FromJson<MapRects>(mapData.text).maps;}
    void Box(float x,float y,float w,float h,Color c){GUI.color=c;GUI.DrawTexture(new Rect(x,y,w,h),Texture2D.whiteTexture);GUI.color=Color.white;}
    void Text(float x,float y,float w,float h,string s,int size,Color color,TextAnchor align=TextAnchor.MiddleLeft,bool bold=false){
        type.fontSize=size;type.alignment=align;type.normal.textColor=color;type.fontStyle=bold?FontStyle.Bold:FontStyle.Normal;
        GUI.Label(new Rect(x,y,w,h),s,type);
    }
    void Frame(Rect r,Color color){Box(r.x,r.y,r.width,2,color);Box(r.x,r.yMax-2,r.width,2,color);Box(r.x,r.y,2,r.height,color);Box(r.xMax-2,r.y,2,r.height,color);}
    bool Button(float x,float y,float w,float h,string s,bool selected=false){
        var r=new Rect(x,y,w,h);Box(x,y,w,h,selected?new Color(.20f,.22f,.05f):new Color(.075f,.09f,.095f,.88f));
        Frame(r,selected?Amber:new Color(.15f,.18f,.18f));Text(x+2,y,w-4,h,s,13,selected?Amber:Paper,TextAnchor.MiddleCenter,true);
        return GUI.Button(r,GUIContent.none,GUIStyle.none);
    }
    static string Clock(float t){int ms=Mathf.FloorToInt(t*1000);return string.Format("{0}:{1:00}.{2:000}",ms/60000,ms/1000%60,ms%1000);}
    void OnGUI(){
        if(type==null){type=new GUIStyle(GUI.skin.label);type.font=interfaceFont;type.padding=new RectOffset(0,0,0,0);type.clipping=TextClipping.Clip;}
        uiScale=Mathf.Min(Screen.width/1280f,Screen.height/720f);uiX=(Screen.width-1280*uiScale)/2;uiY=(Screen.height-720*uiScale)/2;
        var prev=GUI.matrix;GUI.matrix=Matrix4x4.TRS(new Vector3(uiX,uiY,0),Quaternion.identity,Vector3.one*uiScale);
        if(mode==0||mode==1)MenuUI();else{
            Hud();if(mode==3){Box(0,0,1280,720,new Color(0,0,0,.65f));Box(421,181,438,342,Ink);Box(421,181,438,3,Amber);Text(455,202,340,58,"控制设置",31,Paper,TextAnchor.MiddleLeft,true);
                if(Button(458,283,362,51,"继续驾驶",true))Resume();
                if(Button(458,346,362,51,"重新发车")){Resume();ResetCar();}
                if(Button(458,409,362,51,"返回选车与赛道"))Menu();}
        }
        if(diagnostics){Box(12,686,405,25,new Color(.035f,.05f,.055f,.93f));Text(20,687,398,22,string.Format("{0:0} FPS     {1} 绘制调用     {2:N0} 三角形",fps,draws,tris),13,Amber);}
        GUI.matrix=prev;
    }
    void BadgeUI(){Box(28,24,39,39,BadgeColors[vehicle]);Text(28,24,39,39,Badge[vehicle],12,Color.black,TextAnchor.MiddleCenter,true);Text(78,25,265,37,Tracks[track],13,Paper,TextAnchor.MiddleLeft,true);}
    void Choices(float y,string label,string[] choices,ref int selected){
        Text(0,y,45,35,label,12,Muted);float w=68;
        for(int i=0;i<choices.Length;i++)if(Button(46+i*(w+5),y,w,35,choices[i],i==selected))selected=i;
    }
    void MenuUI(){
        Box(0,0,1280,720,new Color(.027f,.041f,.044f));Box(26,22,1228,686,Ink);Frame(new Rect(26,22,1228,686),Line);Box(26,22,1228,4,Amber);BadgeUI();
        Text(51,55,500,35,"选择赛道",26,Paper,TextAnchor.MiddleLeft,true);
        scroll=GUI.BeginScrollView(new Rect(51,101,1178,523),scroll,new Rect(0,0,1166,635),false,true);
        for(int i=0;i<4;i++){
            float x=i*295;var r=new Rect(x,0,282,212);Box(x,0,282,212,Panel);GUI.DrawTexture(new Rect(x+2,2,278,156),covers[i],ScaleMode.ScaleAndCrop);
            Text(x+9,160,265,28,Tracks[i],20,Paper,TextAnchor.MiddleLeft,true);
            Text(x+9,187,265,21,new[]{"0.73 km · 中等","0.48 km · 中等","0.70 km · 中等","1.30 km · 困难"}[i],12,Muted);
            Frame(r,track==i?Amber:Line);if(GUI.Button(r,GUIContent.none,GUIStyle.none)&&mode==0)track=i;
        }
        Text(0,224,350,39,"选择车辆",23,Paper,TextAnchor.MiddleLeft,true);
        for(int i=0;i<3;i++){
            float x=i*231;var r=new Rect(x,265,222,207);Box(x,265,222,207,Panel);GUI.DrawTexture(new Rect(x+2,267,218,121),carCovers[i],ScaleMode.ScaleAndCrop);
            Text(x+9,390,207,27,Short[i],18,Paper,TextAnchor.MiddleLeft,true);type.wordWrap=true;Text(x+9,416,201,45,Info[i],14,Muted,TextAnchor.UpperLeft);type.wordWrap=false;
            Frame(r,i==vehicle?Amber:Line);if(GUI.Button(r,GUIContent.none,GUIStyle.none)&&mode==0)vehicle=i;
        }
        var preview=new Rect(696,265,472,207);Box(preview.x,preview.y,preview.width,preview.height,new Color(.067f,.085f,.095f));
        if(showroomTarget)GUI.DrawTexture(preview,showroomTarget,ScaleMode.ScaleToFit,false);
        Frame(preview,Line);Box(711,436,84,23,new Color(0,0,0,.65f));Text(714,437,78,20,"拖动旋转 360°",10,Muted,TextAnchor.MiddleCenter);
        var ev=Event.current;if(ev.type==EventType.MouseDown&&preview.Contains(ev.mousePosition)){dragging=true;ev.Use();}
        if(dragging&&ev.type==EventType.MouseDrag){orbit+=ev.delta.x*.7f;ev.Use();}if(ev.type==EventType.MouseUp)dragging=false;
        Choices(483,"时间",Hours,ref hour);Choices(526,"天气",Weather,ref weather);int before=quality;Choices(569,"画质",Quality,ref quality);
        if(before!=quality){PlayerPrefs.SetInt("fullQuality",quality);PlayerPrefs.Save();}
        GUI.EndScrollView();
        Box(51,635,1178,48,Amber);Text(67,638,960,41,mode==1?"正在铺设赛道与障碍…":"驾驶此赛道",14,Ink,TextAnchor.MiddleLeft,true);
        Text(1145,636,67,46,"→",28,Ink,TextAnchor.MiddleRight);
        if(mode==0&&GUI.Button(new Rect(51,635,1178,48),GUIContent.none,GUIStyle.none))StartRace();
    }
    void Showroom(){
        if(mode!=0){if(showroomCam)showroomCam.enabled=false;return;}
        if(!showroomCam){
            showroomTarget=new RenderTexture(556,260,16);showroomCam=new GameObject("Vehicle management camera").AddComponent<Camera>();
            showroomCam.targetTexture=showroomTarget;showroomCam.clearFlags=CameraClearFlags.SolidColor;showroomCam.backgroundColor=new Color(.067f,.085f,.095f);
            showroomCam.cullingMask=1<<9;showroomCam.nearClipPlane=.05f;showroomCam.farClipPlane=30;showroomCam.fieldOfView=31;
            var floor=new GameObject("Showroom turntable");floor.transform.position=new Vector3(0,-400.03f,0);floor.layer=9;
            var mat=new Material(Shader.Find("Rally/Full course"));floor.AddComponent<MeshRenderer>().sharedMaterial=mat;
            const int segments=64;var points=new Vector3[segments+1];var indices=new int[3*segments];var cs=new Color32[segments+1];
            for(int i=0;i<segments;i++){float a=2*Mathf.PI*i/segments;points[i+1]=new Vector3(4.5f*Mathf.Cos(a),0,4.5f*Mathf.Sin(a));indices[3*i+1]=1+(i+1)%segments;indices[3*i+2]=1+i;}
            for(int i=0;i<cs.Length;i++)cs[i]=new Color32(67,83,98,255);
            var m=new Mesh{name="Showroom floor",vertices=points,colors32=cs,triangles=indices};m.RecalculateNormals();floor.AddComponent<MeshFilter>().sharedMesh=m;
        }
        if(showroomId!=vehicle){if(showroomCar)Destroy(showroomCar);showroomCar=Instantiate(models[vehicle],new Vector3(0,-400,0),Quaternion.identity);OriginalPaint(showroomCar.transform);
            foreach(var t in showroomCar.GetComponentsInChildren<Transform>())t.gameObject.layer=9;showroomId=vehicle;}
        var target=new Vector3(0,-399.4f,0);showroomCam.transform.position=target+Quaternion.Euler(0,orbit-12,0)*new Vector3(0,2.7f,7.1f);showroomCam.transform.LookAt(target);showroomCam.enabled=true;
    }
    void Hud(){
        var dark=new Color(.018f,.033f,.04f,.73f);BadgeUI();
        if(Button(1012,25,76,38,"地图选择")){Menu();scroll=Vector2.zero;return;}
        if(Button(1094,25,76,38,"车辆管理")){Menu();scroll=new Vector2(0,112);return;}
        if(Button(1176,25,76,38,"控制设置"))Pause();
        Box(1179,66,73,18,dark);Text(1182,65,66,19,Mathf.RoundToInt(fps)+" 帧/秒",10,Muted,TextAnchor.MiddleCenter,true);
        Box(28,96,180,56,dark);Box(28,96,3,56,Amber);
        Text(43,100,100,21,"CURRENT · LAP",12,Muted,TextAnchor.MiddleLeft,true);
        for(int j=0;j<19;j++)Box(143+j,111,1,1,new Color(1,1,1,1-j/20f));
        Text(165,101,32,19,lap.ToString("00"),12,Muted,TextAnchor.MiddleLeft,true);
        Text(43,119,160,28,timed?Clock(lapTime):"Cross line to start",15,Paper,TextAnchor.MiddleLeft,true);
        const float x=1050,y=94,size=202;Box(x,y,size,size,dark);GUI.DrawTexture(new Rect(x+5,y+5,size-10,size-10),routeMaps[track]);
        var b=mapRects[track];float extent=Mathf.Max(b.width,b.height),mx=x+5+(size-10)*((car.position.x-b.x+(extent-b.width)/2)/extent),my=y+5+(size-10)*((-car.position.z-b.y+(extent-b.height)/2)/extent);
        var save=GUI.matrix;GUIUtility.RotateAroundPivot(car.rotation.eulerAngles.y,new Vector2(mx,my));Text(mx-8,my-8,16,16,"▲",12,Paper,TextAnchor.MiddleCenter);GUI.matrix=save;
        for(int i=0;i<2;i++){float bx=x+i*101;Box(bx,y+203,100,40,dark);Text(bx+8,y+205,90,17,i==0?"上圈":"最佳",9,Muted);float t=i==0?lastLap:bestLap;Text(bx+8,y+221,90,17,t>0?Clock(t):"--:--.---",12,Amber,TextAnchor.MiddleLeft,true);}
        Box(564,641,152,69,dark);Box(564,708,152,2,Amber);
        string act=hand>.45f?"手刹":brake>.4f?"制动":gear<0?"倒车":pedal>.25f?"给油":velocity<.8f?"停车":"滑行";
        var d1=Route.points[(nearest+4)%Route.points.Length]-Route.points[nearest];var d2=Route.points[(nearest+13)%Route.points.Length]-Route.points[(nearest+4)%Route.points.Length];var turn=Vector3.SignedAngle(d1,d2,Vector3.up);
        string road=(!timed&&velocity<1)?"起点":Mathf.Abs(turn)<9?"直道":turn>0?"右弯":"左弯";
        Text(572,645,136,23,"S"+(sector+1)+"  "+road+" · "+(track==3&&nearest>345?"冰面":"柏油")+"  | "+act,11,Paper,TextAnchor.MiddleCenter,true);
        Text(577,675,33,26,gear<0?"R":"A"+gear,14,Amber,TextAnchor.MiddleRight,true);Text(613,663,53,42,Mathf.RoundToInt(velocity).ToString("00"),32,Paper,TextAnchor.MiddleCenter,true);Text(668,683,37,18,"KM/H",10,Amber,TextAnchor.MiddleLeft,true);
        Box(1120,619,142,83,new Color(.025f,.04f,.04f,.89f));Box(1120,619,2,83,Amber);
        for(int j=0;j<2;j++){float val=j==0?tyres:fuel,yy=625+35*j;Text(1132,yy,82,25,j==0?"轮胎 M":"油量",12,Muted,TextAnchor.MiddleLeft,true);
            Text(1199,yy,52,25,Mathf.CeilToInt(val*100)+"%",17,Paper,TextAnchor.MiddleRight,true);Box(1132,yy+28,120*val,3,new Color(.64f,.73f,.36f));}
        Text(28,674,300,19,"CLOSED CIRCUIT · GRIP MODEL V2",10,new Color(.79f,.81f,.77f,.68f),TextAnchor.MiddleLeft,true);
    }
}
