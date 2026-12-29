import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Mesh } from "three";
import { NECK, PAINT, SHOULDER, arm, head, lying, standing } from "./bodies";
import { engineColor } from "./palette";
import type { PaneStatus } from "../lib/api";

// You should be able to read a pane's state from across the valley without
// reading any text: hoeing, looking around for help, or lying on the ground.

export function Villager({ status, engine, still }: { status: PaneStatus; engine: string | null; still: boolean }) {
  const body = useRef<Group>(null);
  const leftArm = useRef<Mesh>(null);
  const rightArm = useRef<Mesh>(null);
  const face = useRef<Mesh>(null);
  const phase = useRef(Math.random() * Math.PI * 2);
  const working = status === "working", awake = working || status === "blocked";
  const hat = engineColor(engine);

  // Only whoever is awake moves, and only when a picture is drawn anyway:
  // Village decides how often that is.
  useFrame(state => {
    if (!awake || !body.current) return;
    const t = still ? 0.5 : state.clock.elapsedTime + phase.current;
    if (working) {
      // Hoeing: the body dips into each swing, arms lead it, legs stay braced.
      const swing = Math.sin(t * 3.2);
      body.current.rotation.set(0.2 + swing * 0.13, 0, 0);
      rightArm.current?.rotation.set(-2.2 + swing * 1.2, 0, 0);
      leftArm.current?.rotation.set(-1.8 + swing * 1.0, 0, 0);
      face.current?.rotation.set(0.28, 0, 0);
    } else {
      // Stuck: upright, arms out, looking around for someone to help.
      const sway = Math.sin(t * 1.7);
      body.current.rotation.set(0, 0, sway * 0.07);
      rightArm.current?.rotation.set(-0.25, 0, 1.0 + sway * 0.18);
      leftArm.current?.rotation.set(-0.25, 0, -1.0 - sway * 0.18);
      face.current?.rotation.set(0, sway * 0.7, 0);
    }
  });

  if (!awake) {
    return <mesh castShadow geometry={lying(hat)} material={PAINT} position={[0.95, 0.13, 0.85]} rotation={[-Math.PI / 2.05, 0, 0]} scale={0.8} />;
  }
  return (
    <group ref={body} position={[0.95, 0, 0.85]} scale={0.8}>
      <mesh castShadow geometry={standing(working)} material={PAINT} />
      <mesh ref={leftArm} castShadow geometry={arm()} material={PAINT} position={SHOULDER.left} />
      <mesh ref={rightArm} castShadow geometry={arm()} material={PAINT} position={SHOULDER.right} />
      <mesh ref={face} castShadow geometry={head(hat)} material={PAINT} position={NECK} />
    </group>
  );
}
