import { BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, Euler, Float32BufferAttribute, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SOIL, SOIL_DARK } from "./palette";

// Voxel villagers: every part is a box, nothing is smoothed, proportions are
// chunky on purpose. The look follows VoxLords (MIT, Lallassu/VoxLords) and the
// low-poly character work of Karim Maaloul; the geometry and rigging here are
// written for this page rather than lifted, since the CodePen grants no licence.
//
// Boxes that never move against each other are one mesh with painted corners:
// a villager who hoes is four of them, one who sleeps is a single one.

const SKIN = "#f2c9a0", SKIN_DARK = "#d9a877", SHIRT = "#5d86b0", TROUSER = "#4a5f7a", BOOT = "#5b3f2c", EYE = "#3a2c22";

type Triple = [number, number, number];
type Box = [size: Triple, at: Triple, color: string];

function painted(geometry: BufferGeometry, color: string): BufferGeometry {
  const { r, g, b } = new Color(color), count = geometry.getAttribute("position").count;
  geometry.setAttribute("color", new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  return geometry;
}

const joint = (at: Triple, turn: Triple = [0, 0, 0]) =>
  new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1));

const boxes = (list: Box[], matrix = new Matrix4()) =>
  list.map(([size, at, color]) => painted(new BoxGeometry(...size), color).translate(...at).applyMatrix4(matrix));

const LEG: Box[] = [[[0.15, 0.3, 0.15], [0, -0.14, 0], TROUSER], [[0.16, 0.09, 0.2], [0, -0.32, 0.02], BOOT]];
const TORSO: Box[] = [[[0.36, 0.36, 0.22], [0, 0.6, 0], SHIRT]];
const ARM: Box[] = [[[0.12, 0.3, 0.12], [0, -0.15, 0], SHIRT], [[0.13, 0.1, 0.13], [0, -0.33, 0], SKIN]];
const HEAD = (hat: string, lid = 0.05): Box[] => [
  [[0.3, 0.28, 0.28], [0, 0, 0], SKIN],
  [[0.05, lid, 0.01], [-0.07, 0.02, 0.145], EYE], [[0.05, lid, 0.01], [0.07, 0.02, 0.145], EYE],
  [[0.34, 0.07, 0.32], [0, 0.17, 0], hat], [[0.24, 0.08, 0.24], [0, 0.23, 0], hat],
  [[0.16, 0.05, 0.18], [0, -0.13, 0.05], SKIN_DARK],
];
export const SHOULDER = { left: [-0.25, 0.73, 0] as Triple, right: [0.25, 0.73, 0] as Triple };
export const NECK: Triple = [0, 0.95, 0];

const legs = (left: number, right: number) =>
  [...boxes(LEG, joint([-0.1, 0.42, 0], [left, 0, 0])), ...boxes(LEG, joint([0.1, 0.42, 0], [right, 0, 0]))];

const kept = new Map<string, BufferGeometry>();
function once(key: string, make: () => BufferGeometry[]): BufferGeometry {
  let geometry = kept.get(key);
  if (!geometry) kept.set(key, geometry = mergeGeometries(make()));
  return geometry;
}

export const standing = (braced: boolean) =>
  once(`body ${braced}`, () => [...boxes(TORSO), ...(braced ? legs(0.24, -0.2) : legs(0, 0))]);
export const arm = () => once("arm", () => boxes(ARM));
export const head = (hat: string) => once(`head ${hat}`, () => boxes(HEAD(hat)));
/** Lying on the ground with closed eyes, all in one. */
export const lying = (hat: string) => once(`lying ${hat}`, () => [
  ...boxes(TORSO), ...legs(0.1, -0.1),
  ...boxes(ARM, joint(SHOULDER.left, [0.12, 0, -0.45])), ...boxes(ARM, joint(SHOULDER.right, [0.12, 0, 0.45])),
  ...boxes(HEAD(hat, 0.014), joint(NECK, [0, 0, 0.4])),
]);

/** All the tilled soil of the valley: brown squares with furrows, so that they read as tended. */
export function soil(spots: [number, number][]): BufferGeometry | null {
  const flat = (width: number, depth: number, x: number, y: number, z: number, color: string) =>
    painted(new PlaneGeometry(width, depth), color).rotateX(-Math.PI / 2).translate(x, y, z);
  return spots.length ? mergeGeometries(spots.flatMap(([x, z]) => [
    flat(2.6, 2.6, x, 0.02, z, SOIL_DARK), ...[-0.8, 0, 0.8].map(offset => flat(0.28, 2.4, x + offset, 0.05, z, SOIL)),
  ])) : null;
}

/** One crop, one unit high, its foot on the ground. */
export const CONE = new ConeGeometry(0.55, 1, 7).translate(0, 0.5, 0);
export const PAINT = new MeshStandardMaterial({ vertexColors: true });

let light: CanvasTexture | undefined;
/** The soft round light of a lantern. */
export function glow(): CanvasTexture {
  if (light) return light;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext("2d")!, fade = pen.createRadialGradient(64, 64, 2, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,.95)");
  fade.addColorStop(0.35, "rgba(255,255,255,.38)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  return light = new CanvasTexture(canvas);
}
