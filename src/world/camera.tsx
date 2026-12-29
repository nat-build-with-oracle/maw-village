import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Fog, PerspectiveCamera, Vector3 } from "three";

/** Where the camera looks from, seen from what it looks at: 0 is straight from above. */
const from = (tilt: number) => new Vector3(0, Math.cos(tilt), Math.sin(tilt));
const FOV = 45;

export interface View { x: number; z: number; far: number; tilt: number }
export interface Area { left: number; right: number; top: number; bottom: number }
interface Orbit {
  target: Vector3; maxDistance: number; update(): void;
  addEventListener(type: "start", listener: () => void): void;
  removeEventListener(type: "start", listener: () => void): void;
}

const scratch = new PerspectiveCamera(FOV);
const point = new Vector3();

/** From where a piece of ground just fills the free part of the window, whatever shape the window has. */
export function fit(ground: Area, free: Area, width: number, height: number): View {
  // an upright window has height to spare: from higher up the rows stand further apart
  const tilt = width / height < 0.95 ? 0.52 : 0.74, side = from(tilt);
  const view = { x: (ground.left + ground.right) / 2, z: (ground.top + ground.bottom) / 2, far: 10, tilt };
  const corners = [[ground.left, ground.top], [ground.right, ground.top], [ground.left, ground.bottom], [ground.right, ground.bottom]];
  scratch.aspect = width / height;
  scratch.updateProjectionMatrix();
  const look = (far: number) => {
    scratch.position.set(view.x, 0, view.z).addScaledVector(side, far);
    scratch.lookAt(view.x, 0, view.z);
    scratch.updateMatrixWorld();
  };
  const seen = () => {
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (const [x, z] of corners) {
      point.set(x, 0, z).project(scratch);
      if (point.z > 1) return null; // behind the camera
      const px = (point.x + 1) / 2 * width, py = (1 - point.y) / 2 * height;
      box.left = Math.min(box.left, px); box.right = Math.max(box.right, px);
      box.top = Math.min(box.top, py); box.bottom = Math.max(box.bottom, py);
    }
    return box;
  };
  /** the point of the ground under a pixel */
  const under = (px: number, py: number) => {
    const ray = new Vector3(px / width * 2 - 1, 1 - py / height * 2, 0.5).unproject(scratch).sub(scratch.position);
    return scratch.position.clone().addScaledVector(ray, -scratch.position.y / ray.y);
  };
  const roomX = Math.max(80, free.right - free.left), roomY = Math.max(80, free.bottom - free.top);
  for (let round = 0; round < 5; round++) {
    let near = 4, far = 1500;
    for (let i = 0; i < 26; i++) {
      const middle = (near + far) / 2;
      look(middle);
      const box = seen();
      if (box && box.right - box.left <= roomX && box.bottom - box.top <= roomY) far = middle; else near = middle;
    }
    look(view.far = far);
    const box = seen();
    if (!box) break;
    const is = under((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    const should = under((free.left + free.right) / 2, (free.top + free.bottom) / 2);
    view.x += is.x - should.x;
    view.z += is.z - should.z;
  }
  return view;
}

/**
 * Shows the whole valley, or flies to somebody. From the moment a person moves
 * it, the camera is theirs: a villager more or a window of another size no
 * longer touches it. After a search it goes back to where they had it.
 */
export function Camera({ home, visit, still, onOwn, back }: {
  /** the whole valley */
  home: View;
  /** somebody searched for or asked for; null when nobody is */
  visit: View | null;
  still: boolean;
  /** the person took the camera, or gave it back */
  onOwn: (own: boolean) => void;
  /** counts how often the whole valley was asked for */
  back: number;
}) {
  const invalidate = useThree(state => state.invalidate);
  const orbit = useThree(state => state.controls) as Orbit | null;
  const scene = useThree(state => state.scene);
  const goal = useRef<{ at: Vector3; target: Vector3 } | null>(null);
  const own = useRef(false), first = useRef(true);
  const before = useRef<{ at: Vector3; target: Vector3 } | null>(null);
  const camera = useThree(state => state.camera);

  const go = (view: View) => {
    const target = new Vector3(view.x, 0, view.z);
    goal.current = { target, at: target.clone().addScaledVector(from(view.tilt), view.far) };
    invalidate();
  };

  useEffect(() => {
    if (!orbit) return;
    const start = () => { goal.current = null; before.current = null; if (!own.current) { own.current = true; onOwn(true); } };
    orbit.addEventListener("start", start);
    return () => orbit.removeEventListener("start", start);
  }, [orbit, onOwn]);

  useEffect(() => {
    if (!orbit) return;
    orbit.maxDistance = home.far * 2;
    // the haze begins behind the field, however large it is
    if (scene.fog instanceof Fog) { scene.fog.near = home.far * 1.3; scene.fog.far = home.far * 3.6; }
    if (!own.current && !visit) go(home);
    invalidate();
  }, [orbit, home, scene]);

  useEffect(() => {
    if (!orbit) return;
    if (visit) {
      before.current ??= { at: goal.current?.at.clone() ?? camera.position.clone(), target: goal.current?.target.clone() ?? orbit.target.clone() };
      go(visit);
    } else if (before.current) {
      if (own.current) goal.current = before.current; else go(home);
      before.current = null;
      invalidate();
    }
  }, [orbit, visit]);

  useEffect(() => {
    if (!back) return;
    own.current = false; before.current = null; onOwn(false); go(home);
  }, [back]);

  useFrame((_, delta) => {
    if (!goal.current || !orbit) return;
    const { at, target } = goal.current;
    const step = first.current || still ? 1 : 1 - Math.exp(-7 * Math.min(delta, 0.15));
    orbit.target.lerp(target, step);
    camera.position.lerp(at, step);
    orbit.update();
    first.current = false;
    if (camera.position.distanceTo(at) < 0.05) goal.current = null; else invalidate();
  });

  return null;
}
