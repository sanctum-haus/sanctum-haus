// Fingers and keys of the story. It only tells what somebody did, never what it means. The raid has its own: raid/touch.ts.
export interface InputEvents {
  tap(x: number, y: number): void;
  key(key: GameKey): void;
}
/** facts: he wants to read. */
type GameKey = "enter" | "space" | "escape" | "pause" | "sound" | "facts";

const KEYS: Record<string, GameKey> = {
  Enter: "enter",
  " ": "space",
  Escape: "escape",
  p: "pause",
  m: "sound",
  f: "facts",
};
/** These keys are the tools at the top. Like the tools, they also work over a window. */
const TOOLS: readonly GameKey[] = ["escape", "pause", "sound", "facts"];

/** Listens until you call the function that you get back. */
export function listen(canvas: HTMLCanvasElement, on: InputEvents, active: () => boolean): () => void {
  const root = canvas.parentElement!;
  const off = new AbortController();
  const o = { signal: off.signal };
  /** Where each finger came down. 2 thumbs may tap at the same time. */
  const down = new Map<number, [number, number]>();
  const at = (e: PointerEvent): [number, number] => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!active() || (e.pointerType === "mouse" && e.button !== 0)) return;
    down.set(e.pointerId, at(e));
    canvas.setPointerCapture(e.pointerId);
  }, o);
  canvas.addEventListener("pointerup", (e) => {
    const from = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!from || !active()) return;
    // A hand is never quite still. What counts is the place where it came down.
    const [x, y] = at(e);
    if (Math.hypot(x - from[0], y - from[1]) < 32) on.tap(...from);
  }, o);
  canvas.addEventListener("pointercancel", (e) => down.delete(e.pointerId), o);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = e.target as HTMLElement;
    const inside = root.contains(n);
    // The keys of the page belong to the page: a link or a field outside of the game, or somebody who reads further down.
    // Letters work only while the focus is in the game: a computer that listens to a voice types letters too.
    const letter = e.key.length === 1 && e.key !== " ";
    if (!inside && (letter || n !== document.body || canvas.getBoundingClientRect().bottom < innerHeight / 2)) return;
    if (n.closest?.("input, textarea, select, [contenteditable]")) return;
    // The story has no use for the arrows, but they would scroll it out of the window.
    if (active() && e.key.startsWith("Arrow")) return e.preventDefault();
    const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!k || (!active() && !TOOLS.includes(k))) return;
    // On a button or a link, Enter and Space press that button. The browser does this better than we do.
    if ((k === "enter" || k === "space") && n.closest?.("button, a[href]")) return;
    // Space would scroll the page too.
    e.preventDefault();
    if (!e.repeat) on.key(k);
  }, o);
  return () => off.abort();
}
