import React, { Suspense, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { ContactShadows, Environment, Grid, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'

const MODELS = {
  dark: new URL('./assets/models/monster-finalists/03-black-spine-stalker.glb', import.meta.url).href,
  sinew: new URL('./assets/models/monster-finalists/04-longarm-mutant.glb', import.meta.url).href,
}

function AnimatedCreature({ variant }) {
  const gltf = useLoader(GLTFLoader, MODELS[variant])
  const scene = useMemo(() => cloneSkeleton(gltf.scene), [gltf.scene])
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene])
  const transform = useMemo(() => {
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const scale = 3.65 / Math.max(size.x, size.y, size.z)
    return { scale, position: [-center.x * scale, -box.min.y * scale, -center.z * scale] }
  }, [scene])

  useEffect(() => {
    scene.traverse(node => {
      if (!node.isMesh) return
      node.castShadow = true
      node.receiveShadow = true
    })
    const clip = gltf.animations.find(item => item.name.toLowerCase() === 'move') || gltf.animations[0]
    const action = mixer.clipAction(clip)
    action.reset().setEffectiveTimeScale(variant === 'dark' ? 1.18 : 1.02).fadeIn(0.18).play()
    return () => mixer.stopAllAction()
  }, [gltf.animations, mixer, scene, variant])

  useFrame((_, delta) => mixer.update(Math.min(delta, 0.05)))
  return <group scale={transform.scale} position={transform.position} rotation={[0, Math.PI, 0]}><primitive object={scene} /></group>
}

function Loading() {
  return <mesh position={[0,1,0]}><octahedronGeometry args={[0.22]} /><meshStandardMaterial color="#dfee39" wireframe /></mesh>
}

function Viewer({ variant }) {
  const dark = variant === 'dark'
  return <Canvas shadows dpr={[1,1.6]} camera={{position:[5.8,3.1,6.8],fov:39}}>
    <color attach="background" args={[dark?'#050708':'#090706']} />
    <fog attach="fog" args={[dark?'#050708':'#090706',9,18]} />
    <ambientLight intensity={dark?0.78:0.6} />
    <directionalLight position={[5,8,4]} intensity={dark?4.4:3.8} color={dark?'#c5dfeb':'#f2ddd0'} castShadow shadow-mapSize={[1024,1024]} />
    <directionalLight position={[-4,2,-3]} intensity={dark?2.8:3.1} color={dark?'#788999':'#b52f25'} />
    <Suspense fallback={<Loading />}><AnimatedCreature variant={variant} /><Environment preset="warehouse" environmentIntensity={dark?0.42:0.34} /></Suspense>
    <ContactShadows position={[0,0.02,0]} opacity={0.72} scale={12} blur={2.2} far={5} />
    <Grid position={[0,0,0]} args={[20,20]} cellSize={0.5} cellThickness={0.55} cellColor="#394145" sectionSize={2} sectionThickness={1} sectionColor="#657075" fadeDistance={12} fadeStrength={1.3} />
    <OrbitControls makeDefault target={[0,1.1,0]} enablePan={false} minDistance={4} maxDistance={11} />
  </Canvas>
}

function App(){return <main><header><div className="eyebrow">ANIMATED GLB REVIEW · RIGGED + AO BAKED</div><h1>追逐怪物 · 两版3D成品</h1><p>拖动旋转、滚轮缩放。两版均为连续表面的正式 GLB，具有骨骼、AO 阴影和 idle / move / attack 三套动作；当前自动播放四足奔跑。</p></header><section className="models"><article className="model"><div className="viewport"><div className="badge">03 · 黑脊夜行者</div><div className="motion">MOVE · 高速四足</div><Viewer variant="dark" /></div><div className="info"><div className="num">03</div><h2>黑脊夜行者</h2><p>体宽收窄、四肢减重、频率更高，黑灰肌理依靠背脊与长爪形成夜间剪影。</p><strong>高速型 · 低可见度 · 长步幅</strong></div></article><article className="model"><div className="viewport"><div className="badge">04 · 长臂畸变体</div><div className="motion">MOVE · 重型四足</div><Viewer variant="sinew" /></div><div className="info"><div className="num">04</div><h2>长臂畸变体</h2><p>胸腔、肩部与前臂更厚，保留扭曲人形结构；追上玩家和突脸时具有更强辨识度。</p><strong>压迫型 · 人形畸变 · 突脸更强</strong></div></article></section><div className="note"><strong>审核重点：</strong>先看身体比例、跑动节奏和夜间可读性。两份 GLB 已通过骨骼、动画、地面穿透和自相交检查，但尚未替换正式追逐怪物。</div></main>}

createRoot(document.getElementById('root')).render(<App />)
