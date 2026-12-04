Shader "Rally/Monza translucent enclosure"{SubShader{Tags{"Queue"="Transparent" "RenderType"="Transparent"} Pass{ZWrite Off Cull Off Blend SrcAlpha OneMinusSrcAlpha
CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "UnityCG.cginc"
#include "OriginalLight.cginc"
float _RaceWeatherFog;struct A{float4 p:POSITION;float4 c:COLOR;};struct O{float4 p:SV_POSITION;float4 c:COLOR;float z:TEXCOORD0;};O vert(A a){O o;o.p=UnityObjectToClipPos(a.p);o.c=a.c;o.z=-UnityObjectToViewPos(a.p).z;return o;}
fixed4 frag(O i):SV_Target{return float4(displayRGB(i.c.rgb),i.c.a*(1-smoothstep(_RaceDistance.x,_RaceDistance.y,i.z)*_RaceWeatherFog));}
ENDCG
}}}
