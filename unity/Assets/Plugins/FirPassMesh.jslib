mergeInto(LibraryManager.library,{
 SelectMeshSet:function(name){
  var id=UTF8ToString(name),sets=window.rallyMeshSets||(window.rallyMeshSets={});
  window.firPassVehicle=sets[id]=[];
 },
 FirPassMesh:function(slot,name,p,n,uv,rgb,vertices,normals,uvs,colors,ix,count,parts,groups){
  var read=function(ptr,len){return HEAPF32.slice(ptr>>>2,(ptr>>>2)+len)};
  var xyz=function(ptr,len){
    var a=read(ptr,len*3);
    for(var i=2;i<a.length;i+=3)a[i]=-a[i];
    return a;
  };
  var triangles=new Uint32Array(HEAPU32.slice(ix>>>2,(ix>>>2)+count));
  for(var i=0;i<count;i+=3){var swap=triangles[i+1];triangles[i+1]=triangles[i+2];triangles[i+2]=swap;}
  var channels=read(rgb,colors*4),tints=new Float32Array(colors*3);
  for(var i=0;i<colors;i++){for(var k=0;k<3;k++)tints[3*i+k]=channels[4*i+k];}
  var vehicle=window.firPassVehicle||(window.firPassVehicle=[]);
  vehicle[slot]={name:UTF8ToString(name),position:xyz(p,vertices),normal:xyz(n,normals),uv:read(uv,uvs*2),color:tints,
   index:triangles,parts:HEAP32.slice(parts>>>2,(parts>>>2)+groups)};
 }
});