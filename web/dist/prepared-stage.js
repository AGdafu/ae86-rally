import { BufferGeometry, BufferAttribute, Matrix4, Vector3 } from 'three'
import { stageSamplers, buildStage } from './mountain-stage.js'

const stages = new WeakMap()

export function prepareMountainStage(track) {
  if (stages.has(track.curve)) return stages.get(track.curve)
  const training = track.id === 'monza_stylized'
  const loading = new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./stage-builder.worker.js', import.meta.url), {type:'module'})
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message)) }
    worker.onmessage = ({data}) => { worker.terminate(); resolve(data) }
    worker.postMessage({curve:track.curve.toJSON(), training})
  }).then(data => {
    function geometry({attributes,index,groups}) {
      const result = new BufferGeometry()
      for (const [name,{array,size,normalized}] of Object.entries(attributes))
        result.setAttribute(name, new BufferAttribute(array,size,normalized))
      if (index) result.setIndex(new BufferAttribute(index,1))
      result.groups = groups
      return result
    }
    data.land = geometry(data.land)
    data.ridges = geometry(data.ridges)
    for (const k of Object.keys(data.variants)) data.variants[k] = geometry(data.variants[k])
    for (const [k,packed] of Object.entries(data.objects))
      data.objects[k] = Array.from({length:packed.length/16}, (_,i) => new Matrix4().fromArray(packed,i*16))
    const point = p => new Vector3(p.x,p.y,p.z)
    data.rails = data.rails.map(pair => pair.map(point))
    data.posts = data.posts.map(point)
    data.markers = data.markers.map(point)
    return Object.assign(data, stageSamplers(data.grid))
  }, () => buildStage(track.curve, training))
  stages.set(track.curve, loading)
  return loading
}
