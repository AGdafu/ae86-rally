mergeInto(LibraryManager.library,{
 FullPerfSwitch:function(enabled){
  var g=GLctx;
  if(!g.fullRallyStats){
   if(!enabled)return;
   var s=g.fullRallyStats={calls:0,tris:0,active:false};
   ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'].forEach(function(name){
    var old=g[name];g[name]=function(mode,a,b,c,d){
     if(s.active){
      var elements=name.indexOf('Elements')>=0;
      var count=elements?a:b;
      var instances=name.indexOf('Instanced')<0?1:(elements?d:c);
      s.calls++;if(mode===4)s.tris+=Math.floor(count/3)*instances;else if(mode===5||mode===6)s.tris+=Math.max(0,count-2)*instances;
     }
     return old.apply(g,arguments);
    };
   });
  }
  g.fullRallyStats.active=!!enabled;g.fullRallyStats.calls=g.fullRallyStats.tris=0;
 },
 FullPerfRead:function(ptr){
  var s=GLctx.fullRallyStats; HEAP32[ptr>>2]=s.calls;HEAP32[(ptr>>2)+1]=s.tris;s.calls=s.tris=0;
 },
 FullPerfState:function(track,car,mode,fps,speed,gear,lap,clock,steer,brake,hand,weather,hour,quality,draws,tris,x,z){
  window.ae86Perf={track:track,car:car,mode:mode,fps:fps,speed:speed,gear:gear,lap:lap,clock:clock,steer:steer,brake:brake,hand:hand,weather:weather,hour:hour,quality:quality,draws:draws,tris:tris,x:x,z:z};
 }
});
