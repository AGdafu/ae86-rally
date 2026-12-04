import { CatmullRomCurve3 } from 'three'
import { buildStage } from './mountain-stage.js'

self.onmessage = ({data: {curve, training}}) => {
  const stage = buildStage(new CatmullRomCurve3().fromJSON(curve), training)
  const buffers = new Set([stage.grid.coordinates.buffer, stage.grid.pos.buffer])
  function geometry(source) {
    const attributes = {}
    for (const [name, attr] of Object.entries(source.attributes)) {
      attributes[name] = {array: attr.array, size: attr.itemSize, normalized: attr.normalized}
      buffers.add(attr.array.buffer)
    }
    const index = source.index?.array
    if (index) buffers.add(index.buffer)
    return {attributes, index, groups: source.groups}
  }
  const {groundAt, stageSurfaceAt, pathAt, ...data} = stage
  data.land = geometry(stage.land)
  data.ridges = geometry(stage.ridges)
  data.variants = Object.fromEntries(Object.entries(stage.variants).map(([k,g]) => [k,geometry(g)]))
  for (const [name, matrices] of Object.entries(stage.objects)) {
    const packed = new Float64Array(matrices.length * 16)
    matrices.forEach((m,i) => m.toArray(packed, i*16))
    data.objects[name] = packed
    buffers.add(packed.buffer)
  }
  self.postMessage(data, [...buffers])
}
