let context, voice, gain, filter, lastGear
async function unlock(){
 if(context){if(context.state==='suspended')await context.resume();return}
 context=new AudioContext()
 await context.resume()
 const response=await fetch('rally1-engine.wav')
 const buffer=await context.decodeAudioData(await response.arrayBuffer())
 voice=context.createBufferSource();voice.buffer=buffer;voice.loop=true
 gain=context.createGain();gain.gain.value=0
 filter=context.createBiquadFilter();filter.type='lowpass';filter.Q.value=.55
 voice.connect(gain).connect(filter).connect(context.destination)
 voice.start()
}
for(const e of ['pointerdown','keydown'])window.addEventListener(e,event=>{if(event.isTrusted)unlock().catch(err=>console.warn('Rally1 audio',err))})
window.addEventListener('blur',()=>{if(gain)gain.gain.setTargetAtTime(0,context.currentTime,.035)})
export function engine(d){
 if(!voice||!document.hasFocus())return
 const now=context.currentTime,t=Number(d.throttle),boost=Number(d.boosting)
 const level=(t||boost||d.speed>2 ? .018+t*.07+d.rpm*.035+boost*.025+Math.min(1,d.speed/105)*.018 : 0)*.3*1.8*.65**1.18
 const rate=.88+d.rpm*.42+t*.065+boost*.045
 if(Number.isInteger(lastGear)&&Number.isInteger(d.gear)&&d.gear!==lastGear){
   gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(level*.42,now,.035);gain.gain.setTargetAtTime(level,now+.06,.055)
   voice.playbackRate.cancelScheduledValues(now);voice.playbackRate.setTargetAtTime(Math.max(.78,rate-.1),now,.035);voice.playbackRate.setTargetAtTime(rate+.1,now+.06,.055)
 }else{gain.gain.setTargetAtTime(level,now,.075);voice.playbackRate.setTargetAtTime(rate,now,.07)}
 filter.frequency.setTargetAtTime(2350+d.rpm*1650+t*180+boost*460,now,.08)
 lastGear=d.gear
}