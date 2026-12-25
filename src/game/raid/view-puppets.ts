// Draws many models that are made of stiff parts with 3 calls: 1 for what is matte, 1 for what glows, 1 for the shadow.
// The models themselves never stand in the scene. They move as always, and the graphics chip gets only where each part is.
// 7 seats alone would cost 100 calls without this.
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector4, type Bone, type Material, type Object3D, type WebGLProgramParametersWithUniforms } from "three";

export interface Puppet {
  root: Object3D;
  /** false = nobody sees it, and nobody has to move it. */
  on: boolean;
  /** 0 = its lights are off, 1 = as they were made, more = brighter. */
  lit: number;
  /** 1 = white hot, for a moment. */
  flash: number;
  /** 1 = a gray stone. */
  gray: number;
  /** 1 = wet with coffee. */
  wet: number;
}
interface Part {
  mesh: Mesh;
  who: number;
}
/** What has a picture of its own, or is made of glass: it stays a thing of its own. */
interface Extra {
  from: Mesh;
  to: Mesh;
  who: number;
}

const ZERO = new Matrix4().makeScale(0, 0, 0);

function shader(count: number, values: Vector4[], glow: boolean) {
  return (s: WebGLProgramParametersWithUniforms): void => {
    s.uniforms.uWho = { value: values };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec3 part; uniform vec4 uWho[${count}]; varying vec4 vWho; varying vec2 vPart;`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWho = uWho[int(part.x + 0.5)]; vPart = part.yz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vWho; varying vec2 vPart;");
    if (glow) {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(0.05, 0.058, 0.08) * (0.4 + diffuseColor.g), diffuseColor.rgb * max(1.0, vWho.x), min(1.0, vWho.x)) + vec3(0.7, 1.0, 0.95) * vWho.y;",
      );
      return;
    }
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.28, 0.36) * clamp(0.4 + dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * 5.0, 0.0, 1.9), vWho.z * vPart.y);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.25, 0.15) + vec3(0.02, 0.008, 0.002), vWho.w * 0.85);`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(vPart.x, 0.22, vWho.w);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.35, 0.95, 0.88) * vWho.y;");
  };
}

export class Puppets {
  readonly group = new Group();
  private readonly parts: Part[] = [];
  private readonly extras: Extra[] = [];
  private readonly values: Vector4[];
  private readonly shown: boolean[];
  private readonly materials: Material[] = [];
  private readonly skeleton: Skeleton;

  /** soft: which ones turn to stone. All of them must stand at their full size when they come in here. */
  constructor(readonly all: Puppet[], stony = false) {
    this.values = all.map(() => new Vector4(1, 0, 0, 0));
    this.shown = all.map(() => true);
    const matte: Part[] = [];
    const glow: Part[] = [];
    all.forEach((p, who) =>
      p.root.traverse((n) => {
        const mesh = n as Mesh;
        if (!mesh.isMesh) return;
        const m = mesh.material as MeshStandardMaterial;
        // Lights and shadows on the ground come from the ink, 1 call for all.
        if (n.name === "halo" || n.name === "contact") return;
        if (m.map || !m.vertexColors) {
          const to = new Mesh(mesh.geometry, m);
          to.matrixAutoUpdate = false;
          to.frustumCulled = false;
          to.renderOrder = mesh.renderOrder;
          this.group.add(to);
          this.extras.push({ from: mesh, to, who });
        } else {
          const part = { mesh, who };
          this.parts.push(part);
          ((m as Material as MeshBasicMaterial).isMeshBasicMaterial ? glow : matte).push(part);
        }
      }),
    );
    this.skeleton = new Skeleton(this.parts.map((p) => p.mesh as unknown as Bone), this.parts.map(() => new Matrix4()));
    const solid = new MeshStandardMaterial({ vertexColors: true });
    solid.onBeforeCompile = shader(all.length, this.values, false);
    const light = new MeshBasicMaterial({ vertexColors: true });
    light.onBeforeCompile = shader(all.length, this.values, true);
    for (const [m, name] of [[solid, "solid"], [light, "light"]] as const) m.customProgramCacheKey = () => `puppets ${name} ${all.length}`;
    this.materials.push(solid, light);
    for (const [list, m] of [[matte, solid], [glow, light]] as const) {
      if (!list.length) continue;
      const mesh = new SkinnedMesh(this.merge(list, stony), m);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = m === solid;
      mesh.bind(this.skeleton, new Matrix4());
      this.group.add(mesh);
    }
    this.update();
  }

  private merge(list: readonly Part[], stony: boolean): BufferGeometry {
    let n = 0;
    for (const p of list) n += p.mesh.geometry.attributes.position!.count;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const part = new Float32Array(n * 3);
    const bone = new Uint16Array(n * 4);
    const weight = new Uint8Array(n * 4);
    let at = 0;
    for (const p of list) {
      const g = p.mesh.geometry;
      const { count } = g.attributes.position!;
      pos.set(g.attributes.position!.array, at * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, at * 3);
      col.set(g.attributes.color!.array, at * 3);
      const i = this.parts.indexOf(p);
      const m = p.mesh.material as MeshStandardMaterial;
      // Only cloth turns to stone. It is the only material that the seats own.
      const cloth = stony && m.userData.own ? 1 : 0;
      for (let k = at; k < at + count; k++) {
        part[k * 3] = p.who;
        part[k * 3 + 1] = m.roughness ?? 1;
        part[k * 3 + 2] = cloth;
        bone[k * 4] = i;
        weight[k * 4] = 255;
      }
      at += count;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(nor, 3));
    g.setAttribute("color", new BufferAttribute(col, 3));
    g.setAttribute("part", new BufferAttribute(part, 3));
    g.setAttribute("skinIndex", new BufferAttribute(bone, 4));
    g.setAttribute("skinWeight", new BufferAttribute(weight, 4, true));
    return g;
  }

  /** After all models have taken their pose. */
  update(): void {
    let any = false;
    this.all.forEach((p, i) => {
      this.values[i]!.set(p.lit, p.flash, p.gray, p.wet);
      if (p.on) {
        any = true;
        p.root.updateMatrixWorld(true);
      }
    });
    this.group.visible = any;
    for (const p of this.parts) {
      const { on } = this.all[p.who]!;
      if (!on ? this.shown[p.who] : !seen(p.mesh)) p.mesh.matrixWorld.copy(ZERO);
    }
    for (const e of this.extras) {
      e.to.visible = this.all[e.who]!.on && seen(e.from);
      if (e.to.visible) e.to.matrix.copy(e.from.matrixWorld);
    }
    this.all.forEach((p, i) => (this.shown[i] = p.on));
  }
  dispose(): void {
    this.group.removeFromParent();
    for (const n of this.group.children) if ((n as SkinnedMesh).isSkinnedMesh) (n as SkinnedMesh).geometry.dispose();
    this.skeleton.dispose();
    for (const m of this.materials) m.dispose();
  }
}
function seen(o: Object3D): boolean {
  for (let n: Object3D | null = o; n; n = n.parent) if (!n.visible) return false;
  return true;
}
export const puppet = (root: Object3D, on = false): Puppet => ({ root, on, lit: 1, flash: 0, gray: 0, wet: 0 });
