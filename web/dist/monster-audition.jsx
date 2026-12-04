import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { ContactShadows, Environment, Grid, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'

const candidates = [
  {
    id: 1,
    name: '猎人蛛实录模型',
    file: new URL('./assets/models/monster-audition/01-huntsman-spider.glb', import.meta.url).href,
    repo: 'https://github.com/code4fukui/vr-spiders',
    license: 'CC0',
    tag: '真实感最强',
    detail: '真实猎人蛛扫描体，身体低、腿长、贴地轮廓强。没有现成跑步动作，选中后需要为腿部重新绑定并制作高速异形步态。',
    fit: '外形 9/10 · 动作底子 4/10',
  },
  {
    id: 2,
    name: '带骨骼长腿蜘蛛',
    file: new URL('./assets/models/monster-audition/02-rigged-orb-weaver.glb', import.meta.url).href,
    repo: 'https://github.com/blechdom/morphazoid',
    license: 'CC0 衍生',
    tag: '最适合做爬行',
    detail: '带蒙皮和 38 个关节控制，最适合重新编出四肢交错、紧贴地面的高速追逐动作。外形更像蜘蛛，可在适配时隐藏多余腿并拉长四肢。',
    fit: '外形 8/10 · 动作底子 9/10',
  },
  {
    id: 3,
    name: '完整四足奔跑骨架',
    file: new URL('./assets/models/monster-audition/03-animated-fox-rig.glb', import.meta.url).href,
    repo: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox',
    license: 'CC BY 4.0',
    tag: '跑姿最自然',
    detail: '自带完整四足奔跑动画，脚掌落地和身体起伏最可靠。它不是最终怪物外形，而是最稳的运动骨架；选中后会做黑色无毛怪物材质与长肢体变形。',
    fit: '外形 3/10 · 动作底子 10/10',
  },
  {
    id: 4,
    name: 'Quaternius 怪物',
    file: new URL('./assets/models/monster-audition/04-quaternius-monster.glb', import.meta.url).href,
    repo: 'https://github.com/yerdaulet-damir/liminal',
    license: 'CC0',
    tag: '怪物轮廓',
    detail: '现成怪物外形，辨识度明确。原始姿势偏直立，选中后必须重新压低躯干、延长四肢并补做四脚爬行动画。',
    fit: '外形 7/10 · 动作底子 5/10',
  },
  {
    id: 5,
    name: 'Quaternius 恶魔',
    file: new URL('./assets/models/monster-audition/05-quaternius-demon.glb', import.meta.url).href,
    repo: 'https://github.com/ilrein/warptracker',
    license: 'CC0',
    tag: '惊吓辨识度',
    detail: '恶魔型身体适合突脸镜头，体积较轻。要实现地面追逐，需要重做四足姿态和落脚节奏，并压掉卡通感。',
    fit: '外形 6/10 · 动作底子 5/10',
  },
]

function Loading() {
  return <div className="loading"><span />载入 3D 模型…</div>
}

function AuditionModel({ candidate, onClip }) {
  const gltf = useLoader(GLTFLoader, candidate.file, loader => {
    loader.setMeshoptDecoder(MeshoptDecoder)
  })
  const scene = useMemo(() => cloneSkeleton(gltf.scene), [gltf.scene])
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene])
  const transform = useMemo(() => {
    scene.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(scene)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const scale = 3.25 / Math.max(size.x, size.y, size.z, 0.001)
    return {
      scale,
      position: [-center.x * scale, -bounds.min.y * scale, -center.z * scale],
    }
  }, [scene])

  useEffect(() => {
    scene.traverse(node => {
      if (!node.isMesh) return
      node.castShadow = true
      node.receiveShadow = true
      if (Array.isArray(node.material)) node.material = node.material.map(material => material.clone())
      else if (node.material) node.material = node.material.clone()
    })

    const rank = clip => {
      const name = clip.name.toLowerCase()
      if (/run|gallop|sprint/.test(name)) return 0
      if (/walk|crawl|move/.test(name)) return 1
      if (/attack/.test(name)) return 2
      if (/idle/.test(name)) return 3
      return 4
    }
    const clip = [...gltf.animations].sort((a, b) => rank(a) - rank(b))[0]
    if (clip) {
      const action = mixer.clipAction(clip)
      action.reset().fadeIn(0.18).play()
      onClip(clip.name || '未命名动作')
      return () => {
        action.fadeOut(0.12)
        mixer.stopAllAction()
      }
    }
    onClip('无原生动作（审核静态外形）')
    return () => mixer.stopAllAction()
  }, [candidate.id, gltf.animations, mixer, onClip, scene])

  useFrame((_, delta) => mixer.update(Math.min(delta, 0.05)))
  return <group scale={transform.scale} position={transform.position}><primitive object={scene} /></group>
}

function Viewer({ candidate, onClip }) {
  return (
    <Canvas shadows dpr={[1, 1.6]} camera={{ position: [4.2, 2.5, 5.4], fov: 42 }}>
      <color attach="background" args={['#07090a']} />
      <fog attach="fog" args={['#07090a', 8, 18]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[4, 7, 3]} intensity={3.2} color="#f2f4e8" castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-4, 2, -3]} intensity={1.8} color="#9ec7d1" />
      <Suspense fallback={null}>
        <AuditionModel key={candidate.id} candidate={candidate} onClip={onClip} />
        <Environment preset="warehouse" environmentIntensity={0.35} />
      </Suspense>
      <ContactShadows position={[0, -0.02, 0]} opacity={0.65} scale={12} blur={2.4} far={5} />
      <Grid position={[0, -0.03, 0]} args={[20, 20]} cellSize={0.5} cellThickness={0.6} cellColor="#354046" sectionSize={2} sectionThickness={1} sectionColor="#5f6f75" fadeDistance={12} fadeStrength={1.4} />
      <OrbitControls makeDefault target={[0, 1.2, 0]} autoRotate autoRotateSpeed={0.75} enablePan={false} minDistance={3.5} maxDistance={12} />
    </Canvas>
  )
}

function App() {
  const [selected, setSelected] = useState(1)
  const [clip, setClip] = useState('读取中…')
  const candidate = candidates[selected - 1]
  const updateClip = React.useCallback(value => setClip(value), [])

  useEffect(() => setClip('读取中…'), [selected])

  return (
    <main>
      <header>
        <div className="eyebrow">GITHUB MODEL REVIEW · 01—05</div>
        <h1>追逐怪物 · 五个原模型审核</h1>
        <p>全部来自 GitHub，并保留来源与授权。拖动旋转、滚轮缩放；选定后才会做真正的四脚着地跑动适配。</p>
      </header>

      <section className="stage">
        <div className="viewer">
          <Suspense fallback={<Loading />}>
            <Viewer candidate={candidate} onClip={updateClip} />
          </Suspense>
          <div className="viewer-badge">原模型审核 · 尚未实装</div>
          <div className="clip">当前动作：{clip}</div>
        </div>
        <aside>
          <div className="number">0{candidate.id}</div>
          <span className="tag">{candidate.tag}</span>
          <h2>{candidate.name}</h2>
          <p>{candidate.detail}</p>
          <strong>{candidate.fit}</strong>
          <dl>
            <div><dt>授权</dt><dd>{candidate.license}</dd></div>
            <div><dt>来源</dt><dd><a href={candidate.repo} target="_blank" rel="noreferrer">打开 GitHub 仓库 ↗</a></dd></div>
          </dl>
        </aside>
      </section>

      <nav aria-label="怪物候选">
        {candidates.map(item => (
          <button key={item.id} className={item.id === selected ? 'active' : ''} onClick={() => setSelected(item.id)}>
            <b>0{item.id}</b><span>{item.name}</span><small>{item.tag}</small>
          </button>
        ))}
      </nav>
      <footer>请直接回复编号 1—5。确定后我会在正式游戏里重做比例、材质、骨骼与贴地跑动，不会原样硬塞。</footer>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<App />)
