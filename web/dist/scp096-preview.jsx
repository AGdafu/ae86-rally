import React, { Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import MinecraftScp096 from './minecraft-scp096.jsx'

function App() {
  return <main className="page">
    <header className="header">
      <div><div className="eyebrow">MINECRAFT BEDROCK MOD · SCP: DYSTOPIA</div><h1>SCP-096 实装预览</h1></div>
      <p>直接读取模组原版 128×128 贴图、方块骨架与 angry_run 追逐动画。拖动旋转，滚轮缩放；这一版不再使用自动生成的圆团模型。</p>
    </header>
    <section className="stage">
      <div className="tag"><strong>游戏内状态：</strong>已替换正式追逐怪物；玩家完成当前圈并越过起终点线后，怪物立即销毁。</div>
      <Canvas shadows camera={{ position: [5.5, 3.5, 7], fov: 40 }}>
        <color attach="background" args={['#060909']} />
        <fog attach="fog" args={['#060909', 10, 22]} />
        <ambientLight intensity={1.25} />
        <directionalLight position={[5, 9, 5]} intensity={3.5} color="#dcebe8" castShadow />
        <directionalLight position={[-5, 3, -4]} intensity={1.8} color="#7b2525" />
        <Suspense fallback={null}><MinecraftScp096 scale={1.35} /></Suspense>
        <ContactShadows position={[0, .01, 0]} scale={12} opacity={.65} blur={2.2} far={8} />
        <Grid args={[24, 24]} cellSize={.5} cellColor="#26302e" sectionSize={2} sectionColor="#59615c" fadeDistance={16} />
        <OrbitControls target={[0, 1.5, 0]} minDistance={3.5} maxDistance={12} enablePan={false} />
      </Canvas>
    </section>
  </main>
}

createRoot(document.getElementById('root')).render(<App />)
