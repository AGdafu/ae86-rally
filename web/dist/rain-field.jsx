import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import fragmentShader from './driving-rain.frag.glsl?raw'

const amounts = {light: 0, medium: .5, heavy: 1}

export function createDrivingRainPass() {
  const uniforms = {
    sceneColor: {value: null}, bufferSize: {value: new THREE.Vector2()},
    time: {value: 0}, amount: {value: 0}, rainLight: {value: 1},
  }
  const material = new THREE.ShaderMaterial({
    name: 'Driving lens droplets',
    uniforms, fragmentShader,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    depthTest: false, depthWrite: false, toneMapped: false,
  })
  const quad = new FullScreenQuad(material)
  return {
    draw(renderer, elapsed, mode, night) {
      const size = renderer.getDrawingBufferSize(uniforms.bufferSize.value)
      let capture = uniforms.sceneColor.value
      if (!capture || capture.image.width !== size.x || capture.image.height !== size.y) {
        capture?.dispose()
        capture = new THREE.FramebufferTexture(size.x, size.y)
        capture.minFilter = capture.magFilter = THREE.LinearFilter
        uniforms.sceneColor.value = capture
      }
      uniforms.time.value = elapsed
      uniforms.amount.value = amounts[mode]
      uniforms.rainLight.value = night ? .74 : 1
      renderer.copyFramebufferToTexture(capture)
      quad.render(renderer)
    },
    dispose() {
      uniforms.sceneColor.value?.dispose()
      material.dispose()
      quad.dispose()
    },
  }
}

