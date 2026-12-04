import {DataTexture, LinearFilter} from 'three'

// Alpha masks shared by every wheel. The track masks are constant along the
// direction of travel, so adjoining segments meet without a repeated stamp.
export function makeSnowWheelMaps() {
  const texture = (width, height, alpha) => {
    const bytes = new Uint8Array(width * height * 4).fill(255)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const value = alpha((x + .5) / width * 2 - 1, (y + .5) / height * 2 - 1)
      bytes[(y * width + x) * 4 + 3] = 255 * Math.min(1, Math.max(0, value))
    }
    const map = new DataTexture(bytes, width, height)
    map.magFilter = map.minFilter = LinearFilter
    map.needsUpdate = true
    return map
  }
  return {
    powder: texture(32, 32, (x, y) => {
      const edge = Math.max(0, 1 - x*x - y*y)
      return edge*edge*(.7 + .17*Math.sin(13*x+6*y)*Math.cos(9*y-3*x) + .12*Math.cos(19*y+4*x))
    }),
    rut: texture(32, 1, x => Math.min(1, (1 - Math.abs(x))*4) * (.65 + .32*Math.abs(x))),
    scratch: texture(32, 1, x => Math.max(0, 1 - Math.abs(x+.42)*4.5, .72 - Math.abs(x-.30)*3.5)),
  }
}
