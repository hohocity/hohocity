// Props that live in the village all the time: the bell (swings when presents are harvested) and the brass scale,
// whose beam tilts by the SACK pool's premium over the basket's value (an arbitrage elf levels it).
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { get } from "../data";
import { fx } from "./fx";
import { PROPS, type Layout } from "./Village";

export function StaticProps({ layout }: { layout: Layout }) {
  const bell = useMemo(() => PROPS.prop_bell?.clone() ?? new THREE.Object3D(), []);
  const beam = useMemo(() => PROPS.prop_beam?.clone() ?? new THREE.Object3D(), []);
  const panL = useMemo(() => PROPS.prop_pan_l?.clone() ?? new THREE.Object3D(), []);
  const panR = useMemo(() => PROPS.prop_pan_r?.clone() ?? new THREE.Object3D(), []);
  const b = layout.anchors.bell, s = layout.anchors.scale_pivot;
  useFrame((st, dt) => {
    // bell: damped swing after a harvest
    fx.bellSwing *= Math.pow(0.35, dt);
    bell.rotation.x = Math.sin(st.clock.elapsedTime * 5) * 0.5 * fx.bellSwing;
    // scale: pool price vs value (premium in bps -> tilt, ±1000 bps = ±0.3 rad); no pool yet = level
    const prem = get().state?.sack?.pool?.premiumBps ?? 0;
    const want = Math.max(-0.3, Math.min(0.3, prem / 1000 * 0.3));
    fx.scaleTilt += (want - fx.scaleTilt) * Math.min(1, dt * 0.5);
    beam.rotation.z = fx.scaleTilt;
    const off = 2.6;
    panL.position.set(-Math.cos(fx.scaleTilt) * off, -Math.sin(fx.scaleTilt) * off, 0);
    panR.position.set(Math.cos(fx.scaleTilt) * off, Math.sin(fx.scaleTilt) * off, 0);
  });
  return (
    <>
      {b && <group position={b.p} rotation={[0, b.yaw ?? 0, 0]}><primitive object={bell} /></group>}
      {s && (
        <group position={s.p} rotation={[0, s.yaw ?? 0, 0]}>
          <primitive object={beam} />
          <primitive object={panL} />
          <primitive object={panR} />
        </group>
      )}
    </>
  );
}
