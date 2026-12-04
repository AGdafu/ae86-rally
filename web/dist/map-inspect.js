import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
renderer.setSize(innerWidth, innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color('#7897a0')
scene.add(new THREE.HemisphereLight('#ffffff', '#4f5d42', 3))
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .01, 100000)
const controls = new OrbitControls(camera, renderer.domElement)

new GLTFLoader().load('./assets/maps/monza_stylized/ryze3d_race_track.glb', (gltf) => {
  const model = gltf.scene
  scene.add(model)
  model.updateMatrixWorld(true)
  const worldBox = new THREE.Box3().setFromObject(model)
  const center = worldBox.getCenter(new THREE.Vector3())
  const size = worldBox.getSize(new THREE.Vector3())
  const road = model.getObjectByName('Road_Asfalto_0')
  const roadBox = road ? new THREE.Box3().setFromObject(road) : null
  const roadCenter = roadBox?.getCenter(new THREE.Vector3())
  const roadSize = roadBox?.getSize(new THREE.Vector3())
  let meshes = 0
  let triangles = 0
  const matching = []
  model.traverse((object) => {
    if (!object.isMesh) return
    meshes += 1
    const count = object.geometry.index?.count ?? object.geometry.attributes.position?.count ?? 0
    triangles += object.geometry.index ? count / 3 : count / 3
    if (/road|asfalt|linee|cordoli|cemento|material\.05/i.test(object.name)) matching.push(object.name)
  })
  const largest = Math.max(size.x, size.z)
  camera.position.set(center.x, center.y + largest * 1.15, center.z + largest * .03)
  camera.up.set(0, 0, -1)
  camera.lookAt(center)
  camera.near = Math.max(.01, largest / 10000)
  camera.far = largest * 5
  camera.updateProjectionMatrix()
  controls.target.copy(center)
  controls.update()
  const data = {
    world: { min: worldBox.min.toArray(), max: worldBox.max.toArray(), center: center.toArray(), size: size.toArray() },
    road: roadBox ? { min: roadBox.min.toArray(), max: roadBox.max.toArray(), center: roadCenter.toArray(), size: roadSize.toArray() } : null,
    meshes, triangles, matching,
  }
  window.__MAP_INSPECTION__ = data
  document.querySelector('#report').textContent = JSON.stringify(data, null, 2)
}, undefined, (error) => { document.querySelector('#report').textContent = String(error?.stack || error) })

renderer.setAnimationLoop(() => renderer.render(scene, camera))
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight) })
