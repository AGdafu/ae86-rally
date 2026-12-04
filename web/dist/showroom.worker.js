import {createShowroom} from './showroom-renderer.jsx'
let showroom
self.onmessage=({data})=>{
  if(data.type==='open')showroom=createShowroom(data.canvas,data.options,message=>self.postMessage(message))
  else showroom.input(data)
}
