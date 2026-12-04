import React, { useLayoutEffect, useRef } from 'react'
import { DoubleSide, FrontSide } from 'three'

export function VehicleOpacity({ percent, children }) {
  const root = useRef()
  useLayoutEffect(() => {
    if (percent === 100) return
    const scale = percent / 100
    const originals = new Map()
    const shadows = []
    root.current.traverse(mesh => {
      if (!mesh.isMesh) return
      if (mesh.castShadow) {
        shadows.push(mesh)
        mesh.castShadow = false
      }
      for (const material of [].concat(mesh.material)) {
        if (originals.has(material)) continue
        const { transparent, opacity, depthWrite, side, alphaTest } = material
        originals.set(material, { transparent, opacity, depthWrite, side, alphaTest })
        material.transparent = true
        material.opacity = opacity * scale
        material.depthWrite = false
        if (side === DoubleSide) material.side = FrontSide
        material.alphaTest = alphaTest * scale
        material.needsUpdate = true
      }
    })
    return () => {
      for (const [material, original] of originals) {
        Object.assign(material, original)
        material.needsUpdate = true
      }
      for (const mesh of shadows) mesh.castShadow = true
    }
  }, [percent])
  return <group ref={root} name="PlayerVehicleAppearance">{children}</group>
}
