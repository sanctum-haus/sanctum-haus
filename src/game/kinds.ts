// 1 small thing for each kind of surface that a later part of the game brings with it. The stage builds their shaders
// before the first picture. Nobody frees these things, so no shader is ever thrown away and built again.
import { DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector2 } from "three";
import { contact, halo, pool, setPower, Shape, sign, spotTexture } from "./kit";
import { glass, wet } from "./models/props";

/** What you see on the photograph of a seat: cloth, and a light. */
export const photoKinds = (): Group => new Shape().box(1, 1, 1, 0xffffff).glow(1).box(1, 1, 1, 0xffffff).build();

export function kinds(): Group {
  const dark = photoKinds();
  setPower(dark, 0);
  const flat = new PlaneGeometry(1, 1);
  const bare = flat.clone().deleteAttribute("normal").deleteAttribute("uv");
  const map = spotTexture();
  const here = new Vector2();
  return photoKinds().add(
    dark,
    sign("x", { w: 1, h: 1 }),
    sign("x", { w: 1, h: 1, bg: "#000" }),
    halo(0xffffff, 1),
    pool(0xffffff, 1, 1),
    contact(1, 1),
    // The contract, the place on it where you sign, and the sun in front of the fog.
    ...[{ map, side: DoubleSide }, { map, side: DoubleSide, transparent: true }, { map, transparent: true, fog: false }].map((o) => new Mesh(flat, new MeshBasicMaterial(o))),
    new Mesh(flat, glass()),
    new Mesh(bare, wet(here, here)),
  );
}
