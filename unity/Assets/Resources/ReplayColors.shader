Shader "Rally/ReplayColors" {
 SubShader {
  Pass {
   Cull Off
   CGPROGRAM
   #pragma vertex vert
   #pragma fragment frag
   #include "UnityCG.cginc"
   struct appdata {float4 vertex:POSITION; float4 color:COLOR; float3 normal:NORMAL;};
   struct v2f {float4 pos:SV_POSITION; float4 color:COLOR;};
   v2f vert(appdata v){v2f o;o.pos=UnityObjectToClipPos(v.vertex);float3 n=UnityObjectToWorldNormal(v.normal);o.color=float4(v.color.rgb*(.74+.26*abs(dot(n,normalize(float3(-.5,.85,-.25))))),1);return o;}
   fixed4 frag(v2f i):SV_Target{return i.color;}
   ENDCG
  }
 }
}
