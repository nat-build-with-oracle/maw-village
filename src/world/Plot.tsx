import { memo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, type Mesh } from "three";
import { CONE, glow } from "./bodies";
import { CROP, CROP_HEIGHT } from "./palette";
import { Villager } from "./Villager";
import type { PaneStatus } from "../lib/api";

/**
 * One agent, as a plot of land with a villager tending it.
 *
 * The crop is the status: a working pane grows green for as long as it is at
 * it, a blocked one wilts red and short, a finished one turns gold. That
 * mapping is the whole interface — you read the field, not a legend.
 */
export const Plot = memo(function Plot({ x, z, status, engine, minutes, night, still, mark }: {
  x: number;
  z: number;
  status: PaneStatus;
  engine: string | null;
  /** how long it has been at work */
  minutes: number;
  night: boolean;
  still: boolean;
  /** open: its terminal is being read; near: a mouse or the keyboard is on it */
  mark: "open" | "near" | null;
}) {
  const crop = useRef<Mesh>(null);
  const phase = useRef(Math.random() * Math.PI * 2);
  const working = status === "working", blocked = status === "blocked";
  // a sprout at first, full height after an hour
  const height = CROP_HEIGHT[status] + (working ? 1.05 * Math.min(1, minutes / 60) : 0);

  useFrame(state => {
    if (crop.current) crop.current.rotation.z = working && !still ? Math.sin(state.clock.elapsedTime * 1.1 + phase.current) * 0.07 : 0;
  });

  return (
    <group position={[x, 0, z]}>
      <mesh ref={crop} castShadow geometry={CONE} position={[0, 0.05, 0]} scale={[1, height, 1]}>
        <meshStandardMaterial color={CROP[status]} flatShading />
      </mesh>

      <Villager status={status} engine={engine} still={still} />

      {/* At night a light burns only where somebody works, and a red one where somebody waits. */}
      {night && (working || blocked) && (
        <group position={[0.5, 0, 0.75]}>
          <mesh position={[0, 0.36, 0]}>
            <boxGeometry args={[0.15, 0.2, 0.15]} />
            <meshBasicMaterial color={working ? "#ffe09a" : "#ff7a58"} />
          </mesh>
          <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[2.1, 40]} />
            <meshBasicMaterial map={glow()} color={working ? "#ffb84d" : "#ff4a2a"} transparent opacity={0.75} blending={AdditiveBlending} depthWrite={false} />
          </mesh>
        </group>
      )}

      {mark && (
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.5, 1.7, 24]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={mark === "open" ? 0.85 : 0.35} />
        </mesh>
      )}
    </group>
  );
});
