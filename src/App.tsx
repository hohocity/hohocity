import { OrbitControls, Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OC } from "three-stdlib";
import { useStore } from "./data";
import { Bursts, Sky, Smoke, Snow } from "./scene/Atmosphere";
import { Director } from "./scene/Director";
import { fx } from "./scene/fx";
import { StaticProps } from "./scene/Props";
import { quality, reducedMotion } from "./scene/quality";
import { Hill, Tree } from "./scene/Tree";
import { Village, type Layout } from "./scene/Village";
import { Hud } from "./ui/Hud";

function Rig() {
  const ctl = useRef<OC>(null);
  const { camera } = useThree();
  const follow = useStore((s) => s.follow);
  const touched = useRef(0);
  const home = useRef({ t: new THREE.Vector3(0, 3, 0) });
  useEffect(() => {
    const c = ctl.current; if (!c) return;
    const f = () => { touched.current = performance.now(); };
    c.addEventListener("start", f);
    return () => c.removeEventListener("start", f);
  }, []);
  useFrame((_, dt) => {
    const c = ctl.current; if (!c) return;
    const now = performance.now();
    const userRecently = now - touched.current < 12000;
    const f = fx.focus && fx.focus.until > now ? fx.focus : null;
    c.autoRotate = !reducedMotion && !f && !userRecently;
    if (follow && f && !userRecently) {
      const k = Math.min(1, dt * 1.2);
      const tgt = new THREE.Vector3(...f.p);
      c.target.lerp(tgt, k);
      // swing round to a spot between the village centre's view and the action, at the scene's distance and height
      const dir = camera.position.clone().sub(c.target).setY(0).normalize();
      const want = tgt.clone().add(dir.multiplyScalar(f.dist)).setY(tgt.y + f.height);
      camera.position.lerp(want, k * 0.8);
    } else if (!userRecently) {
      c.target.lerp(home.current.t, Math.min(1, dt * 0.6));
      const d = camera.position.distanceTo(c.target);
      if (d < 38) camera.position.add(camera.position.clone().sub(c.target).normalize().multiplyScalar((38 - d) * dt * 0.5));
    }
    c.update();
  });
  return (
    <OrbitControls ref={ctl as never} makeDefault enableDamping dampingFactor={0.08} autoRotateSpeed={0.35}
      minDistance={6} maxDistance={70} maxPolarAngle={Math.PI * 0.47} minPolarAngle={0.15} target={[0, 3, 0]} />
  );
}

function Scene({ layout, scales }: { layout: Layout; scales: Record<string, number> }) {
  const [ready, setReady] = useState(false);
  const low = useStore((s) => s.lowGfx);
  return (
    <>
      <Sky />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={1.2} color="#ffb877" position={[0, 2, 8]} scale={[12, 3, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#7fb6ff" position={[0, 12, -12]} scale={[20, 6, 1]} />
        <Lightformer form="ring" intensity={0.6} color="#5ff08a" position={[-10, 8, -8]} scale={6} />
      </Environment>
      <hemisphereLight args={[0x2a3a5c, 0x0a0806, 0.0]} />
      <Village scales={scales} onReady={() => setReady(true)} />
      {ready && (
        <>
          <Tree />
          <Hill layout={layout} />
          <StaticProps layout={layout} />
          <Director layout={layout} />
        </>
      )}
      <Snow />
      <Smoke layout={layout} />
      <Bursts />
      <Rig />
      {!low && (
        <EffectComposer multisampling={4}>
          <Bloom intensity={0.75} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
          <Vignette eskil={false} offset={0.25} darkness={0.55} />
        </EffectComposer>
      )}
    </>
  );
}

export default function App() {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [scales, setScales] = useState<Record<string, number>>({});
  const low = useStore((s) => s.lowGfx);
  useEffect(() => {
    Promise.all([fetch("/np/layout.json").then((r) => r.json()), fetch("/np/lightmaps.json").then((r) => r.json())]).then(([l, s]) => { setLayout(l); setScales(s); });
  }, []);
  return (
    <>
      <div className="stage" aria-hidden="true">
        {layout && (
          <Canvas dpr={low ? [1, 1] : quality.dpr} gl={{ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false }}
            camera={{ position: [10, 22, 44], fov: 38, near: 0.3, far: 900 }} onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; }}>
            <Suspense fallback={null}>
              <Scene layout={layout} scales={scales} />
            </Suspense>
          </Canvas>
        )}
      </div>
      <Hud />
    </>
  );
}
