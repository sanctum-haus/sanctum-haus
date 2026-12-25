// Fingers, mouse and keys of the raid. A NO comes when the finger comes DOWN, not when it leaves: that is what makes it quick.
export interface TouchEvents {
  /** finger = which one. 2 thumbs may play at the same time, and each one has its own way over the snow. */
  down(x: number, y: number, finger: number): void;
  /** The finger is down and moves. */
  drag(x: number, y: number, finger: number): void;
  up(finger: number): void;
  hover(x: number, y: number): void;
  leave(): void;
  key(k: RaidKey): void;
}
export type RaidKey = "no" | "vote" | "enter" | "left" | "right" | "up" | "down" | "escape" | "pause" | "sound" | "crystal" | "more" | "home" | number;
const KEYS: Record<string, RaidKey> = {
  " ": "no", v: "vote", Enter: "enter", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Escape: "escape", p: "pause", m: "sound", c: "crystal", b: "more", h: "home",
};
/** They work also while the game stands still. */
const TOOLS: readonly RaidKey[] = ["escape", "pause", "sound"];

/** Listens until you call the function that you get back. */
export function touch(canvas: HTMLCanvasElement, on: TouchEvents, active: () => boolean): () => void {
  const root = canvas.parentElement!;
  const off = new AbortController();
  const o = { signal: off.signal };
  const fingers = new Set<number>();
  const at = (e: PointerEvent): [number, number] => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!active() || (e.pointerType === "mouse" && e.button !== 0)) return;
    fingers.add(e.pointerId);
    canvas.setPointerCapture?.(e.pointerId);
    on.down(...at(e), e.pointerId);
  }, o);
  canvas.addEventListener("pointermove", (e) => {
    if (!active()) return;
    if (fingers.has(e.pointerId)) {
      // A quick finger makes few events. The ones between them are here.
      const all = e.getCoalescedEvents?.() ?? [];
      for (const p of all.length ? all : [e]) on.drag(...at(p), e.pointerId);
    } else if (e.pointerType !== "touch") on.hover(...at(e));
  }, o);
  const gone = (e: PointerEvent) => {
    if (fingers.delete(e.pointerId)) on.up(e.pointerId);
  };
  canvas.addEventListener("pointerup", gone, o);
  canvas.addEventListener("pointercancel", gone, o);
  canvas.addEventListener("pointerleave", (e) => e.pointerType !== "touch" && on.leave(), o);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = e.target as HTMLElement;
    const inside = root.contains(n);
    // The keys of the page belong to the page. Letters work only while the focus is in the game: a computer that listens to a voice types letters too.
    const letter = e.key.length === 1 && e.key !== " ";
    // But while somebody plays, nothing else is on the page. So a digit works also when the focus has fallen out of the game.
    const digit = /^[1-9]$/.test(e.key);
    const lost = digit && n === document.body && document.documentElement.classList.contains("in-game");
    if (!inside && !lost && (letter || n !== document.body || canvas.getBoundingClientRect().bottom < innerHeight / 2)) return;
    if (n.closest?.("input, textarea, select, [contenteditable]")) return;
    const k = digit ? Number(e.key) : KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (k === undefined || (!active() && !TOOLS.includes(k))) return;
    // On a button, Enter and Space press that button. The browser does this better than we do.
    if ((k === "enter" || k === "no") && n.closest?.("button, a[href]")) return;
    if (typeof k !== "number") e.preventDefault();
    if (!e.repeat || k === "left" || k === "right" || k === "up" || k === "down") on.key(k);
  }, o);
  return () => off.abort();
}
