Shader "Rally/Full rain" { SubShader { Tags {"Queue"="Transparent" "RenderType"="Transparent"} Pass { Blend SrcAlpha OneMinusSrcAlpha ZWrite Off Cull Off
CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "UnityCG.cginc"
float4 vert(float4 v:POSITION):SV_POSITION{return UnityObjectToClipPos(v);}
fixed4 frag():SV_Target{return fixed4(.72,.82,.88,.63);}
ENDCG
} } }
