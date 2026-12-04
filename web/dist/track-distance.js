// Each box encloses its segments, including the last segment back to the start.
// A box outside the current best radius cannot contain a closer point.
export function indexTrack(samples) {
  const blocks = []
  const count = samples.length
  for (let start = 0; start < count; start += 24) {
    const end = Math.min(count, start + 24)
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (let i = start; i <= end; i++) {
      const p = samples[i % count]
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
    }
    blocks.push({ start, end, minX, minZ, maxX, maxZ })
  }
  function boxDistance(x, z, box) {
    const dx = Math.max(0, box.minX - x, x - box.maxX)
    const dz = Math.max(0, box.minZ - z, z - box.maxZ)
    return dx * dx + dz * dz
  }
  let nearestSample = samples[0]
  return {
    sampledDistance(x, z) {
      let best = Infinity
      for (const block of blocks) {
        if (boxDistance(x, z, block) > best) continue
        for (let i = block.start; i < block.end; i += 3) {
          const p = samples[i]
          best = Math.min(best, (x - p.x) ** 2 + (z - p.z) ** 2)
        }
      }
      return Math.sqrt(best)
    },
    nearest(x, z, result) {
      // Adjacent terrain vertices and consecutive tyre queries are usually close.
      // A real track vertex supplies a valid upper bound even after a teleport.
      const limit = (x - nearestSample.x) ** 2 + (z - nearestSample.z) ** 2
      let best = Infinity
      for (const block of blocks) {
        if (boxDistance(x, z, block) > Math.min(limit, best)) continue
        for (let i = block.start; i < block.end; i++) {
          const a = samples[i], b = samples[(i + 1) % count]
          const dx = b.x - a.x, dz = b.z - a.z
          const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
          const rx = x - a.x - u * dx, rz = z - a.z - u * dz
          const square = rx * rx + rz * rz
          if (square < best) {
            best = square
            nearestSample = a
            if (result) {
              result.side = rx * dz - rz * dx < 0 ? -1 : 1
              result.progress = (i + u) / count
            }
          }
        }
      }
      return best
    },
  }
}
