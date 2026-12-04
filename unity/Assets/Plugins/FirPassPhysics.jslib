mergeInto(LibraryManager.library,{FirPassBuffer:function(address){
 window.firPassBuffer=function(){return HEAPF32.subarray(address>>>2,(address>>>2)+23)};
},FirPassBaleBuffer:function(address,length){
 window.firPassBales=function(){return HEAPF32.subarray(address>>>2,(address>>>2)+length)};
}});
