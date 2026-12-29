import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { MapControls, Sky } from "@react-three/drei";
import { PAINT, soil } from "./bodies";
import { Camera, fit, type Area } from "./camera";
import { Layout, Names, type Tags } from "./Names";
import { GRASS_DARK, SKIES } from "./palette";
import { Part } from "./Part";
import { spot } from "./places";
import { Plot } from "./Plot";
import type { Agent } from "../lib/api";

const SPACING = 4.2;
/** Pictures a second while somebody hoes. People made of boxes need no more. */
const PACE = 8;

/** Somebody with a place in the field. */
export interface Folk {
  agent: Agent;
  /** what it does or asks, in one line */
  line: string;
  /** and for how long, in words */
  time: string;
  /** how long it has been at work */
  minutes: number;
  /** who gets room for a name first: 1 waits, 2 works, 3 has just finished, 4 the rest */
  rank: number;
  x: number;
  z: number;
}
export type Somebody = Omit<Folk, "x" | "z">;

export const Village = memo(function Village({ people, seats, found, visit, open, night, still, asleep, onOpen }: {
  people: Somebody[];
  seats: Map<string, number>;
  /** who was searched for: the camera flies there and the others turn pale */
  found: string[] | null;
  /** somebody to fly to without a search */
  visit: string | null;
  open: string | null;
  night: boolean;
  /** the person wants no motion */
  still: boolean;
  /** no word from the server: nobody moves, because nobody knows */
  asleep: boolean;
  onOpen: (target: string) => void;
}) {
  const folk = useMemo(() => people.map(one => {
    const [column, row] = spot(seats.get(one.agent.target) ?? 0);
    return { ...one, x: column * SPACING, z: row * SPACING };
  }).sort((a, b) => a.z - b.z || a.x - b.x), [people, seats]);

  const tags = useRef<Tags>(new Map());
  const [near, setNear] = useState<string | null>(null);
  const [tabbed, setTabbed] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [back, setBack] = useState(0);
  const onNear = useCallback((target: string | null, byKey = false) => { setNear(target); setTabbed(byKey ? target : null); }, []);

  const spots = folk.map(({ x, z }) => `${x} ${z}`).join();
  const places = useMemo(() => folk.map(({ x, z }): [number, number] => [x, z]), [spots]);
  const ground = useMemo(() => soil(places), [places]);
  useEffect(() => () => ground?.dispose(), [ground]);
  const reach = Math.max(SPACING, ...places.flat().map(Math.abs)) + SPACING / 2;
  const lamp = Math.max(1, reach / 14);

  const sky = SKIES[night ? "night" : "day"];
  const moves = !still && !asleep && folk.some(({ agent }) => agent.status === "working" || agent.status === "blocked");

  /** whoever stands where the ground was pressed */
  const at = (event: ThreeEvent<PointerEvent | MouseEvent>) => folk.find(({ x, z }) =>
    Math.abs(event.point.x - x) <= SPACING / 2 && Math.abs(event.point.z - z) <= SPACING / 2)?.agent.target ?? null;

  return (
    <>
      <Canvas
        className={near ? "field here" : "field"}
        frameloop="demand"
        shadows="percentage"
        camera={{ position: [0, 30, 28], fov: 45, near: 0.5, far: 4000 }}
        dpr={[1, 1.75]}
        onPointerLeave={() => setNear(null)}
      >
        <color attach="background" args={[sky.fog]} />
        {!night && <Part><Sky sunPosition={[12, 18, 8]} turbidity={2.4} rayleigh={0.6} /></Part>}
        <fog attach="fog" args={[sky.fog, 60, 180]} />

        <ambientLight intensity={sky.aroundPower} color={sky.around} />
        <directionalLight
          key={`${lamp}`}
          position={[12 * lamp, 20 * lamp, 8 * lamp]}
          intensity={sky.sunPower}
          color={sky.sun}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-reach * 1.4}
          shadow-camera-right={reach * 1.4}
          shadow-camera-top={reach * 1.4}
          shadow-camera-bottom={-reach * 1.4}
          shadow-camera-far={100 * lamp}
        />

        {/* The valley floor, which is also what one presses: the whole plot, not only the crop */}
        <mesh
          receiveShadow
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={event => { const target = event.delta < 8 ? at(event) : null; if (target) onOpen(target); }}
          onPointerMove={event => { if (event.pointerType === "mouse") setNear(at(event)); }}
        >
          <planeGeometry args={[3000, 3000]} />
          <meshStandardMaterial color={sky.grass} />
        </mesh>
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <planeGeometry args={[reach * 2 + 1, reach * 2 + 1]} />
          <meshStandardMaterial color={GRASS_DARK} />
        </mesh>
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, reach + 2.4]}>
          <planeGeometry args={[3000, 2.2]} />
          <meshStandardMaterial color={sky.path} />
        </mesh>
        {ground && <mesh receiveShadow geometry={ground} material={PAINT} />}

        {folk.map(({ agent, minutes, x, z }) => (
          <Part key={agent.target}>
            <Plot
              x={x}
              z={z}
              status={agent.status}
              engine={agent.agent}
              minutes={minutes}
              night={night}
              still={still || asleep}
              mark={open === agent.target ? "open" : near === agent.target ? "near" : null}
            />
          </Part>
        ))}

        {/* Pan and zoom, but never tumble: a village has an up. */}
        <MapControls makeDefault enableRotate minPolarAngle={0.35} maxPolarAngle={Math.PI / 2.6} minDistance={6} />
        <Eye places={folk} found={found} visit={visit ?? tabbed} still={still} back={back} open={open !== null} onOwn={setOwn} />
        <Layout folk={folk} tags={tags} near={near ?? open} spacing={SPACING} />
        <Ticker on={moves} />
      </Canvas>
      <Names folk={folk} tags={tags} open={open} found={found} onOpen={onOpen} onNear={onNear} />
      {own && <button type="button" className="whole" onClick={() => setBack(n => n + 1)}>Whole valley</button>}
    </>
  );
});

/** Asks for a few pictures a second while there is something to see, and for none at all otherwise. */
function Ticker({ on }: { on: boolean }) {
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => { if (!document.hidden) invalidate(); }, 1000 / PACE);
    return () => clearInterval(id);
  }, [on, invalidate]);
  return null;
}

/** What the camera should show, for a window of this shape with a header and maybe a panel on it. */
function Eye({ places, found, visit, open, ...rest }: {
  places: Folk[];
  found: string[] | null;
  visit: string | null;
  open: boolean;
  still: boolean;
  back: number;
  onOwn: (own: boolean) => void;
}) {
  const size = useThree(state => state.size);
  const around = (list: { x: number; z: number }[], margin: number): Area => ({
    left: Math.min(...list.map(one => one.x)) - margin, right: Math.max(...list.map(one => one.x)) + margin,
    top: Math.min(...list.map(one => one.z)) - margin, bottom: Math.max(...list.map(one => one.z)) + margin,
  });
  const free = (panel: boolean): Area => {
    const height = (selector: string) => document.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0;
    const covered = panel && size.width > 900 ? document.querySelector<HTMLElement>(".panel")?.offsetWidth ?? 0 : 0;
    return { left: 8, right: size.width - covered - 8, top: height(".hud") + 8, bottom: size.height - height(".legend") - 36 };
  };
  const all = JSON.stringify(around(places, SPACING / 2));
  const home = useMemo(() => fit(JSON.parse(all) as Area, free(false), size.width, size.height), [all, size.width, size.height]);

  const wanted = found?.length ? found : visit ? [visit] : [];
  const some = places.filter(one => wanted.includes(one.agent.target));
  const goal = some.length ? JSON.stringify(around(some, SPACING * 1.3)) : null;
  const visited = useMemo(() => goal ? fit(JSON.parse(goal) as Area, free(open), size.width, size.height) : null, [goal, open, size.width, size.height]);

  return <Camera home={home} visit={visited} {...rest} />;
}
