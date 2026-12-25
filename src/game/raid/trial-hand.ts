// A white glove that taps on the thing that he can press. Nobody has to read what to do.
const NS = "http://www.w3.org/2000/svg";
const SIZE = 54;
/** The tip of the finger in the drawing, as a part of its size. */
const TIP = { x: 0.36, y: 0.06 };
/** Seconds from tap to tap, and how much of that the finger is down. */
const BEAT = 0.95;
const DOWN = 0.26;

type Spot = () => { x: number; y: number } | null;
export interface Hand {
  /** It taps there, until somebody says null. The place may move. */
  show(at: Spot | null): void;
  /** Each picture. */
  update(t: number): void;
  remove(): void;
}

export function createHand(root: HTMLElement, calm: boolean): Hand {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("aria-hidden", "true");
  Object.assign(svg.style, { position: "absolute", left: "0", top: "0", width: `${SIZE}px`, height: `${SIZE}px`, zIndex: "6", pointerEvents: "none", overflow: "visible", display: "none" });
  const ring = document.createElementNS(NS, "circle");
  for (const [k, v] of Object.entries({ cx: 64 * TIP.x, cy: 64 * TIP.y, fill: "none", stroke: "#fff", "stroke-width": 4 })) ring.setAttribute(k, String(v));
  const glove = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({
    d: "M18 10a5 5 0 0 1 10 0v18l2-1a5 5 0 0 1 7 2 5 5 0 0 1 7 2 5 5 0 0 1 8 4v12c0 9-6 15-15 15h-4c-6 0-9-3-12-7L8 41a5 5 0 0 1 7-7l3 3z",
    fill: "#fff", stroke: "#09031a", "stroke-width": 3.4, "stroke-linejoin": "round",
  })) glove.setAttribute(k, String(v));
  const folds = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ d: "M28 28v9M37 30v8M44 33v7", fill: "none", stroke: "#09031a", "stroke-width": 2.6, "stroke-linecap": "round" })) folds.setAttribute(k, String(v));
  const hand = document.createElementNS(NS, "g");
  hand.append(glove, folds);
  svg.append(ring, hand);
  root.append(svg);

  let at: Spot | null = null;
  return {
    show(spot) {
      at = spot;
      if (!at) svg.style.display = "none";
    },
    update(t) {
      const p = at?.();
      svg.style.display = p ? "block" : "none";
      if (!p) return;
      svg.style.transform = `translate(${(p.x - SIZE * TIP.x).toFixed(1)}px, ${(p.y - SIZE * TIP.y).toFixed(1)}px)`;
      const k = (t % BEAT) / BEAT;
      const down = calm || k < DOWN;
      hand.setAttribute("transform", down ? "" : `translate(7 ${(9 * Math.sin(((k - DOWN) / (1 - DOWN)) * Math.PI) + 3).toFixed(1)})`);
      // Where the finger comes down, a ring runs away.
      const wide = calm ? 0.35 : k;
      ring.setAttribute("r", (4 + wide * 22).toFixed(1));
      ring.setAttribute("opacity", (1 - wide).toFixed(2));
    },
    remove: () => svg.remove(),
  };
}
