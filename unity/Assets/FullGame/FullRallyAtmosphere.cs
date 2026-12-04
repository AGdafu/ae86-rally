using UnityEngine;
public partial class FullRallyGame {
    public Material originalSky,originalCar;
    static Color Srgb(string h){ColorUtility.TryParseHtmlString("#"+h,out var c);return c;}
    static Color Lin(string h)=>Srgb(h).linear;
    void OriginalAtmosphere(){
        bool snow=track==3,day=hour<=1,clear=weather==0,night=hour==3;
        float rain=weather==1?.34f:weather==2?.66f:weather==3?1:0;
        var sky=Lin(new[]{"acc9da","8fb7d0","9a6650","05080c"}[hour]);var fog=hour==0?Lin("e4d8c1"):day&&clear?Lin(snow?"d8e3e9":"e3e6d8"):sky;
        var zenith=hour==1&&clear?Lin(snow?"90b1ca":"499bd6"):sky;
        float near=day&&clear?(snow?94:92):165,far=day&&clear?(snow?530:420):828;
        bool clouds=track==2&&day&&clear;
        var skyBottom=clouds?Lin("e3e6d8"):fog;var skyTop=clouds?Lin("499bd6"):zenith;
        if(!clear){
            var h=Lin(new[]{"96a6b1","a7b7b2","98aaa0","bccdd8"}[track]);var z=Lin(new[]{"748492","677b7b","768988","73899f"}[track]);
            float shade=new[]{0,.10f,.36f,.67f,.04f,.16f}[weather];
            skyBottom=Color.Lerp(h,Lin("475965"),shade);skyTop=Color.Lerp(z,Lin("283848"),shade);
            if(!day){skyBottom=Color.Lerp(skyBottom,Lin(night?"0b1116":"74594f"),night?.98f:.45f);skyTop=Color.Lerp(skyTop,sky,night?.995f:.32f);}
            fog=skyBottom;far=(snow?520:330)*new[]{1,.9f,.57f,.31f,.52f,.17f}[weather];
            near=far*new[]{0,.20f,.15f,.10f,.10f,.06f}[weather];
        }
        cam.farClipPlane=900;cam.clearFlags=CameraClearFlags.Skybox;RenderSettings.skybox=originalSky;
        Shader.SetGlobalVector("_SkyBottom",skyBottom);Shader.SetGlobalVector("_SkyTop",skyTop);Shader.SetGlobalVector("_SkyStyle",new Vector4(clouds?1:0,(!clear&&(track==0||track==2))?1:0));
        float hemi=day&&clear?(snow?1.41f:1.54f):new[]{1.32f,.72f,.64f,.2f}[hour];
        Shader.SetGlobalVector("_RaceSkyLight",Lin(hour==2?"e1a47f":hour==1?(snow?"dcebf8":"fff4dc"):"c5d5d5")*hemi*(1-rain*.28f));
        Shader.SetGlobalVector("_RaceGroundLight",Lin(night?"020407":hour==1?(snow?"a0b6c3":"b5a083"):"24372f")*hemi*(1-rain*.28f));
        Shader.SetGlobalVector("_RaceAmbient",Lin(hour==2?"d4a08c":night?"58708a":"c4d2d8")*new[]{.29f,.24f,.36f,.11f}[hour]*(1-rain*.22f));
        Vector3 lightDir=(hour==0?new Vector3(117,51,75):hour==1?new Vector3(-48,150,-37.5f):new Vector3(-90,130,-80)).normalized;
        float sunlight=(day&&clear?(snow?1.95f:2.30f):new[]{2.25f,3.6f,2.85f,.12f}[hour])*new[]{1,.68f,.43f,.24f,.73f,.42f}[weather];
        Shader.SetGlobalVector("_CourseSun",lightDir);Shader.SetGlobalVector("_RaceSunColor",Lin(hour==0&&clear?"ffe1b5":hour==2?"ff9a55":night?"647d9b":!clear?"dae4eb":hour==1?"fff8ed":"ffedc3")*sunlight);
        Shader.SetGlobalVector("_RaceFog",fog.gamma);Shader.SetGlobalVector("_RaceDistance",new Vector4(near,far,new[]{.97f,.98f,.84f,.46f}[hour]*new[]{1,.97f,.86f,.72f,.98f,.89f}[weather],rain*.31f));
        Shader.SetGlobalFloat("_RaceWeatherFog",clear?0:1);sun.transform.rotation=Quaternion.LookRotation(-lightDir);
        QualitySettings.antiAliasing=quality==2?2:0;QualitySettings.shadowDistance=35;sun.shadows=LightShadows.None;
    }
}
