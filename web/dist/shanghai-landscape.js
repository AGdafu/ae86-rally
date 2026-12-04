import * as THREE from 'three'

const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
function hullOf(points) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.z - b.z)
  const lower = [], upper = []
  for (const p of sorted) { while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p) }
  for (const p of sorted.slice().reverse()) { while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p) }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}
function offsetHull(hull, distance) {
  return hull.map((p, i) => {
    const before = hull[(i + hull.length - 1) % hull.length], after = hull[(i + 1) % hull.length]
    const n1 = new THREE.Vector2(p.z - before.z, before.x - p.x).normalize()
    const n2 = new THREE.Vector2(after.z - p.z, p.x - after.x).normalize()
    const bisector = n1.clone().add(n2).normalize(), amount = distance / Math.max(.2, bisector.dot(n1))
    return { x: p.x + bisector.x * amount, z: p.z + bisector.y * amount }
  })
}
function ringSamples(ring, subdivisions) {
  const points = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    for (let k = 0; k < subdivisions[i]; k++) {
      const t = k / subdivisions[i]
      points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    }
  }
  return points
}

// The perimeter is one continuous earthwork around the complete venue envelope,
// not a collection of stretched tree meshes. Groves occupy two belts on its
// shoulder; glades preserve gaps and allow the buildings to remain landmarks.
export function createShanghaiLandscape(track, footprints) {
  const points = [...track.surfaceSamples.filter((_, i) => i % 5 === 0), ...track.pitSurfaceSamples.filter((_, i) => i % 3 === 0)].map(p => ({ x: p.x, z: p.z }))
  for (const { frame, width, depth } of footprints) {
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) {
      const p = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), frame.yaw).add(frame.origin)
      points.push({ x: p.x, z: p.z })
    }
  }
  const hull = hullOf(points)
  const subdivisions = hull.map((a, i) => Math.max(1, Math.ceil(Math.hypot(a.x - hull[(i + 1) % hull.length].x, a.z - hull[(i + 1) % hull.length].z) / 6)))
  const profiles = [
    [10, -.025, track.groundColor], [18, .6, '#acb975'], [30, 3, '#9bab64'],
    [44, 3.8, '#839958'], [59, .6, '#8da661'], [75, 4.8, '#92ac6c'], [94, -.25, track.groundColor],
  ]
  const rings = profiles.map(([offset]) => ringSamples(offsetHull(hull, offset), subdivisions))
  const count = rings[0].length, positions = [], colors = [], indices = []
  for (let r = 0; r < rings.length; r++) {
    const color = new THREE.Color(profiles[r][2])
    for (let i = 0; i < count; i++) {
      const p = rings[r][i]
      // Height variation follows the ring continuously, including its seam.
      const wave = 1 + .09 * Math.sin(i / count * Math.PI * 6) + .04 * Math.sin(i / count * Math.PI * 14)
      positions.push(p.x, profiles[r][1] * wave, p.z)
      colors.push(color.r, color.g, color.b)
      if (r < rings.length - 1) {
        const j = (i + 1) % count, a = r * count + i, b = r * count + j, c = (r + 1) * count + i, d = (r + 1) * count + j
        indices.push(a, b, c, b, d, c)
      }
    }
  }
  const trees = [], foliage = [], trunks = [], treeRing = ringSamples(offsetHull(hull, 30), subdivisions)
  const rearRing = ringSamples(offsetHull(hull, 44), subdivisions)
  function addTree(p, index, rear = false) {
    const noise = Math.sin(index * 3.731 + (rear ? 7 : 0)), height = 5.4 + (noise + 1) * .85
    const ground = (rear ? 3.8 : 3) * (1 + .09 * Math.sin(index / count * Math.PI * 6) + .04 * Math.sin(index / count * Math.PI * 14))
    const x = p.x, z = p.z, radius = 2.2 + (noise + 1) * .24
    trees.push({ x, z, radius: radius * 1.6, baseHeight: ground, height: height * 1.1, belt: rear ? 1 : 0, index })
    trunks.push({ position: [x, ground + height * .31, z], rotation: noise, size: [.25, height * .62, .26], color: '#665c47' })
    // Three upright, overlapping lobes make a branched crown, never a pancake.
    const shades = ['#435d40', '#526b45', '#5f774c']
    foliage.push({ position: [x, ground + height * .73, z], rotation: noise, size: [radius * 1.45, height * .52, radius * 1.38], color: shades[index % 3] })
    foliage.push({ position: [x - radius * .45, ground + height * .59, z + radius * .12], rotation: -noise, size: [radius * 1.28, height * .44, radius * 1.28], color: shades[(index + 1) % 3] })
    foliage.push({ position: [x + radius * .43, ground + height * .57, z - radius * .2], rotation: noise + 1, size: [radius * 1.3, height * .46, radius * 1.25], color: shades[(index + 2) % 3] })
  }
  // Five trees, then a glade: intentional woodland rooms, not uniform grid
  // scattering. The second row adds depth only at the centre of each grove.
  for (let i = 0; i < count; i++) {
    const group = i % 8
    if (group >= 5) continue
    addTree(treeRing[i], i)
    if (group === 0 || group === 2 || group === 4) addTree(rearRing[i], i, true)
  }
  return {
    banks: { positions, colors, indices }, foliage, trunks, trees,
    metadata: { hull, ringCount: count, profiles, treeCount: trees.length, crowns: foliage.length, triangles: indices.length / 3, continuous: true, decorativeOnly: true },
  }
}

export function landscapeGeometry(landscape) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(landscape.banks.positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(landscape.banks.colors, 3))
  geometry.setIndex(landscape.banks.indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
