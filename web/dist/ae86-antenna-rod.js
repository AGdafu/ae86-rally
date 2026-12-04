import { CylinderGeometry, DynamicDrawUsage } from 'three'

// Adjacent rings share their vertices, including while the whip bends.
export function createAE86Whip(length) {
  const geometry = new CylinderGeometry(.009, .01368, length, 8, 8)
  geometry.translate(0, length / 2, 0)
  const { position, normal } = geometry.attributes
  const rest = position.array.slice(), restNormals = normal.array.slice()
  position.setUsage(DynamicDrawUsage)
  normal.setUsage(DynamicDrawUsage)
  let lastPitch = 0, lastRoll = 0

  function bend(pitch, roll) {
    if (lastPitch === pitch && lastRoll === roll) return
    lastPitch = pitch
    lastRoll = roll
    const angle = Math.hypot(pitch, roll)
    const dx = angle ? -roll / angle : 0, dz = angle ? pitch / angle : 0
    // Follow a circular arc of constant length. Rotate each cross section and
    // its normals with the tangent, leaving the foot and its tangent fixed.
    let previousY = -1, sin = 0, cos = 1, offset = 0, height = 0
    for (let i = 0; i < rest.length; i += 3) {
      const x = rest[i], y = rest[i + 1], z = rest[i + 2]
      if (y !== previousY) {
        previousY = y
        const turn = angle * y / length
        sin = Math.sin(turn)
        cos = Math.cos(turn)
        offset = angle > 1e-6 ? (1 - cos) * length / angle : y * turn / 2
        height = angle > 1e-6 ? sin * length / angle : y
      }
      const along = x * dx + z * dz
      const shift = offset + along * (cos - 1)
      position.array[i] = x + dx * shift
      position.array[i + 1] = height - along * sin
      position.array[i + 2] = z + dz * shift
      const nx = restNormals[i], ny = restNormals[i + 1], nz = restNormals[i + 2]
      const nAlong = nx * dx + nz * dz
      const nShift = nAlong * (cos - 1) + ny * sin
      normal.array[i] = nx + dx * nShift
      normal.array[i + 1] = ny * cos - nAlong * sin
      normal.array[i + 2] = nz + dz * nShift
    }
    position.needsUpdate = true
    normal.needsUpdate = true
  }
  return { geometry, bend }
}
