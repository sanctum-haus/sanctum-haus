// The things of the story: a contract of 47 pages, a rubber stamp, and a price tag that turns over.
import { BufferAttribute, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from "three";
import { contact, lerp, metal, mix, own, PALETTE, Shape, sign } from "../kit";

const PAPER = 0xf6f1e4;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

function painted(c: HTMLCanvasElement, light: number, clear = false): MeshBasicMaterial {
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const m = own(new MeshBasicMaterial({ map, transparent: clear, side: DoubleSide }));
  m.color.setScalar(light);
  return m;
}
/** Cuts a text into lines that fit. */
function wrap(x: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const more = line ? `${line} ${word}` : word;
    if (line && x.measureText(more).width > width) {
      out.push(line);
      line = word;
    } else line = more;
  }
  return line ? [...out, line] : out;
}

// ---------------------------------------------------------------- the contract

export interface Contract {
  root: Group;
  /** 0 = still in the cloud, 1 = all 47 pages. */
  roll(k: number): void;
  /** The place on the snow where somebody signs. */
  readonly sign: Vector3;
  agreed(yes: boolean): void;
}
/** Width in meters. bend = the radius where it reaches the ground. */
const SHEET = { wide: 5.2, bend: 0.9, rows: 64, over: 0.36 };

/**
 * It falls out of the sky at (x, z), it turns on the snow, and it runs to the street until `end`.
 * top = where it begins, in meters above the ground.
 */
export function contract(o: { title: string; rules: string[]; page: string; last: string; agreed: string; x: number; z: number; top: number; end: number }): Contract {
  const root = new Group();
  const { wide, bend, rows, over } = SHEET;
  const fall = o.top - over - bend;
  const curve = (bend * Math.PI) / 2;
  const long = fall + curve + (o.end - o.z - bend);
  /** The point after s meters, and the direction in which the paper looks there. */
  const point = (s: number, p: Vector3, n: Vector3): void => {
    if (s < fall) {
      p.set(0, o.top - s, 0);
      n.set(0, 0, 1);
    } else if (s < fall + curve) {
      const a = (s - fall) / bend;
      p.set(0, over + bend - Math.sin(a) * bend, bend - Math.cos(a) * bend);
      n.set(0, Math.sin(a), Math.cos(a));
    } else {
      p.set(0, over, bend + s - fall - curve);
      n.set(0, 1, 0);
    }
  };

  // The print. Who reads it gets a joke. Nobody has to.
  const px = 616 / wide;
  const c = document.createElement("canvas");
  c.width = 616;
  c.height = Math.round(long * px);
  const x = c.getContext("2d")!;
  x.fillStyle = "#f6f1e4";
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "rgba(226,42,58,0.5)";
  x.fillRect(38, 0, 3, c.height);
  let y = 1.15 * px;
  x.fillStyle = "#1b1d33";
  x.textAlign = "center";
  x.font = `900 78px ${FONT}`;
  x.fillText(o.title, 326, y, 520);
  y += 78;
  x.textAlign = "left";
  const page = (fall + curve + 2.1) * px;
  for (const rule of o.rules) {
    x.font = `650 42px ${FONT}`;
    x.fillStyle = "#33365a";
    for (const line of wrap(x, rule, 510)) {
      if (y > page - 130) break;
      x.fillText(line, 62, y);
      y += 49;
    }
    y += 20;
  }
  x.textAlign = "center";
  for (const [text, at] of [[o.page, page], [o.last, c.height - 1.25 * px]] as const) {
    x.fillStyle = "rgba(27,29,51,0.32)";
    x.font = `800 58px ${FONT}`;
    x.fillText(text, 326, at, 500);
  }
  x.fillStyle = "rgba(60,62,96,0.35)";
  for (let l = page + 50; l < c.height - 1.9 * px; l += 24) x.fillRect(62, l, 470 - ((l * 37) % 170), 8);

  const flat = new PlaneGeometry(wide, 1, 1, rows);
  const uv = flat.attributes.uv as BufferAttribute;
  const pos = flat.attributes.position as BufferAttribute;
  const sheet = new Mesh(flat, painted(c, 0.8));
  sheet.frustumCulled = false;
  sheet.castShadow = true;
  root.add(sheet);

  const r = new Shape();
  r.aoFloor = 1;
  r.at(-wide / 2, 0, 0, 0, 0, -Math.PI / 2).cyl(1, 1, wide, 18, (p) => mix(PAPER, 0xb9b2c4, 0.5 + 0.5 * Math.sin(Math.atan2(p.y, p.z) * 5)), true, 0xd9d2dd).end();
  const roll = r.build();
  // It hangs on a bar, like the blind of a window.
  const b = new Shape();
  b.aoFloor = 1;
  b.at(-wide / 2 - 0.25, o.top, 0, 0, 0, -Math.PI / 2).cyl(0.17, 0.17, wide + 0.5, 12, PALETTE.red).end();
  root.add(roll, b.build(metal()));

  // AGREED, on the dotted line.
  const d = document.createElement("canvas");
  d.width = 512;
  d.height = 176;
  const q = d.getContext("2d")!;
  q.strokeStyle = q.fillStyle = "#e22a3a";
  q.lineWidth = 14;
  q.beginPath();
  q.roundRect(10, 10, 492, 156, 18);
  q.stroke();
  q.textAlign = "center";
  q.textBaseline = "middle";
  q.font = `900 106px ${FONT}`;
  q.fillText(o.agreed, 256, 96, 440);
  const ink = new Mesh(new PlaneGeometry(4.2, 1.44).rotateX(-Math.PI / 2), painted(d, 1, true));
  const place = (o.end - o.z) * 0.56;
  ink.position.set(0, over + 0.06, place);
  ink.rotation.y = 0.12;
  ink.visible = false;
  root.add(ink);

  const p = new Vector3();
  const n = new Vector3();
  let signed = false;
  const at = { root, sign: new Vector3(o.x, over, o.z + place) };
  return {
    ...at,
    roll(k) {
      const now = Math.max(0.05, k * long);
      for (let i = 0; i <= rows; i++) {
        const s = Math.min(now, (i / rows) * long);
        point(s, p, n);
        // A long sheet that hangs in the air never hangs quite still.
        const air = Math.sin(s * 0.9 + now * 0.7) * 0.1 * Math.min(1, s / 3) * (s < fall ? 1 : 0);
        for (const e of [0, 1]) {
          pos.setXYZ(i * 2 + e, (e - 0.5) * wide, p.y, p.z + air);
          uv.setXY(i * 2 + e, e, 1 - s / long);
        }
      }
      pos.needsUpdate = uv.needsUpdate = true;
      // The rest is still on the roll. It gets thinner, but there is always more.
      const thick = lerp(0.85, 0.3, k);
      point(now, p, n);
      roll.position.copy(p).addScaledVector(n, thick);
      roll.scale.set(1, thick, thick);
      roll.rotation.x = now / 0.7;
      ink.visible = signed && now > fall + curve + place;
    },
    agreed(yes) {
      signed = ink.visible = yes;
    },
  };
}

/** A rubber stamp for people in a hurry. It is 1 person high, and 4 meters wide. */
export function stamp(): Group {
  const s = new Shape();
  s.ao = 0;
  s.box(4.3, 0.3, 1.6, PALETTE.red, { c: 0.05 });
  s.at(0, 0.3, 0).box(4.5, 0.5, 1.8, 0x8a5a3a, { c: 0.14 }).end();
  s.at(0, 0.8, 0).lathe([[0.62, 0], [0.4, 0.3], [0.3, 0.9], [0.44, 1.5], [0.62, 1.9], [0.5, 2.3], [0.001, 2.45]], 18, 0x6f4630, true).end();
  return s.build(metal());
}

// ---------------------------------------------------------------- the price

export interface Tag {
  root: Group;
  /** 0 = FREE, 1 = what it costs. */
  flip(k: number): void;
}
/** A plate on a pole. It has 2 sides, and you see the other one later. */
export function tag(free: string, price: string): Tag {
  const root = new Group();
  const s = new Shape();
  s.ao = 0.4;
  s.cyl(0.36, 0.3, 0.12, 14, 0xdad4ea).at(0, 0.1, 0).cyl(0.06, 0.06, 0.5, 8, 0xc9d2e6).end();
  root.add(s.build(metal()), contact(1.5, 1.1, 0.4));
  const plate = new Group();
  const b = new Shape();
  b.aoFloor = 1;
  b.at(0, -0.5, 0).box(2.24, 1, 0.12, PALETTE.red, { c: 0.05 }).end();
  plate.add(b.build(metal()));
  const front = sign(free, { w: 2.06, h: 0.82, bg: "#ffffff", fg: "#e22a3a", weight: 900, power: 0.95 });
  front.position.z = 0.07;
  const back = sign(price, { w: 2.06, h: 0.82, bg: "#e22a3a", fg: "#ffffff", weight: 900, power: 1 });
  back.position.z = -0.07;
  back.rotation.x = Math.PI;
  plate.add(front, back);
  plate.position.y = 1.1;
  root.add(plate);
  return {
    root,
    flip(k) {
      plate.rotation.x = k * Math.PI;
      plate.position.y = 1.1 + Math.sin(Math.min(1, k) * Math.PI) * 0.35;
    },
  };
}
