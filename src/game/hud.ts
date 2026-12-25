// The tools, the words and the window on top of the 3D picture. Plain HTML, so that a screen reader can read it.
// The first page, the story and the end use it. The raid has its own controls: raid/hud.ts.

interface Button {
  id: string;
  label: string;
  main?: boolean;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type TagLook = "speech" | "shout";
/** The 1 big button. It never moves, only its words change. */
interface Action {
  label: string;
  look: "red" | "teal" | "plain";
  /** A second line in small letters. */
  sub?: string;
  press(): void;
}
interface Card {
  title: string;
  text: string[];
  buttons: Button[];
}
interface ToolWords {
  sound: [turnOn: string, turnOff: string];
  pause: [pause: string, goOn: string];
  skip: string;
  facts: string;
}
export interface Hud {
  /** The time of the game. In a pause nobody calls this, so every line stays where it is. */
  tick(dt: number): void;
  /** Nothing left on the screen, except the tools. */
  reset(): void;
  /** The game is over: no listener of it stays in the page. */
  dispose(): void;
  /** 1 line at the bottom, for so many seconds. A new line replaces the old one. */
  say(text: string, seconds: number): void;
  hush(): void;
  /** Only for the screen reader: nothing on the screen. */
  read(text: string): void;
  action(a: Action | null): void;
  /** 0 to 1. A line at the lower edge of the button: so much of the time is over. */
  actionFill(k: number): void;
  /** Big words over the whole picture. "" takes them away. */
  big(text: string, look?: "bad" | "good", seconds?: number): void;
  /** A bubble over somebody who speaks. A new one takes the place of the oldest one, so there are never more than
   *  2 texts on the screen. */
  tag(id: string, text: string, look: TagLook): void;
  /** The place of its point, in pixels. */
  moveTag(id: string, x: number, y: number): void;
  dropTag(id?: string): void;
  /** 4 corners around a thing. null takes them away. */
  bracket(id: string, box: Box | null, look: "yours" | "enemy"): void;
  /** A small word that goes up and melts. */
  pop(x: number, y: number, text: string): Element;
  /** A window with a question. The answer is the id of a button, or "" when somebody else has closed it. */
  card(c: Card): Promise<string>;
  closeCard(): void;
  readonly open: boolean;
  tools(o: ToolWords, on: { sound(): boolean; pause(): void; skip(): void; facts(): void }): void;
  /** On the first page and on the last card only the pause is there. */
  onlyPause(yes: boolean): void;
  setTool(name: "sound" | "pause", active: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

/** 1 line and 1 bubble, or 2 bubbles. Nobody reads 3 things at the same time. */
const TEXTS = 2;
/** The thumb layout. The same rule stands in hud.css, title.css and Game.astro. A phone on its side gets the layout of a laptop. */
export const UPRIGHT = "(max-width: 620px), (max-aspect-ratio: 1/1)";
/** A text that somebody has to read. 1 or 2 words do not count. */
const long = (text: string): boolean => text.trim().split(/\s+/).length > 2;
const between = (low: number, x: number, high: number): number => Math.max(low, Math.min(high, x));

const ICONS = {
  soundOff: "M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6",
  soundOn: "M4 9v6h4l5 4V5L8 9H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12",
  pause: "M8 5v14M16 5v14",
  play: "M8 5l11 7-11 7z",
};
function icon(d: string): SVGSVGElement {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  p.setAttribute("fill", "none");
  p.setAttribute("stroke", "currentColor");
  p.setAttribute("stroke-width", "2");
  p.setAttribute("stroke-linecap", "round");
  p.setAttribute("stroke-linejoin", "round");
  s.append(p);
  return s;
}

/** calm = less movement. */
export function createHud(root: HTMLElement, calm: boolean): Hud {
  root.classList.toggle("calm", calm);
  // When a button goes away, the focus comes to the game itself. So the keys always work.
  root.tabIndex = -1;
  /** Takes the listeners of the page away, when the game is over. */
  const gone = new AbortController();
  const { signal } = gone;
  const top = el("div", "g-top");
  const toolbar = el("div", "g-tools");
  top.append(toolbar);
  const tags = el("div", "g-tags");
  tags.setAttribute("aria-hidden", "true");
  const sayBox = el("div", "g-say");
  const sayText = el("p");
  sayBox.append(sayText);
  // Screen readers get the same lines, calmly, each 1 time.
  const reader = el("div");
  reader.setAttribute("aria-live", "polite");
  reader.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
  // The button and the line of text share 1 place, so they never cover each other.
  const dock = el("div", "g-dock");
  const act = el("button", "g-act");
  act.type = "button";
  act.setAttribute("aria-keyshortcuts", "Space");
  act.hidden = true;
  // It keeps the place of the button while there is none.
  const acts = el("div", "g-acts");
  acts.append(act);
  dock.append(sayBox, acts);
  const bigBox = el("div", "g-big");
  bigBox.setAttribute("aria-hidden", "true");
  // This is also the way of the Tab key: the tools, then the button.
  root.append(tags, top, dock, bigBox, reader);
  const home = () => root.focus({ preventScroll: true });
  /** Call it before something goes away. */
  const leave = (n: HTMLElement) => {
    if (n.contains(document.activeElement)) home();
  };
  // The mouse does not take the focus along. So Enter still presses what glows, not what he clicked before.
  for (const n of [dock, toolbar]) n.addEventListener("mousedown", (e) => e.preventDefault());
  // A key that stays down presses 1 time.
  root.addEventListener("keydown", (e) => {
    if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
  }, { signal });

  let action: Action | null = null;
  /** What the button said when the finger came down. It may say something else when the finger goes up. */
  let meant = "";
  act.addEventListener("pointerdown", () => void (meant = action?.label ?? ""));
  act.addEventListener("click", (e) => {
    // detail 0 = a key or a screen reader.
    if (action && (!e.detail || meant === action.label)) action.press();
  });

  /** The texts over somebody's head, the oldest one first, with their size and their place. */
  const bubbles = new Map<string, { node: HTMLElement; half: number; high: number; x: number; y: number }>();
  const corners = new Map<string, HTMLElement>();
  const tool = new Map<string, HTMLButtonElement>();
  let names: ToolWords | null = null;
  // Everything that goes away by itself: a name, the seconds that are left, and what happens then.
  const timers = new Map<string, { left: number; then: () => void }>();
  let popId = 0;
  const later = (id: string, seconds: number, then: () => void) => timers.set(id, { left: seconds, then });
  const talking = () => sayBox.classList.contains("on");
  /** Where a bubble can be: the edges of the picture, and the place that the line and the button need.
   *  Measured only when something changes, not for each bubble. */
  let air = { width: 1, top: 0, low: 700, left: 0, right: 0, dock: 700 };
  const measure = () => {
    const half = Math.max(talking() ? sayBox.offsetWidth : 0, act.hidden ? 0 : acts.offsetWidth) / 2;
    const middle = dock.offsetLeft + dock.offsetWidth / 2;
    air = {
      width: root.clientWidth || 1,
      top: top.offsetHeight,
      low: root.clientHeight || 1,
      left: middle - half,
      right: middle + half,
      dock: dock.offsetTop + (talking() ? 0 : acts.offsetTop),
    };
  };
  const watch = new ResizeObserver(() => measure());
  for (const n of [root, dock]) watch.observe(n);
  /** Makes room for more texts: the oldest bubbles go. Returns how many bubbles may stay. */
  function thin(more: number): number {
    const others = [talking(), long(bigBox.textContent ?? "")].filter(Boolean).length;
    const room = Math.max(0, TEXTS - others);
    const all = [...bubbles.keys()];
    for (const id of all.slice(0, Math.max(0, all.length + more - room))) hud.dropTag(id);
    return room;
  }

  /** The window that is open now. */
  let veil: HTMLElement | null = null;
  let answer: ((id: string) => void) | null = null;
  let before: HTMLElement | null = null;
  /** Tab goes around: the window, then the tools. */
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !veil) return;
    const all = [veil, toolbar].flatMap((n) => [...n.querySelectorAll("button")]).filter((b) => !b.hidden);
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    all[e.shiftKey ? (i > 0 ? i : all.length) - 1 : (i + 1) % all.length]!.focus();
  }, { signal });
  function close(id: string): void {
    if (!veil) return;
    veil.remove();
    veil = null;
    dock.inert = false;
    before?.focus?.({ preventScroll: true });
    if (document.activeElement !== before || before === document.body) home();
    answer?.(id);
  }

  const hud: Hud = {
    tick(dt) {
      for (const [id, x] of [...timers]) {
        // Somebody who came before it in this round may have ended it.
        if (timers.get(id) !== x || (x.left -= dt) > 0) continue;
        timers.delete(id);
        x.then();
      }
    },
    reset() {
      timers.clear();
      hud.closeCard();
      hud.action(null);
      hud.dropTag();
      hud.hush();
      bigBox.replaceChildren();
    },
    dispose() {
      gone.abort();
      watch.disconnect();
    },
    say(text, seconds) {
      sayBox.classList.add("on");
      sayText.textContent = text;
      hud.read(text);
      thin(0);
      measure();
      later("say", seconds, hud.hush);
    },
    hush() {
      timers.delete("say");
      sayBox.classList.remove("on");
      measure();
    },
    read(text) {
      if (!text || reader.lastElementChild?.textContent === text) return;
      reader.append(el("p", "", text));
      if (reader.childElementCount > 3) reader.firstElementChild!.remove();
    },
    action(a) {
      const same = action && a && action.label === a.label && action.look === a.look;
      if (!a) leave(act);
      action = a;
      act.hidden = !a;
      measure();
      if (!a) return;
      act.className = `g-act ${a.look}`;
      act.style.setProperty("--fill", "0");
      act.replaceChildren(el("span", "", a.label), ...(a.sub ? [el("small", "", a.sub)] : []));
      if (!same && !calm) act.animate([{ transform: "scale(0.9)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
    },
    actionFill(k) {
      act.style.setProperty("--fill", k.toFixed(3));
    },
    big(text, look = "good", seconds = 2.2) {
      timers.delete("big");
      timers.delete("bye");
      bigBox.replaceChildren();
      if (!text) return;
      const b = el("div", `g-word ${look}`);
      b.append(el("b", "", text));
      bigBox.append(b);
      hud.read(text);
      thin(0);
      later("big", seconds, () => {
        b.classList.add("bye");
        later("bye", 0.4, () => b.remove());
      });
    },
    tag(id, text, look) {
      let node = bubbles.get(id)?.node;
      if (node?.textContent !== text) {
        bubbles.delete(id);
        // 4 people with the same question look like a mistake.
        for (const [k, b] of [...bubbles]) if (b.node.textContent === text) hud.dropTag(k);
        if (!thin(1)) return node?.remove();
      }
      if (!node) {
        node = el("div");
        // Out of the picture, until somebody says where it belongs.
        node.style.transform = "translate(-999px, 0)";
        tags.append(node);
      }
      node.className = `g-tag ${look}`;
      node.textContent = text;
      bubbles.set(id, { node, half: node.offsetWidth / 2, high: node.offsetHeight, x: -999, y: -999 });
    },
    moveTag(id, x, y) {
      const b = bubbles.get(id);
      if (!b) return;
      // A bubble never leaves the picture, and it never lies on the line or on the button: nobody can read half a joke.
      x = between(b.half + 8, x, air.width - b.half - 8);
      const over = x + b.half > air.left && x - b.half < air.right;
      const top = air.top + b.high + 14;
      y = between(top, y, (over ? air.dock : air.low) - 6);
      // 2 bubbles beside each other: the newer one goes up.
      for (const [k, o] of bubbles) {
        if (k === id) break;
        if (Math.abs(o.x - x) > o.half + b.half + 6 || y < o.y - o.high - 14 || y - b.high - 14 > o.y) continue;
        y = o.y - o.high - 16;
        if (y < top) y = o.y + b.high + 20;
      }
      b.x = x;
      b.y = y;
      b.node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    },
    dropTag(id) {
      if (id === undefined) {
        bubbles.clear();
        corners.clear();
        tags.replaceChildren();
        return;
      }
      bubbles.get(id)?.node.remove();
      bubbles.delete(id);
    },
    bracket(id, box, look) {
      let b = corners.get(id);
      if (!box) {
        b?.remove();
        corners.delete(id);
        return;
      }
      if (!b) {
        b = el("div");
        b.append(el("i"), el("i"), el("i"), el("i"));
        corners.set(id, b);
        tags.append(b);
      }
      b.className = `g-corners ${look}`;
      b.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
      b.style.width = `${Math.round(box.w)}px`;
      b.style.height = `${Math.round(box.h)}px`;
    },
    pop(x, y, text) {
      // Not behind the line and not behind the button.
      if (x > air.left && x < air.right) y = Math.min(y, air.dock - 16);
      const p = el("div", "g-pop", text);
      // Not with transform: the animation scales, and it would move the word too.
      p.style.left = `${x.toFixed(0)}px`;
      p.style.top = `${y.toFixed(0)}px`;
      tags.append(p);
      later(`pop${popId++}`, 1.35, () => p.remove());
      return p;
    },
    card(c) {
      hud.closeCard();
      return new Promise((resolve) => {
        const box = el("div", "g-card");
        // Not "modal": the tools above the window are still there, also for a screen reader.
        box.setAttribute("role", "dialog");
        const title = el("h2", "", c.title);
        title.id = "g-card-title";
        box.setAttribute("aria-labelledby", title.id);
        const text = el("div");
        text.id = "g-card-text";
        text.append(...c.text.map((x) => el("p", "", x)));
        box.setAttribute("aria-describedby", text.id);
        const row = el("div", "g-row");
        for (const b of c.buttons) {
          const n = el("button", `g-btn${b.main ? " main" : ""}`, b.label);
          n.type = "button";
          n.addEventListener("click", () => close(b.id));
          row.append(n);
        }
        box.append(title, text, row);
        before = document.activeElement as HTMLElement | null;
        answer = resolve;
        veil = el("div", "g-veil");
        veil.append(box);
        root.append(veil);
        row.querySelector<HTMLElement>(".main")?.focus({ preventScroll: true });
        // Behind a window nothing can be pressed. Only the tools stay.
        dock.inert = true;
      });
    },
    closeCard: () => close(""),
    get open() {
      return !!veil;
    },
    tools(o, on) {
      names = o;
      const make = (name: "sound" | "pause", key: string, click: () => void) => {
        const b = el("button");
        b.type = "button";
        b.setAttribute("aria-keyshortcuts", key);
        b.addEventListener("click", click);
        tool.set(name, b);
        hud.setTool(name, false);
        return b;
      };
      const skip = el("button", "", o.skip);
      skip.type = "button";
      skip.addEventListener("click", on.skip);
      const facts = el("button", "", o.facts);
      facts.type = "button";
      facts.setAttribute("aria-keyshortcuts", "F");
      facts.addEventListener("click", on.facts);
      toolbar.replaceChildren(make("sound", "M", () => hud.setTool("sound", on.sound())), make("pause", "P", on.pause), skip, facts);
    },
    onlyPause(yes) {
      for (const b of toolbar.children as HTMLCollectionOf<HTMLElement>) {
        const goes = yes && b !== tool.get("pause");
        if (goes) leave(b);
        b.hidden = goes;
      }
    },
    setTool(name, active) {
      const b = tool.get(name);
      if (!b || !names) return;
      const label = names[name][active ? 1 : 0];
      b.replaceChildren(icon(name === "sound" ? (active ? ICONS.soundOn : ICONS.soundOff) : active ? ICONS.play : ICONS.pause));
      b.setAttribute("aria-label", label);
      b.title = label;
    },
  };
  return hud;
}
