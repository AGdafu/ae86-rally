mergeInto(LibraryManager.library,{
 RallyDriveStep:function(x,z,fx,fz,a,b,yaw,dt,out){
   var result=window.rallyDrive.step(x,z,fx,fz,a,b,yaw,dt);
   HEAPF32.set(result,out>>>2);
 }
});