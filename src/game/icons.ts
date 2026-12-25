// Photographs the real 3D models of the seats for their cards. So the picture on the card is the thing that you get.
import { Box3, type Camera, DirectionalLight, HemisphereLight, type Object3D, PerspectiveCamera, Scene, Vector3, Vector4, type WebGLRenderer } from "three";
import { photoKinds } from "./kinds";

/** Width and height of a picture, in pixels. */
const W = 176;
const H = 132;
/** The picture shows the hands of the seat and what they hold: everything else is the same 7 times. */
const HANDS = new Box3(new Vector3(-0.9, 1.2, -0.5), new Vector3(0.9, 3.3, 0.9));
/** From where the camera looks, in radians. */
const YAW = (38 * Math.PI) / 180;
const PITCH = (14 * Math.PI) / 180;

let room: Scene | null = null;
/** Each seat gets its photograph in the same light. */
function studio(): Scene {
  if (room) return room;
  room = new Scene();
  const key = new DirectionalLight(0xffffff, 2.6);
  key.position.set(3, 6, 5);
  const rim = new DirectionalLight(0x9fb4ff, 1.8);
  rim.position.set(-5, 3, -4);
  return room.add(new HemisphereLight(0xcfd8ff, 0x3a3560, 1.7), key, rim);
}

/** Builds the shaders for the photographs, while the page goes on. */
export const openStudio = (renderer: WebGLRenderer, camera: Camera): Promise<unknown> => renderer.compileAsync(photoKinds(), camera, studio());

/** A camera that stands so far away that all 8 corners of the box fit into the picture. */
function lens(): PerspectiveCamera {
  const middle = HANDS.getCenter(new Vector3());
  const camera = new PerspectiveCamera(20, W / H, 0.5, 200);
  const dir = new Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));
  camera.position.copy(middle).add(dir);
  camera.lookAt(middle);
  camera.updateMatrixWorld();
  const tanY = Math.tan((camera.fov * Math.PI) / 360) * 0.9;
  const tanX = tanY * camera.aspect;
  let dist = 1;
  const p = new Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? HANDS.max.x : HANDS.min.x, i & 2 ? HANDS.max.y : HANDS.min.y, i & 4 ? HANDS.max.z : HANDS.min.z).applyMatrix4(camera.matrixWorldInverse);
    // p.z is negative in front of the camera, which stands 1 m from the middle.
    dist = Math.max(dist, 1 + Math.abs(p.x) / tanX + p.z, 1 + Math.abs(p.y) / tanY + p.z);
  }
  camera.position.copy(middle).addScaledVector(dir, dist);
  return camera;
}

/**
 * Takes 1 picture of a seat. It uses a corner of the canvas of the game, because a new size for the canvas
 * costs a lot of time. So the game must draw its own picture again before the browser shows this one.
 */
export function photograph(renderer: WebGLRenderer, seat: Object3D): HTMLCanvasElement {
  const big = renderer.domElement;
  const ratio = renderer.getPixelRatio();
  const shadows = renderer.shadowMap.enabled;
  // In a very small window, the picture is bigger than the canvas.
  const s = Math.min(1, big.width / W, big.height / H);
  const w = Math.floor(W * s);
  const h = Math.floor(H * s);
  const [view, cut] = [renderer.getViewport(new Vector4()), renderer.getScissor(new Vector4())];
  renderer.shadowMap.enabled = false;
  renderer.setViewport(0, 0, w / ratio, h / ratio);
  renderer.setScissor(0, 0, w / ratio, h / ratio);
  renderer.setScissorTest(true);
  renderer.setClearColor(0x000000, 0);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0f3b40");
  g.addColorStop(1, "#08151d");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const scene = studio().add(seat);
  renderer.render(scene, lens());
  scene.remove(seat);
  // WebGL counts from the bottom, a 2D canvas from the top.
  x.drawImage(big, 0, big.height - h, w, h, 0, 0, W, H);

  renderer.shadowMap.enabled = shadows;
  renderer.setScissorTest(false);
  renderer.setScissor(cut);
  renderer.setViewport(view);
  return canvas;
}
