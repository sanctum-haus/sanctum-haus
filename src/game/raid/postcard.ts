// The picture of a dare: 1080 x 1350, for a chat. His animal says "beat this", and below it stands the number.
// A friend sees it as wide as 2 fingers. So there are few things, and all of them are big. This file comes only to a phone that can send it.
// The page allows no picture that is made of text (img-src 'self'). So the face is not loaded as an image: we draw its shapes.
import { badge } from "./callsign.ts";
import { RANKS, rankOf } from "./data.ts";
import type { Result, Speak } from "./parts";
import { comma, date, nights } from "./print.ts";
import { hash, random } from "./rng.ts";

const [W, H] = [1080, 1350];
const EDGE = 60;
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const INK = "#14101f";
const GOLD = "#ffd36e";
const TEAL = "#34d9c7";
const RED = "#ff6b76";
/** The row of the night: 10 waves and a sunrise fill the width. top and high = the room for all nights. */
const NIGHT = { waves: 10, gap: 14, sun: 16, top: 872, high: 134 } as const;
const HOME = "sanctum.haus";

/** All words of the picture. */
export const words = (say: Speak, r: Result, name: string) => ({
  beat: say("pic.beat").split(" "),
  name,
  score: comma(r.score),
  rank: say(`rank.${RANKS[rankOf(r.score)]![1]}`),
  raid: say("pic.raid", { day: date(r.day) }),
  same: say("pic.same"),
  home: HOME,
});
export interface Square {
  kind: "o" | "s" | "x" | "sun";
  x: number;
  y: number;
  /** Its width, and the height of the row. */
  w: number;
  h: number;
}
/** Where each wave stands. 1 night is 1 row, and more nights make the rows smaller. */
export function squares(marks: string): Square[] {
  const rows = nights(marks);
  const { waves, gap, sun, top, high } = NIGHT;
  const size = Math.min((W - 2 * EDGE - waves * gap - sun) / waves, (high - gap * (rows.length - 1)) / rows.length);
  // A short night stands in the middle. More than 1 begin at the same line.
  const most = rows.length > 1 ? waves : (rows[0]?.length ?? 0);
  const left = (W - most * (size + gap) + gap - (rows.some((n) => n.length === waves) ? gap + sun : 0)) / 2;
  return rows.flatMap((night, i) => {
    const y = top + i * (size + gap);
    const list = [...night].map((kind, k): Square => ({ kind: kind as Square["kind"], x: left + k * (size + gap), y, w: size, h: size }));
    if (night.length === waves && !night.endsWith("x")) list.push({ kind: "sun", x: left + waves * (size + gap), y, w: sun, h: size });
    return list;
  });
}

type Pen = CanvasRenderingContext2D;
/** Our own shapes only: what callsign.ts makes. */
function draw(c: Pen, shape: Element): void {
  const a = (name: string): string | null => shape.getAttribute(name);
  const n = (name: string): number => Number(a(name) ?? 0);
  c.save();
  const m = (shape as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix;
  if (m) c.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  if (shape.children.length) for (const s of shape.children) draw(c, s);
  else {
    const p = new Path2D(a("d") ?? undefined);
    if (shape.tagName === "ellipse") p.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, Math.PI * 2);
    else if (shape.tagName === "rect") p.roundRect(n("x"), n("y"), n("width"), n("height"), n("rx"));
    if (a("fill") !== "none") {
      c.globalAlpha = Number(a("fill-opacity") ?? 1);
      c.fillStyle = a("fill") ?? INK;
      c.fill(p);
      c.globalAlpha = 1;
    }
    if (a("stroke")) {
      c.strokeStyle = a("stroke")!;
      c.lineWidth = Number(a("stroke-width") ?? 1);
      c.lineCap = c.lineJoin = "round";
      c.stroke(p);
    }
  }
  c.restore();
}
/** As big as the room allows. It gives back the width. */
function font(c: Pen, text: string, size: number, room: number): number {
  c.font = `900 ${size}px ${FONT}`;
  const w = c.measureText(text).width;
  if (w <= room) return w;
  c.font = `900 ${Math.floor((size * room) / w)}px ${FONT}`;
  return c.measureText(text).width;
}
const box = (x: number, y: number, w: number, h: number, r: number): Path2D => {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
};
/** Something that lies a little crooked. Its middle is 0, 0. */
function tilted(c: Pen, x: number, y: number, turn: number, f: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate((turn * Math.PI) / 180);
  f();
  c.restore();
}

function sky(c: Pen, r: Result, accent: string): void {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#2b1263");
  g.addColorStop(0.6, "#150838");
  g.addColorStop(1, "#0c0520");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  // Rays behind the head, like behind a winner in a comic.
  c.save();
  c.translate(FACE.x, FACE.y);
  c.fillStyle = accent;
  c.globalAlpha = 0.13;
  for (let i = 0; i < 12; i++) {
    c.rotate(Math.PI / 6);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(1600, -210);
    c.lineTo(1600, 210);
    c.fill();
  }
  c.restore();
  // The lower half stays dark, so that the number shines.
  const low = c.createLinearGradient(0, 420, 0, 760);
  low.addColorStop(0, "#12072f00");
  low.addColorStop(1, "#12072f");
  c.fillStyle = low;
  c.fillRect(0, 420, W, H);
  const dice = random(hash(`snow ${r.seed}`));
  c.fillStyle = "#fff";
  for (let i = 0; i < 70; i++) {
    c.globalAlpha = 0.25 + dice() * 0.5;
    c.beginPath();
    c.arc(dice() * W, dice() * 1080, 2 + dice() * 5, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}
const FACE = { x: 310, y: 335, size: 480 } as const;
function face(c: Pen, name: string): void {
  const { x, y, size } = FACE;
  tilted(c, x, y, -5, () => {
    const half = size / 2;
    const frame = box(-half, -half, size, size, size * 0.24);
    c.save();
    c.translate(0, 18);
    c.fillStyle = "#0007";
    c.fill(frame);
    c.restore();
    c.save();
    c.clip(frame);
    c.translate(-half, -half);
    c.scale(size / 64, size / 64);
    draw(c, badge(name));
    c.restore();
    c.strokeStyle = "#fff";
    c.lineWidth = 14;
    c.stroke(frame);
    // The name hangs at the frame.
    const w = font(c, name, 46, size + 60) + 56;
    c.fillStyle = "#fff";
    c.fill(box(-w / 2, half - 40, w, 80, 40));
    c.fillStyle = INK;
    c.fillText(name, 0, half + 2);
  });
}
/** The animal says it. */
function bubble(c: Pen, lines: string[]): void {
  tilted(c, 808, 262, 4, () => {
    const [w, h] = [440, 356];
    const p = box(-w / 2, -h / 2, w, h, 70);
    // The same way around as the box. The other way would cut a hole.
    p.moveTo(-w / 2 + 96, h / 2 - 4);
    p.lineTo(-w / 2 - 74, 150);
    p.lineTo(-w / 2 + 14, 40);
    c.fillStyle = "#0007";
    c.translate(0, 14);
    c.fill(p);
    c.translate(0, -14);
    c.fillStyle = "#fff";
    c.fill(p);
    c.fillStyle = INK;
    lines.forEach((t, i) => {
      font(c, t, 160, w - 56);
      c.fillText(t, 0, (i - (lines.length - 1) / 2) * 148 + 4);
    });
  });
}
/** A rubber stamp. The ink has holes, so it needs its own canvas. */
function stamp(c: Pen, text: string, color: string): void {
  const ink = document.createElement("canvas");
  [ink.width, ink.height] = [560, 180];
  const i = ink.getContext("2d")!;
  i.textAlign = "center";
  i.textBaseline = "middle";
  const w = font(i, text, 82, 370) + 60;
  i.translate(280, 90);
  i.fillStyle = "#12072f";
  i.fill(box(-w / 2, -66, w, 132, 20));
  i.fillStyle = i.strokeStyle = color;
  i.lineWidth = 11;
  i.stroke(box(-w / 2 + 6, -60, w - 12, 120, 16));
  i.fillText(text, 0, 4);
  const dice = random(5);
  i.globalCompositeOperation = "destination-out";
  for (let k = 0; k < 260; k++) {
    i.beginPath();
    i.arc((dice() - 0.5) * 560, (dice() - 0.5) * 180, dice() * 3.2, 0, Math.PI * 2);
    i.fill();
  }
  tilted(c, W - EDGE - w / 2, 545, -7, () => c.drawImage(ink, -280, -90));
}
function score(c: Pen, text: string): void {
  font(c, text, 270, W - 2 * EDGE);
  c.fillStyle = "#000";
  c.fillText(text, W / 2, 752);
  c.fillStyle = GOLD;
  c.fillText(text, W / 2, 740);
}
function night(c: Pen, marks: string): void {
  for (const { kind, x, y, w, h } of squares(marks)) {
    if (kind === "x") {
      c.strokeStyle = RED;
      c.lineWidth = w * 0.24;
      c.lineCap = "round";
      const [a, b] = [w * 0.17, w * 0.83];
      c.stroke(new Path2D(`M${x + a} ${y + a}L${x + b} ${y + b}M${x + b} ${y + a}L${x + a} ${y + b}`));
    } else if (kind === "s") {
      c.strokeStyle = "#34d9c799";
      c.lineWidth = w * 0.11;
      c.stroke(box(x + w * 0.055, y + w * 0.055, w * 0.89, h * 0.89, w * 0.18));
    } else {
      c.fillStyle = kind === "sun" ? GOLD : TEAL;
      c.fill(kind === "sun" ? box(x, y - 4, w, h + 8, w / 2) : box(x, y, w, h, w * 0.22));
    }
  }
}
/** Snow, and the ones who come for the friend too. */
function street(c: Pen, t: ReturnType<typeof words>): void {
  for (const [x, y, s] of [[128, 1094, 1], [232, 1108, 0.8], [944, 1098, 1.05]] as const) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.fillStyle = "#3a2466";
    c.fill(new Path2D("M-62 70C-62 -20 -34 -62 0 -72C34 -62 62 -20 62 70Z"));
    c.fillStyle = "#12072f";
    c.fill(new Path2D("M-40 60C-42 -8 -22 -36 0 -40C22 -36 42 -8 40 60Z"));
    c.fillStyle = "#ff5fa2";
    for (const side of [-1, 1]) c.fill(new Path2D(`M${side * 6} 2L${side * 30} -10Q${side * 32} 12 ${side * 16} 13Q${side * 7} 12 ${side * 6} 2Z`));
    c.restore();
  }
  c.fillStyle = "#eef4fb";
  c.fill(new Path2D(`M0 1130Q260 1092 560 1120T${W} 1114V${H}H0Z`));
  c.fillStyle = INK;
  font(c, t.home, 116, W - 2 * EDGE);
  c.fillText(t.home, W / 2, 1190);
  c.fillStyle = "#3b3360";
  font(c, t.same, 48, W - 2 * EDGE);
  c.fillText(t.same, W / 2, 1270);
  font(c, t.raid, 42, W - 2 * EDGE);
  c.fillText(t.raid, W / 2, 1320);
}

/** null = this browser cannot make it. Then the dare goes out without a picture. */
export async function postcard(say: Speak, r: Result, name: string): Promise<File | null> {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [W, H];
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const t = words(say, r, name);
  // The same colors as on the end card.
  const accent = r.why === "home" ? GOLD : r.why === "stop" ? TEAL : RED;
  sky(c, r, accent);
  face(c, t.name);
  bubble(c, t.beat);
  score(c, t.score);
  stamp(c, t.rank, accent);
  night(c, r.marks);
  street(c, t);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  return blob && new File([blob], `${name.toLowerCase().replaceAll(" ", "-")}.png`, { type: "image/png" });
}
