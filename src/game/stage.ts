// The camera, the renderer and the picture quality. It knows nothing about the game.
import {
  ACESFilmicToneMapping,
  BackSide,
  Group,
  HalfFloatType,
  MathUtils,
  Mesh,
  MeshDepthMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { Govern, type Quality } from "./govern";
import { clamp, lerp } from "./kit";

/** What the camera shows: a place on the ground, and how many meters must fit into the free part of the screen. */
export interface Shot {
  x: number;
  z: number;
  y?: number;
  /** Meters that must fit from left to right. */
  wide: number;
  /** Meters that must fit from top to bottom (measured on the picture, not on the ground). */
  high: number;
  yaw?: number;
  pitch?: number;
}

/** Parts of the screen that the controls cover, in CSS pixels. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type { Quality };

export interface Stage {
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  setInsets(i: Partial<Insets>): void;
  /** Moves the camera. 0 seconds = at once. */
  look(shot: Shot, seconds?: number): void;
  shake(power: number): void;
  /** Nothing shakes: somebody reads a text over the picture. */
  steady: boolean;
  /**
   * Builds all shaders, for the things in the scene and for `more`, while the page goes on. A phone that sees them for
   * the first time needs seconds. A picture before that would stop everything until they are done.
   */
  warm(more: Object3D): Promise<void>;
  frame(t: number, dt: number): void;
  resize(): void;
  /** Where a place of the world is on the screen, in CSS pixels. */
  toScreen(p: Vector3, out?: { x: number; y: number }): { x: number; y: number };
  /** Which place on the ground is under a point of the screen. */
  toGround(x: number, y: number, height: number): Vector3 | null;
  dispose(): void;
}

/** The sharpest picture, and the most pixels, for each quality. A limit in pixels is fair to big and small screens. */
const SHARP: Record<Quality, number> = { 0: 1, 1: 1.5, 2: 2, 3: 2 };
const MEGA: Record<Quality, number> = { 0: 0.55e6, 1: 0.9e6, 2: 1.9e6, 3: 3.3e6 };
/**
 * How many points of a pixel are looked at, so that edges are smooth. The 3 levels of a phone share 1 number:
 * with another one, the graphics chip has to prepare each surface again, in the middle of the game.
 */
const SMOOTH: Record<Quality, number> = { 0: 2, 1: 2, 2: 2, 3: 4 };

function firstQuality(): Quality {
  const small = Math.min(innerWidth, innerHeight) < 620;
  const touch = matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  // Safari hides the number: an iPhone with 6 cores says 4. A phone that is too slow for this goes down after 2 seconds.
  if (small || touch) return cores >= 6 || navigator.vendor.startsWith("Apple") ? 2 : 1;
  return cores >= 8 ? 3 : 2;
}

export function createStage(canvas: HTMLCanvasElement, scene: Scene, o: { quality?: Quality; still?: boolean } = {}): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", stencil: false, alpha: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.enabled = true;
  // frame() says when.
  renderer.shadowMap.autoUpdate = false;
  const camera = new PerspectiveCamera(22, 1, 8, 320);

  let W = 1;
  let H = 1;
  const insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  // All qualities take the same way: the scene, the glow, the screen. With 2 ways, each step down would build all shaders
  // again, just when the machine is too slow already.
  const deep = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(4, 4, { type: deep ? HalfFloatType : UnsignedByteType }));
  const bloom = new UnrealBloomPass(new Vector2(4, 4), 0.5, 0.65, 0.93);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  const last = new OutputPass();
  composer.addPass(last);
  const govern = new Govern(o.quality ?? firstQuality(), () => Math.min(W, H) >= 620);

  // The camera position now, and where it goes.
  type Rig = { x: number; y: number; z: number; dist: number; yaw: number; pitch: number };
  let shot: Shot = { x: 0, z: 0, wide: 40, high: 34 };
  const rig: Rig = { x: 0, y: 0, z: 0, dist: 100, yaw: 45, pitch: 36 };
  let from: Rig = { ...rig };
  let goal: Rig = { ...rig };
  let move = 1;
  let moveTime = 1;
  let trauma = 0;

  const points: { m: ShaderMaterial; size: number }[] = [];
  scene.traverse((n) => {
    if (n instanceof Points) points.push({ m: n.material as ShaderMaterial, size: n.geometry.attributes.k ? 0.13 : 1 });
  });

  function solve(s: Shot): Rig {
    const freeW = Math.max(120, W - insets.left - insets.right);
    const freeH = Math.max(120, H - insets.top - insets.bottom);
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    // Pixels per meter at a distance d: H / (2 d tan).
    const perMeter = Math.min(freeW / s.wide, freeH / s.high);
    return { x: s.x, y: s.y ?? 0.8, z: s.z, dist: clamp(H / (2 * tan * perMeter), 14, 240), yaw: s.yaw ?? 45, pitch: s.pitch ?? 36 };
  }

  function place(t: number): void {
    const yaw = MathUtils.degToRad(rig.yaw);
    const pitch = MathUtils.degToRad(rig.pitch);
    const c = Math.cos(pitch);
    camera.position.set(rig.x + Math.sin(yaw) * c * rig.dist, rig.y + Math.sin(pitch) * rig.dist, rig.z + Math.cos(yaw) * c * rig.dist);
    camera.lookAt(rig.x, rig.y, rig.z);
    if (trauma > 0.001) {
      const k = trauma * trauma * rig.dist * 0.011;
      // Heavy and not fast: 10 times per second, each bright edge in the picture would flicker.
      camera.position.x += Math.sin(t * 29) * k;
      camera.position.y += Math.sin(t * 34 + 2) * k;
      camera.rotateZ(Math.sin(t * 26 + 1) * trauma * trauma * 0.012);
    }
  }

  function lens(): void {
    camera.aspect = W / H;
    // Moves the middle of the picture to the middle of the free part of the screen.
    camera.setViewOffset(W, H, (insets.right - insets.left) / 2, (insets.bottom - insets.top) / 2, W, H);
    camera.updateProjectionMatrix();
    const px = (H * renderer.getPixelRatio()) / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    for (const p of points) if (p.m.uniforms.uSize) p.m.uniforms.uSize.value = px * p.size;
  }

  function apply(): void {
    const { quality } = govern;
    const ratio = Math.min(devicePixelRatio || 1, SHARP[quality], Math.sqrt(MEGA[quality] / (W * H)));
    renderer.setDrawingBufferSize(W, H, Math.max(0.6, ratio));
    for (const t of [composer.renderTarget1, composer.renderTarget2]) {
      if (t.samples === SMOOTH[quality]) continue;
      t.samples = SMOOTH[quality];
      t.dispose();
    }
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    bloom.enabled = deep && quality >= 2;
    // The glow is soft anyway: half the size is enough, and 4 times cheaper. Without the glow, it needs no memory.
    const half = bloom.enabled ? renderer.getPixelRatio() / 2 : 0;
    bloom.setSize(Math.max(4, W * half), Math.max(4, H * half));
    lens();
  }

  let pictures = 0;
  /** The sharpness of the screen. It changes without a new size when the window goes to another screen. */
  let dots = devicePixelRatio;

  const ray = new Raycaster();
  const flat = new Plane(new Vector3(0, 1, 0), 0);
  const tmp = new Vector3();

  const stage: Stage = {
    camera,
    renderer,
    setInsets(i) {
      Object.assign(insets, i);
      goal = solve(shot);
      if (move >= 1) Object.assign(rig, goal);
      lens();
    },
    look(s, seconds = 0) {
      shot = s;
      from = { ...rig };
      goal = solve(s);
      moveTime = o.still ? 0 : seconds;
      move = moveTime > 0 ? 0 : 1;
      if (move === 1) Object.assign(rig, goal);
    },
    steady: false,
    shake(power) {
      if (!o.still && !stage.steady) trauma = clamp(Math.max(trauma, power));
    },
    async warm(more) {
      // The steps after the scene: the glow, and the last one with the colors of the screen. That one writes its
      // shader when it draws for the first time, so here it draws once, and nothing takes the picture.
      const { outputColorSpace, toneMapping, toneMappingExposure } = renderer;
      const nobody = { outputColorSpace, toneMapping, toneMappingExposure, setRenderTarget() {}, render() {} } as unknown as WebGLRenderer;
      last.render(nobody, composer.writeBuffer, composer.readBuffer, 0, false);
      const card = new PlaneGeometry(2, 2);
      const flat = card.clone().deleteAttribute("normal");
      const steps = [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, last.material];
      // Shaders for the screen itself are others. The scene never goes there.
      renderer.setRenderTarget(composer.readBuffer);
      const all = [
        renderer.compileAsync(scene, camera),
        renderer.compileAsync(more, camera, scene),
        renderer.compileAsync(new Group().add(...steps.map((m) => new Mesh(flat, m))), camera),
      ];
      // For the shadows, the moon looks at the things too. It sees no fog.
      const { fog } = scene;
      scene.fog = null;
      // A figure with bones has another shader for its shadow than a stiff thing.
      for (const Kind of [Mesh, SkinnedMesh]) all.push(renderer.compileAsync(new Kind(card, new MeshDepthMaterial({ side: BackSide })), camera, scene));
      // Figures that are drawn as 1 crowd bring a shadow of their own.
      more.traverse((n) => {
        if (n instanceof Mesh && n.material instanceof MeshDepthMaterial) all.push(renderer.compileAsync(new Mesh(n.geometry, n.material), camera, scene));
      });
      scene.fog = fog;
      renderer.setRenderTarget(null);
      await Promise.all(all);
    },
    frame(t, dt) {
      if (devicePixelRatio !== dots) {
        dots = devicePixelRatio;
        apply();
      }
      if (o.quality === undefined && govern.look(dt)) apply();
      if (move < 1) {
        move = Math.min(1, move + dt / moveTime);
        const k = move < 0.5 ? 4 * move ** 3 : 1 - Math.pow(-2 * move + 2, 3) / 2;
        for (const n of ["x", "y", "z", "dist", "yaw", "pitch"] as const) rig[n] = lerp(from[n], goal[n], k);
      }
      trauma = Math.max(0, trauma - dt * 1.5);
      place(t);
      // The smallest quality draws the shadows only in each 3rd picture.
      renderer.shadowMap.needsUpdate = govern.quality > 0 || pictures++ % 3 === 0;
      composer.render(dt);
    },
    resize() {
      const box = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(box.width));
      H = Math.max(1, Math.round(box.height));
      goal = solve(shot);
      if (move >= 1) Object.assign(rig, goal);
      apply();
    },
    toScreen(p, out = { x: 0, y: 0 }) {
      tmp.copy(p).project(camera);
      out.x = (tmp.x * 0.5 + 0.5) * W;
      out.y = (-tmp.y * 0.5 + 0.5) * H;
      return out;
    },
    toGround(x, y, height) {
      ray.setFromCamera(new Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), camera);
      flat.constant = -height;
      return ray.ray.intersectPlane(flat, new Vector3());
    },
    dispose() {
      bloom.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
  stage.resize();
  return stage;
}
