// The buttons and the words of the raid. It is a page over the picture: real buttons, so keys and screen readers work.
// draw() runs with each picture. It writes to the page only what has changed, it moves things only with transform and
// opacity, and it never asks the page for a size: that happens 1 time after each new size of the window.
import { SEATS } from "../numbers";
import type { Insets } from "../stage";
import { badge, isName } from "./callsign";
import { BOSS, BREAK, CARDS, CAT, CHAIR, COMBO, DOORSTEP, HIDER, MORE, SAVE, SPOTTED, WAVES_PER_NIGHT } from "./data";
import { FIRE, ROOF, sign, sticker, type SignId } from "./glyphs";
import { cheers, hides, leadWord, noVote, passes, voice } from "./hud-plan";
import type { HudEvents, HudState, RaidHud, Refused, Rival, Speak } from "./parts";
import { comma, whole } from "./print";
import { cable, type Raid } from "./sim";
import { DT, THINGS, TICKS, type CardId, type News, type SeatId } from "./types";

interface Spot {
  x: number;
  y: number;
}
type Look = "teal" | "red" | "gold" | "dawn" | "wave";
type Name = keyof HTMLElementTagNameMap;

/** So many points may jump out of beaten foes at the same time. */
const POPS = 8;
/** How big they are, in pixels: the same numbers stand in raid.css. */
const SIZES = [17, 23, 32, 44, 76] as const;
/** Seconds after the pig is his: when its first coins arrive at the score, how long they rain, and how long no big word lies over the pig. */
const PIG = { first: 1.35, rain: 1.5, free: 2 } as const;
/** So many crystals and things may fly at the same time. */
const FLIES = 8;
/** Seconds. A sentence stays so long, whatever comes after it. */
const READ = { least: 2, start: 1.3, letter: 0.05, calm: 1.4, brief: 1.6 } as const;
/** The same for a big word: a second line has a rule in it, so each of its letters gets more time. */
const BIG = { start: 1.4, title: 0.028, both: 0.04 } as const;
/** Seconds between the last foe and the 3 cards, and until a finger that still fights can press one. */
const LAY = { after: 0.75, dawn: 5, guard: 0.45 } as const;
/** Seconds after a sunrise: so long the buttons are away, and so long a finger that still fights does not end it. */
const SUN = { free: 4, guard: 1.2 } as const;
/** Seconds between 2 sums for somebody who listens. */
const SUM = 5;
/** Bumps of the same number do not lie on top of each other. */
const GAP = 0.1;
/** What a card is about. It gives the color behind its picture. */
const KIN: Record<CardId, "voice" | "council" | "haus" | "money" | "gift"> = {
  loud: "voice", wide: "voice", breath: "voice", echo: "voice", streak: "voice", quorum: "council", table: "council", coffee: "council", memory: "council",
  snow: "haus", locks: "haus", gnomes: "haus", cat: "haus", garden: "money", sled: "money", tips: "money", interest: "money", early: "money", adblock: "gift", print: "gift", doctor: "gift",
};
const MOST = Object.fromEntries(CARDS.map((c) => [c.id, c.most])) as Record<CardId, number>;
/** The true sentence that fits to a wave. The others take the next one that nobody has read yet. */
const TRUE = { byWave: ["harvest", "trial", "terms", "cloud"], order: ["council", "cat", "harvest", "trial", "jar", "outage", "cloud", "terms"] } as const;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

function el<K extends Name>(tag: K, name: string, into?: Element | null, inside = ""): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = name;
  if (inside) n.innerHTML = inside;
  into?.append(n);
  return n;
}
/** These 4 write only when the value is not the last one. */
function text(n: Element): (v: string | number) => void {
  let was: string | number | null = null;
  return (v) => {
    if (v !== was) n.textContent = String((was = v));
  };
}
function flag(n: Element, name: string): (yes: boolean) => void {
  let was = false;
  return (yes) => {
    if (yes !== was) n.classList.toggle(name, (was = yes));
  };
}
function mark(n: HTMLElement | SVGElement, name: string): (v: string | number) => void {
  let was: string | number | null = null;
  return (v) => {
    if (v !== was) n.dataset[name] = String((was = v));
  };
}
/** k = 0 to 1 becomes a transform. In so many steps, that the eye sees no steps. */
function slide(n: HTMLElement | SVGElement, make: (k: number) => string, steps = 120): (k: number) => void {
  let was = -1;
  return (k) => {
    const v = Math.round(clamp(k, 0, 1) * steps);
    if (v !== was) n.style.transform = make((was = v) / steps);
  };
}
const wide = (k: number): string => `scaleX(${k.toFixed(3)})`;

/** 1 place for short sentences. Each one stays long enough to read it; only the newest one waits. */
function line(n: HTMLElement, calm: boolean, tell: (text: string) => void) {
  let age = 0;
  let left = 0;
  let next: [string, string, number] | null = null;
  const put = (words: string, look: string, seconds: number): void => {
    n.textContent = words;
    n.dataset.look = look;
    n.classList.add("r-on");
    age = 0;
    left = seconds;
    tell(words);
    if (!calm) n.animate([{ transform: "translateY(10px) scale(.94)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 170, easing: "ease-out" });
  };
  return {
    show(words: string, look = "", seconds = 0): void {
      const long = Math.max(READ.least, seconds, READ.start + words.length * READ.letter) * (calm ? READ.calm : 1);
      if (left > 0 && age < READ.least && n.textContent !== words) next = [words, look, long];
      else put(words, look, long);
    },
    tick(dt: number): void {
      if (left <= 0) return;
      age += dt;
      left -= dt;
      if (next && age >= READ.least) {
        put(...next);
        next = null;
      } else if (left <= 0) n.classList.remove("r-on");
    },
    clear(): void {
      left = 0;
      next = null;
      n.classList.remove("r-on");
    },
  };
}

const HTML = `
<i class="r-free"></i>
<i class="r-edge"></i>
<div class="r-all">
  <i class="r-panel"></i>
  <div class="r-head">
    <div class="r-score"><b class="r-points">0</b>
      <div class="r-mult" data-heat="0"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/><circle class="r-hold" cx="32" cy="32" r="27" pathLength="100"/></svg><b>x1</b></div>
      <span class="r-row"></span>
    </div>
    <div class="r-race"><p class="r-next">${sign("flag")}<span></span></p><span class="r-far"></span><div class="r-gap"><i></i></div></div>
    <div class="r-pig r-off" role="img">${sign("pig")}<b>0</b></div>
  </div>
  <div class="r-haus" role="img">${ROOF}<div class="r-rooms"></div></div>
  <p class="r-alert"></p>
  <div class="r-wave">${FIRE}<p class="r-kick"></p><p class="r-title"></p><div class="r-night"></div><span class="r-left"></span></div>
  <div class="r-boss r-off"><b><span></span><em></em></b><div class="r-hp"><i class="r-lag"></i><i class="r-life"></i></div><div class="r-plugs">${`<i>${sign("plug")}</i>`.repeat(BOSS.cloud.plugs)}</div></div>
  <div class="r-guide r-off" aria-hidden="true"><b></b><p></p></div>
  <div class="r-tools"></div>
  <div class="r-purse" title="">${sign("crystal")}<b>0</b><i class="r-diff"></i></div>
  <div class="r-deck" role="group"></div>
  <div class="r-info"><b><span></span><i></i></b><p></p><small></small></div>
  <div class="r-low"><div class="r-pass r-off" aria-hidden="true"><div><span class="r-them"></span><span class="r-me">${sign("hand")}</span></div><p></p></div><p class="r-say"></p><div class="r-breath"><span></span><div></div></div></div>
  <div class="r-pops" aria-hidden="true"></div>
  <div class="r-chase r-off" aria-hidden="true"><b></b><i></i></div>
  <svg class="r-ring r-off" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/><circle class="r-hold" cx="32" cy="32" r="27" pathLength="100"/></svg>
  <div class="r-banner r-off" aria-hidden="true"><div><span class="r-kick"></span><b></b><p></p></div></div>
  <div class="r-last r-off" aria-hidden="true"><span></span><b></b></div>
  <div class="r-pick r-off" role="group" tabindex="-1"><div class="r-sheet">
    <header><p class="r-sum"><span></span><b></b><i></i></p><p class="r-split"></p><h2></h2><p class="r-then"><b></b> <span></span></p></header>
    <div class="r-offer"></div>
    <p class="r-true"><b></b><span></span></p>
  </div></div>
</div>
<div class="r-pause r-off" role="dialog" aria-modal="true"><div class="r-sheet"><h2></h2><p class="r-text"></p><p class="r-twist"><b></b> <span></span></p><p class="r-twist"><b></b> <span></span></p><div class="r-buttons"></div><dl></dl></div></div>
<p class="r-live" role="status" aria-live="polite"></p>
<p class="r-live r-cry" role="alert"></p>`;

export function createHud(root: HTMLElement, w: Speak, on: HudEvents, o: { calm: boolean; icon(seat: SeatId): HTMLCanvasElement; rival?(score: number): Rival | null }): RaidHud {
  const { calm } = o;
  const ahead = o.rival ?? (() => null);
  const hud = el("div", `r-hud${calm ? " r-calm" : ""}`, null, HTML);
  const q = <T extends Element = HTMLElement>(s: string, from: Element = hud): T => from.querySelector<T>(s)!;
  const say = w;
  const live = q(".r-live");
  const { tell, ...ear } = voice((words) => void (live.textContent = words));
  /** This one breaks into every other sentence. Only for the last seconds. */
  const crier = q(".r-cry");
  const cry = (words: string): void => void (crier.textContent = words);
  /** A short movement, 1 time. Nobody who wants calm sees it. */
  const play = (n: Element, keys: Keyframe[], ms: number, more: KeyframeAnimationOptions = {}): Animation | null => (calm ? null : n.animate(keys, { duration: ms, easing: "cubic-bezier(.2,.9,.3,1)", ...more }));
  const bump = (n: Element, k: number, ms = 240): void => void play(n, [{ transform: `scale(${k})` }, { transform: "scale(1)" }], ms);
  const shake = (n: Element, px = 7): void => void play(n, [0, -1, 1, -0.7, 0.7, -0.3, 0].map((k) => ({ transform: `translateX(${k * px}px)` })), 340, { easing: "linear" });

  /** After a click with a mouse or a finger, Space is a NO again and not the same button once more. */
  const back = (e: MouseEvent): void => {
    if (e.detail > 0) root.focus({ preventScroll: true });
  };
  const button = (name: string, into: Element | null, f: () => void, inside = ""): HTMLButtonElement => {
    const b = el("button", name, into, inside);
    b.type = "button";
    b.addEventListener("click", (e) => {
      f();
      back(e);
    });
    return b;
  };
  /** This one works when the finger comes down, not when it leaves. */
  const quick = (name: string, into: Element | null, f: () => void, inside = ""): HTMLButtonElement => {
    let at = -Infinity;
    const b = el("button", name, into, inside);
    b.type = "button";
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      at = e.timeStamp;
      f();
    });
    b.addEventListener("click", (e) => {
      if (e.timeStamp - at > 1200) f();
      at = -Infinity;
      back(e);
    });
    return b;
  };
  /** Nobody may stand on a button that is no longer there: the keys of the game would be dead. */
  const free = (n: Element): void => {
    if (n.contains(document.activeElement)) root.focus({ preventScroll: true });
  };

  /** The raid of the last picture. */
  let g: Raid | null = null;
  let rival: Rival | null = null;
  /** The server has answered. */
  let online = false;
  let shut = false;
  let now = 0;

  // ---------------------------------------------------------------- where things are. Only a new size asks for it.
  const spots = { purse: { x: 0, y: 0 } as Spot, rooms: [] as Spot[], cards: new Map<Element, number>(), head: { right: 0, bottom: 0 }, size: { w: 1, h: 1 } };
  let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  function measure(): void {
    const box = hud.getBoundingClientRect();
    if (!box.width) return;
    const middle = (n: Element): Spot => {
      const b = n.getBoundingClientRect();
      return { x: b.left - box.left + b.width / 2, y: b.top - box.top + b.height / 2 };
    };
    spots.size = { w: box.width, h: box.height };
    spots.purse = middle(q(".r-purse > svg"));
    spots.rooms = rooms.map((r) => middle(r.node));
    for (const n of deck.children) spots.cards.set(n, middle(n).y);
    const head = q(".r-head").getBoundingClientRect();
    spots.head = { right: head.right - box.left, bottom: head.bottom - box.top };
    const f = q(".r-free").getBoundingClientRect();
    insets = { top: f.top - box.top, right: box.right - f.right, bottom: box.bottom - f.bottom, left: f.left - box.left };
  }

  // ---------------------------------------------------------------- the score, the combo, the race
  const points = q(".r-points");
  const putPoints = text(points);
  const longPoints = mark(points, "long");
  const mult = q(".r-mult");
  const multText = text(q("b", mult));
  const heat = mark(mult, "heat");
  const hold = q<SVGElement>(".r-hold", mult);
  const inRow = text(q(".r-row"));
  const race = q(".r-race");
  const nextText = text(q(".r-next span"));
  const nextLong = mark(race, "long");
  const dared = flag(race, "r-dared");
  const farText = text(q(".r-far"));
  const gap = slide(q(".r-gap i"), wide);
  const won = flag(race, "r-won");
  const talks = flag(race, "r-talks");
  const paced = flag(race, "r-quick");
  const alone = flag(race, "r-alone");
  /** air: points that are still coins between the pig and the score. */
  const score = { shown: 0, goal: 0, bumped: 0, hold: -1, from: 0, party: 0, best: false, air: 0, age: 0 };

  function drawScore(g: Raid, s: HudState, dt: number): void {
    if (score.air) {
      score.age += dt;
      if (score.age > PIG.first + PIG.rain) score.air = 0;
    }
    const have = g.score - Math.round(score.air * (1 - clamp((score.age - PIG.first) / PIG.rain, 0, 1)));
    const d = have - score.shown;
    if (have !== score.goal) {
      const more = have - score.goal;
      score.goal = have;
      if (now - score.bumped > GAP) {
        score.bumped = now;
        if (more < 0) shake(points);
        else bump(points, 1.05 + Math.min(0.2, more / 6000), 220);
      }
    }
    // It runs fast, and the last points do not crawl.
    score.shown = Math.abs(d) < 3 ? have : score.shown + d * (1 - Math.exp(-dt * 10));
    const n = Math.round(score.shown);
    putPoints(comma(n));
    longPoints(n < 10000 ? 0 : n < 100000 ? 1 : n < 1000000 ? 2 : 3);

    const m = g.mult;
    multText(`x${m}`);
    heat(g.combo ? COMBO.steps.reduce((k, [from], i) => (g.combo >= from ? i + 1 : k), 0) : 0);
    inRow(g.combo > 2 ? say("hud.combo_text", { n: g.combo }) : "");
    const k = g.combo ? Math.round((g.comboWait / Math.round((COMBO.wait + g.has("streak")) * TICKS)) * 60) / 60 : 0;
    if (k !== score.hold) hold.style.strokeDashoffset = String(100 - (score.hold = k) * 100);
    drawRace(g, s, dt);
  }
  const nameOf = (r: Rival): string => (r.name === w("name.you") ? say("hud.next_you").replace(/^.*?:\s*/, "") : whole(r.name));
  const title = (r: Rival): string => (r.name === w("name.you") ? say("hud.next_you") : w(r.rank ? "hud.next_rank" : "hud.next", { name: whole(r.name) }));
  function drawRace(g: Raid, s: HudState, dt: number): void {
    const was = rival;
    if (was?.name !== s.rival?.name || was?.score !== s.rival?.score) {
      rival = s.rival;
      dared(!!rival?.dare);
      score.from = was ? Math.min(was.score, g.score) : g.score;
    }
    // Somebody whose best run is nowhere in this race still wants to know.
    if (!score.best && s.best > 0 && score.goal > s.best && rival?.name !== w("name.you")) {
      score.best = true;
      if (score.party <= 0) {
        tell(say("hud.pass_you"));
        party.begin(say("hud.pass_you"));
      }
    }
    if (score.party > 0) {
      score.party -= dt;
      if (score.party <= 0) party.end();
      else if (party.talks) return;
    }
    alone(!rival);
    if (!rival) {
      nextText(g.score > 0 && score.from > 0 ? w(leadWord(s.live, s.shut)) : w("hud.first"));
      farText("");
      return;
    }
    const words = title(rival);
    nextText(words);
    nextLong(words.length > 19 ? 1 : 0);
    const far = Math.max(0, rival.score - score.shown);
    // So many points more than the other one had after the same wave. A big red number would say "hopeless" to somebody who is quicker than he was.
    const lead = (g.splits.at(-1) ?? 0) - (rival.splits[g.splits.length - 1] ?? Infinity);
    const fast = far > g.score && lead > 0;
    paced(fast);
    farText(fast ? w("hud.pace", { n: comma(lead) }) : `-${comma(far)}`);
    gap((score.shown - score.from) / Math.max(1, rival.score - score.from));
  }
  function passed(was: Rival, next: Rival | null): void {
    const you = was.name === w("name.you");
    score.best ||= you;
    const words = w(cheers(was, next, you, online, shut), { name: whole(was.name) });
    tell(words);
    // The band says whom he has passed. So the panel names the next one, while he still feels the joy.
    party.begin(overtake(was, words) ? "" : words);
    // The friend is the reason why he plays. Nobody else gets the big words for this.
    if (was.dare) shout(w("hud.beat_friend", { name: whole(was.name) }), w("hud.beat_friend_text"), "gold", "", 2.6, false, true);
  }

  /** 2 faces on 1 line change their places. The eye is down there, at the crystals and the vote, and not at the score. */
  const pass = q(".r-pass");
  const passOff = flag(pass, "r-off");
  const them = q(".r-them", pass);
  const me = q(".r-me", pass);
  let passLeft = 0;
  passOff(true);
  /** false = there is no place for it now. */
  function overtake(was: Rival, words: string): boolean {
    // Nothing lies over the sun, and nothing beside the cards.
    if (sun.on || table.open) return false;
    // A rank has no face. And your own best run looks like you, only paler.
    const face = isName(was.name) || was.name.startsWith("BOT ");
    them.replaceChildren();
    if (face) them.append(badge(was.name));
    else them.innerHTML = sign(was.rank ? "flag" : "hand");
    them.dataset.look = face ? "face" : was.rank ? "rank" : "ghost";
    q("p", pass).textContent = words;
    passLeft = READ.least * (calm ? READ.calm : 1);
    passOff(false);
    play(pass, [{ transform: "translateX(-60px)", opacity: 0 }, { transform: "none", opacity: 1 }], 200);
    const way = q("div", pass).clientWidth - me.clientWidth;
    play(me, [{ transform: `translateX(${-way}px)` }, { transform: `translateX(${-way}px)`, offset: 0.25 }, { transform: `translate(${-way / 2}px,-14px) scale(1.18)`, offset: 0.6 }, { transform: "translateX(5px) scale(1.12)", offset: 0.88 }, { transform: "none" }], 760);
    play(them, [{ transform: `translateX(${way}px)` }, { transform: `translateX(${way}px)`, offset: 0.3 }, { transform: `translate(${way / 2}px,7px) scale(.82)`, offset: 0.62 }, { transform: "none" }], 760);
    return true;
  }
  function drawPass(dt: number): void {
    if (passLeft > 0 && (passLeft -= dt) <= 0) passOff(true);
  }
  /** The panel turns golden. Without words it goes on with its work, and names the next one. */
  const party = {
    talks: false,
    begin(words: string): void {
      score.party = READ.least;
      talks((party.talks = !!words));
      won(true);
      if (words) {
        nextText(words);
        farText("");
        alone(false);
      }
      play(race, [{ transform: "scale(1.22)" }, { transform: "scale(.97)", offset: 0.5 }, { transform: "scale(1)" }], 420);
    },
    end(): void {
      score.party = 0;
      won(false);
      talks((party.talks = false));
    },
  };

  // ---------------------------------------------------------------- the pig: points that are not his yet
  const pig = q(".r-pig");
  const pigOff = flag(pig, "r-off");
  const pigText = text(q("b", pig));
  const pigLong = mark(pig, "long");
  const pigHot = flag(pig, "r-hot");
  const pigFear = flag(pig, "r-fear");
  const pigBroken = flag(pig, "r-broken");
  /** broken: a thing is gone, and the pig with it. Until this wave is over its pieces lie there. */
  const piggy = { shown: 0, goal: 0, bumped: 0, broken: false, told: -1 };
  pigOff(true);
  function drawPig(g: Raid, dt: number): void {
    pigOff(!(g.pig > 0 || g.hot));
    pigHot(g.hot && !piggy.broken);
    pigBroken(piggy.broken);
    // Somebody carries a thing over the street. If he gets away, the pig is gone.
    let out = false;
    if (g.hot && !piggy.broken) for (const t of g.things) out ||= t.at === "out";
    pigFear(out);
    if (g.pig !== piggy.goal) {
      if (g.pig > piggy.goal && now - piggy.bumped > GAP) {
        piggy.bumped = now;
        bump(pig, 1.12, 200);
      }
      piggy.goal = g.pig;
    }
    const d = g.pig - piggy.shown;
    piggy.shown = d < 0 || d < 3 ? g.pig : piggy.shown + d * (1 - Math.exp(-dt * 7));
    pigText(comma(Math.round(piggy.shown)));
    pigLong(piggy.shown < 1_000_000 ? 0 : 1);
    if (g.phase !== "break" || piggy.told === g.pig) return;
    piggy.told = g.pig;
    pig.setAttribute("aria-label", say("hud.pig", { n: comma(g.pig) }));
  }
  /** The middle of something now. Only for things that happen seldom: it asks the page for a size. */
  function middle(n: Element): Spot {
    const box = hud.getBoundingClientRect();
    const b = n.getBoundingClientRect();
    return { x: b.left - box.left + b.width / 2, y: b.top - box.top + b.height / 2 };
  }
  const prize = el("b", "r-prize", q(".r-pops"));
  /** The pig opens: its number jumps out and flies into the score, together with the first coins of the picture. */
  function openPig(n: number): void {
    if (calm) return;
    Object.assign(score, { air: n, age: 0 });
    shouts.wait = PIG.free;
    const from = middle(pig);
    const to = middle(points);
    prize.textContent = `+${comma(n)}`;
    const at = (p: Spot, k: number, opacity: number, offset: number): Keyframe => ({ transform: `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-50%) scale(${k})`, opacity, offset });
    // It stays inside of the picture, also with 7 digits on a small phone.
    const out = { x: Math.max(from.x + 60, 14 + prize.textContent.length * 14), y: from.y + 34 };
    prize.animate([at(from, 0.6, 0, 0), at(out, 1.75, 1, 0.14), at(out, 1.6, 1, 0.2), at(out, 1.6, 1, 0.62), at(to, 0.9, 1, 0.94), at(to, 0.6, 0, 1)], { duration: PIG.first * 1000 + 200, easing: "ease-in-out" }).onfinish = () => bump(points, 1.3, 420);
  }

  // ---------------------------------------------------------------- the 10 things: a haus with 10 windows
  const haus = q(".r-haus");
  const rooms = THINGS.map((id) => {
    const node = el("i", "r-room", q(".r-rooms", haus), sign(id));
    return { node, at: mark(node, "at"), was: "home" as string };
  });
  let safe = -1;
  // 6 of them can come in 1 second. Who listens gets 1 sum instead, see drawSum().
  const alert = line(q(".r-alert"), calm, () => {});
  const thing = (i: number): string => w(`thing.${THINGS[i]}`);
  function drawHaus(g: Raid): void {
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i]!;
      const { at } = g.things[i]!;
      r.at(at);
      if (at === r.was) continue;
      if (at === "home") play(r.node, [{ transform: "scale(1.7)", filter: "brightness(2.4)" }, { transform: "scale(1)", filter: "none" }], 520);
      else if (at === "out") bump(r.node, 1.4, 320);
      else play(r.node, [{ transform: "scale(1.25) rotate(8deg)" }, { transform: "scale(.8)", offset: 0.6 }, { transform: "scale(1)" }], 420);
      r.was = at;
    }
    if (g.home === safe) return;
    safe = g.home;
    haus.setAttribute("aria-label", w("thing.count", { n: safe }));
  }
  const sum = { out: 0, home: THINGS.length as number, wait: 0 };
  /** For somebody who listens: 1 sentence in 5 seconds, and only when something is not as it was. */
  function drawSum(g: Raid, dt: number): void {
    if ((sum.wait -= dt) > 0 || g.phase !== "wave") return;
    const { home } = g;
    let out = 0;
    for (const t of g.things) if (t.at === "out") out++;
    if (out === sum.out && home === sum.home) return;
    const less = home < sum.home;
    Object.assign(sum, { out, home, wait: SUM });
    tell(w("thing.sum", { out, home }), less ? "loss" : "news");
  }

  // ---------------------------------------------------------------- the wave and its boss
  const wave = q(".r-wave");
  const kick = text(q(".r-kick", wave));
  const name = q(".r-title", wave);
  const nameText = text(name);
  const nameLong = mark(name, "long");
  const left = text(q(".r-left", wave));
  const pips = Array.from({ length: WAVES_PER_NIGHT }, (_, i) => {
    const n = el("i", i === 4 || i === 9 ? "r-big" : "", q(".r-night", wave));
    return mark(n, "is");
  });
  q(".r-night", wave).insertAdjacentHTML("beforeend", sign("sun"));
  let coming = { wave: 0, title: "" };
  const boss = q(".r-boss");
  const bossOff = flag(boss, "r-off");
  const bossOpen = flag(boss, "r-open");
  const bossName = text(q("b span", boss));
  const bossWorth = text(q("b em", boss));
  const bossKind = mark(boss, "kind");
  /** He starts again: nothing hurts him. */
  const bossCold = flag(boss, "r-cold");
  /** Only your own NO, or a vote, can do the next step. */
  const bossYours = flag(boss, "r-yours");
  const plugs = [...boss.querySelectorAll<HTMLElement>(".r-plugs i")].map((n) => ({ node: n, is: mark(n, "is") }));
  const waveHot = flag(wave, "r-hot");
  const life = slide(q(".r-life", boss), wide, 400);
  const lag = slide(q(".r-lag", boss), wide, 400);
  let behind = 1;
  bossOff(true);

  function drawWave(g: Raid, dt: number, waits: boolean): void {
    if (coming.wave !== g.wave) {
      coming = { wave: g.wave, title: g.planOf(g.wave).title };
      const at = (g.wave - 1) % WAVES_PER_NIGHT;
      pips.forEach((p, i) => p(i < at ? "done" : i === at ? "now" : "later"));
    }
    const hot = g.hot && g.phase === "wave";
    waveHot(hot);
    kick(hot && !piggy.broken ? w("hud.hot") : g.night > 1 ? `${say("hud.night", { n: g.night })} · ${w("wave.n", { n: g.wave })}` : w("wave.n", { n: g.wave }));
    const words = w(`wave.${coming.title}`);
    nameText(words);
    nameLong(words.length > 16 ? 1 : 0);
    if (g.phase === "wave") left(say("hud.left", { n: g.left }));
    else if (g.phase === "break" && !waits) left(w("hud.coming", { n: Math.ceil(g.pause * DT) }));
    else left("");

    const b = g.boss;
    bossOff(!b || g.empty > 0);
    if (!b) {
      behind = 1;
      return;
    }
    const k = b.hp / b.full;
    if (behind < k) behind = k;
    behind = Math.max(k, behind - dt * (0.05 + (behind - k) * 2.5));
    life(k);
    lag(behind);
    const cold = b.shield > g.tick;
    // At each cable, and at his last point, his strength ends until a NO of yours comes.
    const yours = !cold && b.hp <= cable(b) && (b.open || !b.plugs);
    bossKind(b.kind);
    bossCold(cold);
    bossYours(yours);
    bossOpen(!cold && (b.open || yours));
    bossName(cold ? w("hud.reboot", { n: Math.ceil((b.shield - g.tick) * DT) }) : yours ? w("hud.yours") : b.open ? say("hud.open") : w(`foe.${b.kind}`));
    // Only the last one brings points. So only the last one shows a number.
    bossWorth(yours && b.plugs < 2 ? `+${comma(g.prize(b))}` : "");
    const pulled = BOSS.cloud.plugs - b.plugs;
    plugs.forEach((p, i) => p.is(i < pulled ? "out" : i === pulled && yours ? "now" : "in"));
  }

  // ---------------------------------------------------------------- crystals and breath
  const purse = q(".r-purse");
  purse.title = w("hud.crystals");
  const purseText = text(q("b", purse));
  const diff = q(".r-diff", purse);
  const money = { shown: 0, goal: 0, bumped: 0 };
  function drawPurse(g: Raid, dt: number): void {
    const more = g.purse - money.goal;
    if (more) {
      money.goal = g.purse;
      if (now - money.bumped > GAP) {
        money.bumped = now;
        if (more > 0) bump(purse, 1.09, 200);
        else {
          shake(purse, 5);
          diff.textContent = `-${-more}`;
          play(diff, [{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-4px)", opacity: 1, offset: 0.6 }, { transform: "translateY(-12px)", opacity: 0 }], 900);
        }
      }
    }
    const d = g.purse - money.shown;
    money.shown = Math.abs(d) < 2 ? g.purse : money.shown + d * (1 - Math.exp(-dt * 12));
    purseText(comma(money.shown));
  }

  const breath = q(".r-breath");
  q("span", breath).textContent = w("hud.breath");
  const dots: ((k: number) => void)[] = [];
  const dotBox = q("div", breath);
  const low = flag(breath, "r-dry");
  const breathMost = mark(breath, "most");
  const ring = q<SVGElement>(".r-ring");
  const ringOff = flag(ring, "r-off");
  const ringDry = flag(ring, "r-dry");
  const ringHold = q<SVGElement>(".r-hold", ring);
  ringOff(true);
  const mouse = { x: 0, y: 0, on: false, moved: false, k: -1, dry: -9 };
  function drawBreath(g: Raid): void {
    // A new run has fewer of them than the last one had at its end.
    while (dots.length > g.breathMost) {
      dots.pop();
      dotBox.lastElementChild!.remove();
    }
    while (dots.length < g.breathMost) dots.push(slide(el("i", "", el("span", "", dotBox)), (k) => `scale(${k})`, 6));
    breathMost(g.breathMost);
    for (let i = 0; i < dots.length; i++) dots[i]!(i < g.breathMost ? g.breath - i : 0);
    low(g.breath < 1 && g.phase === "wave");
    // On a laptop the eye is on the arrow of the mouse. So the breath goes with it, as soon as some of it is gone.
    const k = Math.round((g.breath / g.breathMost) * 60) / 60;
    ringOff(!(mouse.on && g.phase === "wave" && k < 1));
    ringDry(g.breath < 1);
    if (!mouse.on) return;
    if (k !== mouse.k) ringHold.style.strokeDashoffset = String(100 - (mouse.k = k) * 100);
    if (!mouse.moved) return;
    mouse.moved = false;
    ring.style.transform = `translate(${mouse.x}px,${mouse.y}px)`;
  }
  function follow(e: PointerEvent): void {
    if (!hud.isConnected) return root.removeEventListener("pointermove", follow);
    mouse.on = e.pointerType === "mouse" && (e.target as Element).tagName === "CANVAS";
    if (!mouse.on) return;
    mouse.x = e.clientX;
    mouse.y = e.clientY - top;
    mouse.moved = true;
  }
  /** The page may have been scrolled. It is read when the pointer comes in, not with each move. */
  let top = 0;
  const enter = (): void => {
    if (!hud.isConnected) return root.removeEventListener("pointerenter", enter);
    top = hud.getBoundingClientRect().top;
  };
  root.addEventListener("pointermove", follow, { passive: true });
  root.addEventListener("pointerenter", enter, { passive: true });

  // ---------------------------------------------------------------- the 7 seats and the backup
  const deck = q(".r-deck");
  /** Under the mouse, or under the keys. */
  let look: SeatId | "jar" | null = null;
  /** Only the mouse lies there. He may have forgotten it. */
  let hovers = false;
  /** He wants a seat, and it does not work. The card says why: it is away, or so many crystals are missing. */
  let short = { seat: null as SeatId | null, left: 0 };
  const watch = (b: HTMLElement, id: SeatId | "jar"): void => {
    const see = (mouse: boolean): void => {
      look = id;
      hovers = mouse;
    };
    b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && see(true));
    b.addEventListener("focus", () => b.matches(":focus-visible") && see(false));
    const away = () => void (look === id && (look = null));
    b.addEventListener("pointerleave", away);
    b.addEventListener("blur", away);
  };
  /** He wants it, and it does not work. The card says why. */
  function refuse(what: Refused): void {
    if (what === "vote") {
      shake(vote, 5);
      return sayLine.show(w(noVote(g?.vote ?? 0, g?.phase === "wave")));
    }
    const node = what === "jar" ? jar : cards.find((c) => c.id === what)!.node;
    shake(node, 5);
    if (what === "jar") return;
    const away = !!g?.isAway(what);
    short = { seat: what, left: READ.least * (away ? 1.6 : 1) };
    if (away) tell(awayText(g!, what));
    else tell(say("hud.short", { n: g ? g.price(what) - g.purse : 0 }), "spare");
  }
  /** Each night has its own excuse. */
  const awayText = (g: Raid, id: SeatId): string => w("seat.away", { name: w(`seat.${id}`), why: w(`away.${1 + (g.seed % 4)}`), n: CHAIR.away });
  const cards = SEATS.map((id, i) => {
    const press = (): void => {
      if (g?.seat(id)) short.seat = null;
      on.card(id);
    };
    /** With the seat in his hand the keys belong to the game: the arrows look for a place, Enter builds. */
    const release = (e: MouseEvent): void => {
      if (e.detail === 0 && g && !g.seat(id) && !g.isAway(id) && g.purse >= g.price(id)) root.focus({ preventScroll: true });
    };
    const b = button("r-card", deck, press, `<span class="r-photo"></span><kbd>${i + 1}</kbd><span class="r-level"><i></i><i></i><i></i><b></b></span><span class="r-ad">${w(`ad.${1 + (i % 3)}`)}</span><span class="r-mum">${sign("hush")}<em></em></span><span class="r-late">${sign("time")}</span><span class="r-half">${w("hud.half")}</span><span class="r-job">${w(`job.${id}`)}</span><span class="r-name">${w(`seat.${id}`)}</span><span class="r-cost">${sign("crystal")}${sign("up")}<em></em></span><i class="r-near"></i>`);
    b.setAttribute("aria-keyshortcuts", String(i + 1));
    b.addEventListener("click", release);
    watch(b, id);
    return {
      id, node: b, photo: false, state: -1, level: mark(b, "level"), gold: text(q(".r-level b", b)), can: flag(b, "r-can"), aimed: flag(b, "r-aimed"), ad: flag(b, "r-has-ad"), mum: flag(b, "r-quiet"), away: flag(b, "r-away"), half: flag(b, "r-chair"),
      cost: text(q(".r-cost em", b)), wait: text(q(".r-mum em", b)), near: slide(q(".r-near", b), wide, 40),
    };
  });
  const jar = button("r-jar", deck, () => on.jar(), `<span class="r-photo">${sticker("jar")}</span><kbd>8</kbd><span class="r-name">${w("hud.jar")}</span><span class="r-cost">${sign("crystal")}<em></em></span><i class="r-near"></i>`);
  jar.setAttribute("aria-keyshortcuts", "8");
  watch(jar, "jar");
  const jarCost = text(q(".r-cost em", jar));
  const jarCan = flag(jar, "r-can");
  const jarHave = flag(jar, "r-have");
  const jarNear = slide(q(".r-near", jar), wide, 40);
  let jarState = -1;

  function drawDeck(g: Raid, s: HudState): void {
    for (const c of cards) {
      const seat = g.seat(c.id);
      const price = g.price(c.id);
      const away = g.isAway(c.id);
      const half = g.chair === c.id && (seat?.level ?? 0) < 3;
      const can = g.purse >= price && !away;
      const quiet = !!seat && seat.stun > 0 && !seat.ad;
      c.level(seat?.level ?? 0);
      c.gold(seat?.gold ? `+${seat.gold}` : "");
      c.can(can);
      c.aimed(s.aim === c.id);
      c.ad(!!seat?.ad);
      c.mum(quiet);
      if (quiet) c.wait(Math.ceil(seat.stun * DT));
      c.away(away);
      c.half(half);
      c.cost(away ? w("wave.n", { n: CHAIR.away }) : price);
      c.near(can || away ? 0 : g.purse / price);
      // The name for somebody who listens. It says everything that the others see.
      const state = (seat?.level ?? 0) * 8 + (can ? 4 : 0) + (seat?.ad ? 2 : 0) + (quiet ? 1 : 0) + (away ? 32 : 0) + price * 100;
      if (state === c.state) continue;
      c.state = state;
      c.node.setAttribute("aria-label", [`${w(`seat.${c.id}`)}.`, seat ? `${seat.gold ? say("hud.golden", { n: seat.gold }) : say("hud.level", { n: seat.level })}.` : w(`seat.${c.id}_text`), away ? awayText(g, c.id) : `${say("hud.price", { n: price })}.`, half ? w("seat.half") : "", seat?.ad ? say("hud.ad") : quiet ? say("hud.hush") : ""].join(" ").trim());
      c.node.setAttribute("aria-disabled", String(!can));
    }
    // Each one that he has needed makes the next one dearer.
    const price = g.jarPrice;
    const can = !g.jar && g.purse >= price;
    jarCost(price);
    jarCan(can);
    jarHave(g.jar);
    jarNear(g.jar || can ? 0 : g.purse / price);
    const state = (g.jar ? 2 : can ? 1 : 0) + price * 4;
    if (state === jarState) return;
    jarState = state;
    jar.setAttribute("aria-label", g.jar ? w("hud.jar_have") : `${w("hud.jar")}. ${w("hud.jar_text")} ${say("hud.price", { n: price })}.`);
    jar.setAttribute("aria-disabled", String(!can));
  }
  /** The photos of the 7 come 1 by 1. All at once would stop the picture for a moment. */
  function takePhoto(): void {
    const c = cards.find((c) => !c.photo);
    if (!c) return;
    c.photo = true;
    const from = o.icon(c.id);
    // The original belongs to everybody. This card needs its own copy.
    const mine = el("canvas", "", q(".r-photo", c.node));
    mine.width = from.width;
    mine.height = from.height;
    const x = mine.getContext("2d");
    if (!x) return;
    x.drawImage(from, 0, 0);
    // Dark coats on a small card: the same light once more, so that everybody sees who it is.
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = 0.55;
    x.drawImage(from, 0, 0);
  }

  // ---------------------------------------------------------------- the lower edge: a sentence, what a seat can do, the breath
  const sayLine = line(q(".r-say"), calm, tell);
  const info = q(".r-info");
  const infoOn = flag(info, "r-on");
  const aiming = flag(hud, "r-aiming");
  const infoLook = mark(info, "look");
  const infoName = text(q("b span", info));
  const infoJob = text(q("b i", info));
  const infoText = text(q("p", info));
  const infoMore = text(q("small", info));
  let infoAt: Element | null = null;
  function drawInfo(g: Raid, s: HudState, dt: number): void {
    if (short.left > 0 && (short.left -= dt) <= 0) short.seat = null;
    // On a small laptop its window would lie over the end of a big word.
    const id = s.aim ?? short.seat ?? (hovers && shouts.now ? null : look);
    aiming(s.aim !== null);
    infoOn(id !== null && g.phase !== "pick" && g.phase !== "over");
    if (!id) return;
    const node = id === "jar" ? jar : cards.find((c) => c.id === id)!.node;
    if (node !== infoAt) {
      infoAt = node;
      info.style.setProperty("--y", `${Math.round(spots.cards.get(node) ?? 0)}px`);
    }
    if (id === "jar") {
      infoLook("");
      infoName(w("hud.jar"));
      infoJob("");
      infoText(w("hud.jar_text"));
      infoMore(g.jar ? w("hud.jar_have") : "");
      return;
    }
    const seat = g.seat(id);
    const miss = g.price(id) - g.purse;
    const away = g.isAway(id);
    infoLook(s.aim ? "teal" : away ? "" : miss > 0 && short.seat === id ? "red" : "");
    infoName(w(`seat.${id}`));
    infoJob(w(`job.${id}`));
    infoText(seat && seat.level > 1 ? w(`seat.${id}_3`) : w(`seat.${id}_text`));
    if (s.aim) infoMore(w(s.keys ? "hud.place_keys" : "hud.place"));
    else if (away) infoMore(awayText(g, id));
    else if (seat?.ad) infoMore(say("hud.ad"));
    else if (short.seat === id && miss > 0) infoMore(say("hud.short", { n: miss }));
    else infoMore(seat ? (seat.level < 3 ? `${say("hud.level", { n: seat.level })}. ${w("hint.up")}` : w("hud.gold")) : g.chair === id ? w("seat.half") : "");
  }

  // ---------------------------------------------------------------- BRING IT, BRING MORE, the vote, the turret
  const lower = q(".r-low");
  const cancel = button("r-cancel r-off", null, () => on.cancel(), `${sticker("turret")}<span><b></b><small></small></span>`);
  lower.insertBefore(cancel, breath);
  const cancelText = text(q("b", cancel));
  const cancelPrice = text(q("small", cancel));
  const cancelOff = flag(cancel, "r-off");
  const cancelStep = mark(cancel, "step");
  /** The calm one and the hot one. They come after the 3 cards, where a finger was a moment ago. So they sleep for the first moment. */
  const bring = el("div", "r-bring r-off");
  const early = { from: 0 };
  const call = quick("r-call", bring, () => void (now >= early.from && on.call()), `<i class="r-fuse"></i><em></em>${sign("play")}<span><b>${w("hud.call")}</b><small></small></span>`);
  call.setAttribute("aria-keyshortcuts", "Enter");
  const more = quick("r-more", bring, () => void (now >= early.from && on.more()), `${FIRE}<span class="r-snout">${sign("pig")}<em>x${MORE.crowd}</em></span><b>${w("hud.bring")}</b><small></small><kbd>B</kbd>`);
  more.setAttribute("aria-keyshortcuts", "b");
  lower.insertBefore(bring, breath);
  const moreText = text(q("small", more));
  const bringOff = flag(bring, "r-off");
  const both = flag(bring, "r-two");
  const callRich = flag(call, "r-rich");
  const callWaits = flag(call, "r-waits");
  const callLong = mark(call, "long");
  const callTime = text(q("em", call));
  const callPoints = text(q("small", call));
  const fuse = slide(q(".r-fuse", call), wide, 300);
  cancelOff(true);
  bringOff(true);
  let pauseFrom: number = BREAK.first;
  /** Whom he passes when he takes the pig. The board is asked again only when a number is new. */
  const taking = { at: "", words: "" };
  function takes(g: Raid): string {
    const at = `${g.pig} ${g.score} ${rival?.name}`;
    if (at === taking.at) return taking.words;
    const { who } = passes(g.score, g.score + g.pig, ahead);
    callLong(who && who.name.length > 12 ? 1 : 0);
    return Object.assign(taking, { at, words: w(who ? "hud.bring_pass" : "hud.bring_pig", { n: comma(g.pig), name: who ? nameOf(who) : "" }) }).words;
  }

  const vote = quick(
    "r-vote", null, () => on.vote(),
    `<span class="r-glass"><i class="r-juice"><svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 7Q12.5 0 25 7T50 7 75 7 100 7 125 7 150 7 175 7 200 7V14H0z"/></svg></i></span>${SEATS.map(() => `<i class="r-voter"></i>`).join("")}<span class="r-word">${sign("hand")}<b>${w("hud.vote_ready")}</b><small>${say("key.vote")}</small></span><kbd>V</kbd>`,
  );
  // The header of the site allows no style inside of HTML. So the places come from here.
  vote.querySelectorAll<HTMLElement>(".r-voter").forEach((n, i) => n.style.setProperty("--i", String(i - 3)));
  vote.setAttribute("aria-keyshortcuts", "v");
  hud.querySelector(".r-all")!.insertBefore(vote, lower);
  const juice = slide(q(".r-juice", vote), (k) => `translateY(${((1 - k) * 100).toFixed(1)}%)`, 100);
  const voteFull = flag(vote, "r-full");
  const voteNow = flag(vote, "r-now");
  const voters = mark(vote, "seats");
  let voteState = -1;
  let filled = 0;

  function drawPress(g: Raid, dt: number, waits: boolean): void {
    const wait = g.phase === "break";
    if (wait === bring.classList.contains("r-off")) {
      bringOff(!wait);
      if (wait) early.from = now + LAY.guard;
      else free(bring);
    }
    if (wait) {
      both(g.canMore);
      // "Take your time": the thieves wait until he says so.
      callWaits(waits);
      const n = Math.round(Math.round(g.pause * DT * BREAK.early * g.wave * (g.has("early") ? 3 : 1)) * g.twist.score);
      callTime(Math.ceil(g.pause * DT));
      callRich(g.pig > 0);
      callPoints(g.pig ? takes(g) : waits ? "" : w("hud.call_points", { n: comma(n) }));
      moreText(w(g.pig ? "hud.bring_again" : "hud.bring_text"));
      fuse((g.pause * DT) / pauseFrom);
    }
    const { rent } = g;
    if (rent.on === cancel.classList.contains("r-off")) {
      cancelOff(!rent.on);
      if (!rent.on) free(cancel);
    }
    if (rent.on) {
      cancelStep(rent.presses);
      cancelText(w(rent.presses === 0 ? "rent.cancel" : rent.presses === 1 ? "rent.sure" : "rent.really"));
      cancelPrice(g.rentPrice ? say("hud.price", { n: g.rentPrice }) : w("rent.label"));
    }
    // It fills like a glass, not like a number.
    filled = Math.abs(g.vote - filled) < 0.004 ? g.vote : filled + (g.vote - filled) * (1 - Math.exp(-dt * 7));
    juice(g.vote >= 1 ? 1 : filled * 0.92);
    voters(g.seats.length);
    const full = g.vote >= 1 && g.seats.length > 0;
    const go = full && g.phase === "wave";
    voteFull(full);
    voteNow(go);
    const state = go ? 101 : Math.floor(g.vote * 10);
    if (state === voteState) return;
    if (go) bump(vote, 1.25, 420);
    voteState = state;
    vote.setAttribute("aria-label", go ? w("hint.vote") : `${w("hud.vote")}: ${state === 101 ? 100 : state * 10}%`);
    vote.setAttribute("aria-disabled", String(!go));
  }

  // ---------------------------------------------------------------- the tools and the pause
  const tools = q(".r-tools");
  const soundButton = button("r-tool", tools, () => on.sound());
  const pauseButton = button("r-tool", tools, () => on.pause(true), sign("pause"));
  pauseButton.setAttribute("aria-label", w("hud.pause"));
  pauseButton.setAttribute("aria-keyshortcuts", "p");
  soundButton.setAttribute("aria-keyshortcuts", "m");
  const pause = q(".r-pause");
  q("h2", pause).textContent = w("hud.pause");
  pause.setAttribute("aria-label", w("hud.pause"));
  q(".r-text", pause).textContent = w("hud.pause_text");
  const big = (id: SignId, words: string, f: () => void, main = false): HTMLButtonElement => {
    const b = button(`r-big-button${main ? " r-main" : ""}`, q(".r-buttons", pause), f, `${sign(id)}<span></span>`);
    q("span", b).textContent = words;
    return b;
  };
  const goOn = big("play", w("hud.back"), () => on.pause(false), true);
  const loud = big("mute", "", () => on.sound());
  big("again", w("hud.restart"), () => on.again());
  let bank = 0;
  const out = big("out", w("hud.leave"), () => (bank ? on.stop() : on.leave()));
  // A switch: the sentence under it says what it does, and the window stays open.
  const slow = button("r-slow", null, () => on.slow(), `<i></i><span><b>${w("hud.slow")}</b><small>${w("hud.slow_text")}</small></span>`);
  slow.setAttribute("role", "switch");
  q(".r-buttons", pause).after(slow);
  let isSlow: boolean | null = null;
  q("dl", pause).innerHTML = (
    [[[say("key.space")], "key.no"], [["1", "7"], "key.seats"], [[say("key.arrows")], "key.place"], [["8"], "key.jar"], [["V"], "key.vote"], [["4"], "key.rent"], [[say("key.enter")], "key.call"], [["C"], "key.crystal"], [["B"], "key.more"], [["P"], "key.pause"], [["H"], "key.home"]] as const
  ).map(([k, words]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join("<s></s>")}</dt><dd>${say(words)}</dd></div>`).join("");
  const all = q(".r-all");
  let paused = false;
  let noisy: boolean | null = null;
  function drawPause(g: Raid, s: HudState): void {
    if (s.sound !== noisy) {
      noisy = s.sound;
      const words = w(noisy ? "hud.sound_off" : "hud.sound_on");
      soundButton.innerHTML = sign(noisy ? "sound" : "mute");
      soundButton.setAttribute("aria-label", words);
      soundButton.title = words;
      loud.innerHTML = `${sign(noisy ? "sound" : "mute")}<span>${words}</span>`;
    }
    if (s.slow !== isSlow) slow.setAttribute("aria-checked", String((isSlow = s.slow)));
    if (s.paused === paused) return;
    paused = s.paused;
    pause.classList.toggle("r-off", !paused);
    all.inert = paused;
    if (paused) {
      // What this button would bring now. In a wave the pig stays with the thieves.
      bank = g.score + (g.phase === "wave" ? 0 : g.pig) + g.homeBonus;
      q("span", out).textContent = bank ? w("hud.stop", { score: comma(bank) }) : w("hud.leave");
      const { title } = g.planOf(g.wave);
      const about = [`twist.${g.twist.id}`, `wave.${title}`];
      pause.querySelectorAll(".r-twist").forEach((n, i) => {
        q("b", n).textContent = w(about[i]!);
        q("span", n).textContent = w(`${about[i]}_text`);
      });
      goOn.focus({ preventScroll: true });
    } else free(pause);
  }
  // Tab stays inside of the window.
  pause.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const list = [...pause.querySelectorAll("button")];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]!.focus();
  });

  // ---------------------------------------------------------------- big words in the middle
  const banner = q(".r-banner");
  const bannerIn = q("div", banner);
  interface Shout {
    title: string;
    sub: string;
    look: Look;
    kick: string;
    long: number;
    must: boolean;
  }
  /** wait: seconds in which something in the picture is more important than a big word. */
  const shouts = { now: null as Shout | null, next: null as Shout | null, age: 0, wait: 0 };
  /** seconds: at least so long. brief: a title that everybody has read before, on the cards. */
  function shout(title: string, sub = "", look: Look = "teal", kick = "", seconds = 0, brief = false, must = false): void {
    const long = brief ? READ.brief : Math.max(READ.least, seconds, BIG.start + (title.length + sub.length) * (sub ? BIG.both : BIG.title));
    const s: Shout = { title, sub, look, kick, long: long * (calm ? READ.calm : 1), must };
    if (shouts.wait > 0 || (shouts.now && shouts.age < stays(shouts.now)) || (must && busy())) {
      if (must || !shouts.next?.must) shouts.next = s;
    } else openShout(s);
  }
  /** So long nothing takes its place. */
  const stays = (s: Shout): number => (s.must ? s.long : READ.least * 0.8);
  /** The words that must be seen wait for the sun, for the cards, and for the last seconds of a haus. */
  const busy = (): boolean => table.open || (sun.on && sun.age < SUN.free && table.wait > 0) || (g !== null && g.empty > 0);
  function openShout(s: Shout): void {
    shouts.now = s;
    shouts.age = 0;
    q(".r-kick", banner).textContent = s.kick;
    q("b", banner).textContent = s.title;
    q("p", banner).textContent = s.sub;
    banner.dataset.look = s.look;
    banner.dataset.long = String(s.title.length > 26 ? 3 : s.title.length > 15 ? 2 : s.title.length > 9 ? 1 : 0);
    // A name does not break. So on a phone the longest one decides how big all of it is.
    banner.dataset.wide = String(s.title.split(" ").some((x) => x.length > 13));
    banner.classList.remove("r-off");
    tell([s.kick, s.title, s.sub].filter(Boolean).join(". "));
    play(bannerIn, [{ transform: "scale(1.9) rotate(-3deg)", opacity: 0 }, { transform: "scale(.96) rotate(.4deg)", opacity: 1, offset: 0.62 }, { transform: "none", opacity: 1 }], 380);
  }
  function drawShout(dt: number): void {
    shouts.wait -= dt;
    const { now, next } = shouts;
    const ready = next && shouts.wait <= 0 && !(next.must && busy());
    if (!now && !ready) return;
    shouts.age += dt;
    if (ready && (!now || shouts.age >= stays(now))) {
      shouts.next = null;
      openShout(next);
    } else if (now && shouts.age >= now.long) hush();
  }
  function hush(): void {
    const { now, next } = shouts;
    // What must be seen, and was not seen long enough, comes again.
    shouts.next = next?.must ? next : now?.must && shouts.age < READ.least ? now : null;
    shouts.now = null;
    shouts.wait = 0;
    banner.classList.add("r-off");
  }

  // ---------------------------------------------------------------- the very first raid: 1 order at a time, at the upper edge
  const guide = q(".r-guide");
  const guideOff = flag(guide, "r-off");
  const guideText = text(q("b", guide));
  const guideMore = text(q("p", guide));
  /** The half price seat gets a big golden arrow. */
  const leads = flag(hud, "r-first");
  /** fresh: a raid has begun, and nobody has said a word yet. night: the line about the night is still to come. */
  const start = { fresh: false, on: false, night: false, said: "" };
  guideOff(true);
  /** A calm night has nothing to say. So nothing lies over the picture. */
  function shoutTwist(g: Raid): void {
    if (g.twist.id !== "calm") shout(w(`twist.${g.twist.id}`), w(`twist.${g.twist.id}_text`), "teal");
  }
  function drawGuide(g: Raid, s: HudState): void {
    if (start.fresh) {
      start.fresh = false;
      start.on = start.night = s.first;
      if (!s.first) shoutTwist(g);
    }
    const on = start.on && !g.seats.length && g.wave === 1 && !shouts.now && (g.phase === "break" || g.phase === "wave");
    guideOff(!on);
    leads(on && !s.aim);
    if (!on) return;
    const words = w(s.aim ? (s.keys ? "hud.place_keys" : "hud.first_place") : "hud.first_pick");
    const keys = s.keys && !s.aim ? w("hint.build_keys") : "";
    guideText(words);
    guideMore(keys);
    if (words === start.said) return;
    start.said = words;
    tell(`${words.replace(/\.$/, "")}. ${keys}`.trim());
    play(guide, [{ transform: "translateY(-16px) scale(.9)", opacity: 0 }, { transform: "none", opacity: 1 }], 220);
  }

  const last = q(".r-last");
  q("span", last).textContent = say("hud.last_words");
  const lastOff = flag(last, "r-off");
  const lastText = text(q("b", last));
  const edge = flag(q(".r-edge"), "r-on");
  let lastSecond = -1;
  lastOff(true);
  function drawLast(g: Raid): void {
    const on = g.empty > 0 && g.phase === "wave";
    lastOff(!on);
    edge(on);
    if (!on) {
      lastSecond = -1;
      return;
    }
    const n = Math.max(0, Math.ceil(DOORSTEP.last - g.empty * DT));
    lastText(n);
    if (n === lastSecond) return;
    if (lastSecond < 0) {
      hush();
    }
    if (lastSecond < 0 || n === 5) cry(w("hud.last", { n }));
    lastSecond = n;
    play(q("b", last), [{ transform: "scale(1.7)", opacity: 0.3 }, { transform: "scale(1)", opacity: 1 }], 260);
  }

  // ---------------------------------------------------------------- the 3 cards between 2 waves
  const pick = q(".r-pick");
  const offerBox = q(".r-offer", pick);
  const picks = [0, 1, 2].map((i) => {
    const node = button("r-choice", offerBox, () => choose(i), `<kbd>${i + 1}</kbd><span class="r-art"></span><b></b><p></p><span class="r-owned"></span>`);
    return { node, id: null as CardId | null };
  });
  const lure = button("r-lure", offerBox, () => take(), `<kbd>${picks.length + 1}</kbd><span class="r-burst">${w("rent.label")}</span><span class="r-art">${sticker("turret")}</span><b>${w("rent.offer")}</b><p>${w("rent.offer_text")}</p><span class="r-take">${w("rent.take")}</span><small>${w("rent.offer_small")}</small>`);
  lure.setAttribute("aria-keyshortcuts", String(picks.length + 1));
  // The other answer to "One more night?". Your haus stands on it, with a light for each thing that makes the number bigger.
  const home = button("r-home", null, () => goHome(), `<span class="r-mini">${ROOF}<span>${THINGS.map(() => "<i></i>").join("")}</span></span><b>${w("hud.home")}</b><strong></strong><small></small><kbd>H</kbd>`);
  home.setAttribute("aria-keyshortcuts", "h");
  offerBox.after(home);
  const homeSum = text(q("strong", home));
  const homeText = text(q("small", home));
  const homeLights = [...home.querySelectorAll(".r-mini i")].map((n) => flag(n, "r-lit"));
  /** What he would have. The number runs up from his score, so that he sees where it comes from. */
  const offer = { shown: 0, sum: 0, times: "", wait: 0 };
  q(".r-true b", pick).textContent = w("pick.true");
  const table = { open: false, ready: 0, wait: 0, chosen: -1 };
  /** What happened in the wave that is just over. */
  const over = { wave: 0, points: 0, perfect: false, dawn: false, outage: false, cat: false, jar: false, title: "" };
  const read: string[] = [];

  /** 1 true sentence. First the one that fits to what has just happened, then one that he has not read yet. */
  function truth(): string {
    const fits = [over.outage && "outage", over.cat && "cat", over.jar && "jar", (TRUE.byWave as readonly string[]).includes(over.title) && over.title].filter((x): x is string => !!x);
    const id = fits.find((x) => !read.includes(x)) ?? TRUE.order.find((x) => !read.includes(x)) ?? fits[0] ?? read[0]!;
    const i = read.indexOf(id);
    if (i >= 0) read.splice(i, 1);
    read.push(id);
    return w(`true.${id}`);
  }
  function lay(g: Raid): void {
    table.open = true;
    table.ready = LAY.guard;
    table.chosen = -1;
    hush();
    const sum = q(".r-sum", pick);
    q("span", sum).textContent = w("hud.clear", { n: over.wave });
    q("b", sum).textContent = over.perfect ? w("hud.perfect") : "";
    q("i", sum).textContent = `+${comma(over.points)}`;
    const asks = w(over.dawn ? "hud.more" : g.homeBonus ? "hud.home_or" : "pick.title");
    q("h2", pick).textContent = asks;
    // What comes next stands here, where no clock runs. So he can take the card that fits.
    const next = g.planOf(g.wave).title;
    const then = [w("hud.next_wave", { title: w(`wave.${next}`) }), w(`wave.${next}_text`)] as const;
    q(".r-then b", pick).textContent = then[0];
    q(".r-then span", pick).textContent = then[1];
    pick.setAttribute("aria-label", [w("hud.clear", { n: over.wave }), over.perfect ? w("hud.perfect") : "", ...then, asks].filter(Boolean).join(". "));
    pick.classList.toggle("r-warm", over.dawn);
    layHome(g);
    split(g);
    q(".r-true span", pick).textContent = truth();
    picks.forEach((c, i) => {
      const id = g.offer[i] ?? null;
      c.id = id;
      c.node.hidden = !id;
      c.node.classList.remove("r-chosen", "r-left-over");
      if (!id) return;
      c.node.dataset.kin = KIN[id];
      q(".r-art", c.node).innerHTML = sticker(id);
      q("b", c.node).textContent = w(`card.${id}`);
      q("p", c.node).textContent = w(`card.${id}_text`);
      const most = MOST[id];
      // Which of them he has already, and how many of them count.
      q(".r-owned", c.node).innerHTML = most > 1 && most < 5 ? Array.from({ length: most }, (_, k) => `<i${k < g.has(id) ? ' class="r-lit"' : k === g.has(id) ? ' class="r-new"' : ""}></i>`).join("") : "";
      play(c.node, [{ transform: `translateY(130px) rotate(${(i - 1) * 9}deg) scale(.8)`, opacity: 0 }, { transform: "translateY(-10px) rotate(0) scale(1.03)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], 420, { delay: 70 * i, fill: "backwards" });
    });
    lure.hidden = !g.rentOffer;
    lure.classList.remove("r-chosen");
    lure.inert = false;
    pick.dataset.rent = g.rentOffer ? "1" : "0";
    if (g.rentOffer) play(lure, [{ transform: "translateX(160px) rotate(20deg)", opacity: 0 }, { transform: "translateX(-8px) rotate(-3deg)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], 520, { delay: 520, fill: "backwards" });
    pick.classList.remove("r-off");
    deck.inert = true;
    // The window gets the focus, not a card: who still hammers on Space takes nothing by accident.
    pick.focus({ preventScroll: true });
  }
  function layHome(g: Raid): void {
    const bonus = g.homeBonus;
    home.hidden = !bonus;
    pick.dataset.home = bonus ? "1" : "0";
    if (!bonus) return;
    Object.assign(offer, { shown: g.score, sum: g.score + g.pig + bonus, times: g.homeTimes.toFixed(1), wait: 0.7 });
    if (calm) offer.shown = offer.sum;
    const { who, all } = passes(g.score, offer.sum, ahead);
    const small = all ? w("hud.home_all", { n: g.home }) : who ? w("hud.home_pass", { n: g.home, name: nameOf(who) }) : w("hud.home_each", { n: g.home, points: comma(Math.round(bonus / Math.max(1, g.home))) });
    homeText(small);
    homeLights.forEach((lit, i) => lit(g.things[i]!.at === "home"));
    home.setAttribute("aria-label", `${w("hud.home")}. ${w("hud.home_sum", { times: offer.times, score: comma(offer.sum) })}. ${small}`);
    play(home, [{ transform: "translateY(80px)", opacity: 0 }, { transform: "translateY(-6px)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], 420, { delay: 300, fill: "backwards" });
  }
  function drawHome(dt: number): void {
    if (home.hidden) return;
    if (offer.shown < offer.sum && (offer.wait -= dt) <= 0) {
      offer.shown = Math.min(offer.sum, offer.shown + Math.max(20, (offer.sum - offer.shown) * (1 - Math.exp(-dt * 5))));
      if (offer.shown >= offer.sum) bump(q("strong", home), 1.14, 300);
    }
    homeSum(w("hud.home_sum", { times: offer.times, score: comma(Math.round(offer.shown)) }));
  }
  function goHome(): void {
    if (table.ready > 0 || !table.open) return;
    on.stop();
  }
  /** Like the split times of a race. */
  function split(g: Raid): void {
    const n = q(".r-split", pick);
    const other = rival?.splits[g.splits.length - 1];
    n.hidden = !rival || other === undefined;
    if (!rival || other === undefined) return;
    const d = g.score - other;
    const name = nameOf(rival);
    n.dataset.look = d >= 0 ? "up" : "down";
    n.textContent = d === 0 ? say("hud.split_even", { name }) : w(d > 0 ? "hud.split_up" : "hud.split_down", { n: comma(Math.abs(d)), name });
    play(n, [{ transform: "scaleX(0)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1 }], 260, { delay: 260, fill: "backwards" });
  }
  function choose(i: number): void {
    if (table.ready > 0 || !table.open) return;
    table.chosen = i;
    on.pick(i);
  }
  function take(): void {
    if (table.ready > 0 || !table.open) return;
    on.rent();
  }
  /** With a finger, or with a key. */
  function taken(): void {
    lure.classList.add("r-chosen");
    lure.inert = true;
    play(lure, [{ transform: "none", opacity: 1 }, { transform: "translateY(-14px) scale(1.1) rotate(3deg)", opacity: 1, offset: 0.35 }, { transform: "translateY(260px) scale(.5) rotate(-24deg)", opacity: 0 }], 520, { easing: "ease-in" });
  }
  function clearTable(): void {
    table.open = false;
    free(pick);
    pick.classList.add("r-off");
    deck.inert = false;
    if (table.chosen < 0) return;
    picks.forEach((c, i) => {
      c.node.classList.add(i === table.chosen ? "r-chosen" : "r-left-over");
      if (i === table.chosen) play(c.node, [{ transform: "none", opacity: 1 }, { transform: "scale(1.14)", opacity: 1, offset: 0.4 }, { transform: "translateY(120px) scale(.3)", opacity: 0 }], 420);
    });
  }
  function drawPick(g: Raid, dt: number): void {
    if (g.phase !== "pick") {
      if (table.open) clearTable();
      return;
    }
    if (table.open) {
      table.ready -= dt;
      drawHome(dt);
      if (!g.rentOffer && !lure.hidden && !lure.inert) taken();
      // The friend is beaten: that stands there for its whole time, and then the cards come.
    } else if ((table.wait -= dt) <= 0 && !shouts.now?.must && !(shouts.next?.must && shouts.wait <= 0)) lay(g);
  }

  // ---------------------------------------------------------------- the sunrise belongs to the sun
  const dawn = flag(hud, "r-dawn");
  const sun = { on: false, age: 0 };
  function drawSun(dt: number): void {
    if (!sun.on) return;
    sun.age += dt;
    if (sun.age >= SUN.free || table.open) dawn(false);
    if (table.open) sun.on = false;
  }
  /** Who has seen enough of it taps, or presses a key. Then the cards come. */
  function enough(e: Event): void {
    if (!hud.isConnected) {
      removeEventListener("pointerdown", enough);
      return removeEventListener("keydown", enough);
    }
    if (!sun.on || paused || sun.age < SUN.guard || g?.phase !== "pick") return;
    if (e instanceof KeyboardEvent && (e.repeat || /^(?:Tab|Shift|Control|Alt|Meta|Escape|p|m)$/i.test(e.key))) return;
    if (e.target instanceof Element && e.target.closest(".r-tool")) return;
    table.wait = 0;
  }
  addEventListener("pointerdown", enough);
  addEventListener("keydown", enough);

  // ---------------------------------------------------------------- what jumps out of the picture and flies through it
  const pops = Array.from({ length: POPS }, () => ({ node: el("b", "r-pop", q(".r-pops")), until: 0, points: 0, x: 0, y: 0, half: 0, tall: 0, runs: null as Animation | null }));
  const flies = Array.from({ length: FLIES }, () => ({ node: el("i", "r-fly", q(".r-pops")), until: 0, runs: null as Animation | null }));
  /** Words at a place of the picture. A small number does not come when 8 bigger ones are there. "OUT OF BREATH" always comes. */
  function pop(at: Spot, words: string, look: string, weight: number): void {
    let p = pops[0]!;
    for (const x of pops) if (x.until < p.until) p = x;
    if (p.until > now) {
      for (const x of pops) if (x.points < p.points) p = x;
      if (p.points >= weight && look !== "dry") return;
    }
    const long = weight >= 1000 ? 1.6 : weight >= 200 ? 1.15 : 0.85;
    p.until = now + long;
    p.points = weight;
    p.node.textContent = words;
    p.node.dataset.look = look;
    const size = weight >= 1500 ? 4 : weight >= 500 ? 3 : weight >= 150 ? 2 : weight >= 40 ? 1 : 0;
    p.node.dataset.size = String(size);
    const half = 8 + words.length * SIZES[size]! * 0.31;
    const x = Math.round(clamp(at.x, insets.left + half, Math.max(insets.left + half, spots.size.w - insets.right - half)));
    const tall = SIZES[size]!;
    // It rises 52 pixels and never lies on the score.
    const least = Math.max(70, x - half < spots.head.right ? spots.head.bottom + 52 + tall / 2 : 0);
    let y = clamp(at.y, least, spots.size.h - 60);
    // It does not lie on another one that has just come: it goes above it, or below it when there is no room.
    for (let i = 0; i < 3; i++) {
      for (const o of pops) {
        const room = (tall + o.tall) * 0.38;
        if (o === p || o.until < now + 0.3 || Math.abs(o.x - x) > (half + o.half) * 0.8 || Math.abs(o.y - y) >= room) continue;
        y = o.y - room < least ? o.y + room : o.y - room;
      }
    }
    y = Math.round(y);
    Object.assign(p, { x, y, half, tall });
    const to = (dy: number, k: number, opacity: number, offset: number): Keyframe => ({ transform: `translate(${x}px,${y + dy}px) translate(-50%,-50%) scale(${k})`, opacity, offset });
    const keys = calm ? [to(-20, 1, 1, 0), to(-20, 1, 1, 0.8), to(-20, 1, 0, 1)] : [to(6, 0.5, 0, 0), to(-14, 1.25, 1, 0.14), to(-18, 1, 1, 0.28), to(-30, 1, 1, 0.72), to(-52, 0.9, 0, 1)];
    p.runs?.cancel();
    p.runs = p.node.animate(keys, { duration: long * 1000, easing: "linear" });
  }
  function fly(what: SignId, from: Spot, to: Spot, wait: number, look: "thing" | "crystal"): void {
    const f = calm ? null : flies.find((x) => x.until <= now);
    if (!f) return;
    f.until = now + 0.7 + wait / 1000;
    f.node.innerHTML = sign(what);
    f.node.dataset.what = look;
    const x = (from.x + to.x) / 2 + (wait % 3 ? 40 : -40);
    const y = Math.min(from.y, to.y) - 40;
    const at = (p: Spot, k: number, opacity: number, offset: number): Keyframe => ({ transform: `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-50%) scale(${k})`, opacity, offset });
    f.runs?.cancel();
    f.runs = f.node.animate([at(from, 0.5, 0, 0), at(from, 1.3, 1, 0.12), at({ x, y }, 1.15, 1, 0.55), at(to, 0.75, 1, 0.97), at(to, 0.4, 0, 1)], { duration: 640, delay: wait, easing: "ease-in-out" });
  }

  // ---------------------------------------------------------------- the first chase: somebody runs away with his thing, and the words run with him
  const chase = q(".r-chase");
  const chaseOff = flag(chase, "r-off");
  const chaseText = text(q("b", chase));
  const chaseLate = flag(chase, "r-late-now");
  const point = q("i", chase);
  const hunt = { on: false, half: 0, tall: 0 };
  chaseOff(true);
  function drawChase(s: HudState): void {
    const c = s.chase ?? null;
    chaseOff(!c);
    if (!c) return void (hunt.on = false);
    const words = w(s.keys ? "hint.thief_keys" : "hint.thief", { thing: thing(c.thing) });
    chaseText(words);
    chaseLate(c.late);
    if (!hunt.on) {
      Object.assign(hunt, { on: true, half: chase.offsetWidth / 2, tall: chase.offsetHeight });
      tell(words, "loss");
      play(q("b", chase), [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(.95)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], 260);
    }
    // It stays in the picture, also when he is nearly out of it. Then its arrow points to the side.
    const { half, tall } = hunt;
    const x = clamp(c.x, insets.left + half + 8, spots.size.w - insets.right - half - 8);
    const y = Math.max(c.y, insets.top + tall + 8);
    chase.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    const far = c.x - x;
    point.style.transform = `translateX(${clamp(far, 22 - half, half - 22).toFixed(1)}px) rotate(${Math.abs(far) > half - 22 ? -Math.sign(far) * 50 : 0}deg)`;
  }

  // ---------------------------------------------------------------- on a wide screen The Cloud flies behind the score
  const pale = flag(q(".r-head"), "r-pale");

  // ---------------------------------------------------------------- the news
  let billed = false;
  let cheated = false;
  /** Points for which the news has no number. The twist of the night counts too. */
  const plus = (r: Raid, n: number): string => `+${comma(Math.round(n * r.twist.score))}`;
  function hear(n: News, r: Raid, at: Spot | null): void {
    switch (n.k) {
      case "break":
        pauseFrom = n.seconds;
        // The rules do not know if this is his first raid. The next picture does.
        if (n.wave === 1) start.fresh = true;
        else if (r.pig) sayLine.show(say("hud.pig_fed", { n: comma(r.pig) }), "", BREAK.usual);
        // In the very first raid the night waits until he has had his first chase. In the break after it nothing lies over a fight.
        if (n.wave === HIDER.wave + 1 && start.night) {
          start.night = false;
          shoutTwist(r);
        }
        return;
      case "wave": {
        Object.assign(over, { title: n.title, outage: false, cat: false, jar: false });
        cheated = false;
        piggy.broken = false;
        // The question about the pig has its answer.
        if (n.hot) sayLine.clear();
        const night = n.wave > 1 && n.wave % WAVES_PER_NIGHT === 1;
        // Its sentence stood on the cards, without a clock. Only the first wave has no cards before it.
        const known = n.wave > 1;
        shout(w(`wave.${n.title}`), known ? "" : w(`wave.${n.title}_text`), n.boss || n.hot ? "red" : "wave", n.hot ? w("hud.hot") : n.boss ? w("wave.boss") : w("wave.n", { n: n.wave }), 0, known);
        if (night) sayLine.show(w("wave.night", { n: r.night }), "red");
        return;
      }
      case "down":
        if (!at) return;
        if (n.points) pop(at, `+${comma(n.points)}`, n.by === "you" ? "you" : n.by === "vote" ? "vote" : "council", n.points);
        for (let i = 0; i < (n.pay >= 100 ? 4 : n.pay >= 24 ? 2 : n.pay >= 8 ? 1 : 0); i++) fly("crystal", { x: at.x + (i % 2 ? 14 : -14) * Math.ceil(i / 2), y: at.y }, spots.purse, i * 70, "crystal");
        return;
      case "no":
        if (!n.dry) return;
        shake(breath, 9);
        if (now - mouse.dry < 0.7) return;
        mouse.dry = now;
        if (at) pop({ x: at.x, y: at.y - 26 }, w("hud.empty"), "dry", 140);
        return;
      case "combo":
        bump(mult, 1.5, 380);
        return;
      case "slip":
        if (n.count > 4) shake(mult, 6);
        return;
      case "theft":
        // This one is for him alone. The words run with the thief, see drawChase().
        if (n.foe.yours) hush();
        else alert.show(w("thing.out", { thing: thing(n.thing) }), "red");
        return;
      case "back": {
        const room = spots.rooms[n.thing];
        if (at && n.foe && room) fly(THINGS[n.thing]!, at, room, 0, "thing");
        alert.show(w(n.late ? "thing.late" : "thing.back", { thing: thing(n.thing) }), n.late || n.foe?.yours ? "gold" : "teal");
        if (n.foe?.yours) {
          if (at) pop({ x: at.x, y: at.y - 34 }, w("thing.again"), "you", 300);
          play(haus, [{ transform: "none", filter: "none" }, { transform: "scale(1.09) rotate(-1.5deg)", filter: "brightness(1.5)", offset: 0.25 }, { transform: "scale(.98) rotate(1deg)", offset: 0.55 }, { transform: "none", filter: "none" }], 620, { delay: calm ? 0 : 560 });
        }
        if (n.late && at) pop({ x: at.x, y: at.y - 30 }, plus(r, SAVE.late), "you", 600);
        return;
      }
      case "lost":
        // The turret takes a thing when there are no crystals for it.
        if (billed) sayLine.show(w("rent.bill_thing", { thing: thing(n.thing) }), "red");
        alert.show(w("thing.lost", { thing: thing(n.thing) }), "red");
        return;
      case "arrived":
        sayLine.show(w("seat.here", { name: w(`seat.${n.seat}`) }), "teal", 3);
        bump(cards.find((c) => c.id === n.seat)!.node, 1.16, 500);
        return;
      case "pig":
        if (n.step === "yours") {
          sayLine.clear();
          sayLine.show(w("hud.pig_yours", { n: comma(n.n) }), "gold");
          openPig(n.n);
        } else if (n.step === "gone") {
          piggy.broken = true;
          const p = middle(pig);
          pop({ x: p.x + 90, y: p.y + 62 }, say("hud.pig_gone", { n: comma(n.n) }), "bad", spots.size.w < 621 ? 60 : 160);
          tell(say("hud.pig_gone", { n: comma(n.n) }), "loss");
          play(pig, [{ transform: "scale(1.3)", filter: "brightness(3)" }, { transform: "scale(.9) rotate(-9deg)", offset: 0.3 }, { transform: "scale(1.04) rotate(6deg)", offset: 0.6 }, { transform: "none", filter: "none" }], 460);
        } else play(pig, [0, -14, 0, -7, 0].map((y) => ({ transform: `translateY(${y}px)` })), 560);
        return;
      case "boss":
        if (n.step !== "plug") return;
        {
          const i = BOSS.cloud.plugs - n.foe.plugs;
          shout(w("hud.plug", { n: i }), "", "gold", "", 0, true);
          const p = plugs[i - 1];
          if (p) play(p.node, [{ transform: "scale(2.6)", filter: "brightness(3)" }, { transform: "scale(.8) rotate(-20deg)", offset: 0.5 }, { transform: "none", filter: "none" }], 620);
          play(q(".r-hp", boss), [{ filter: "brightness(3)" }, { filter: "none" }], 420);
        }
        return;
      case "built":
      case "up": {
        const c = cards.find((c) => c.id === n.seat)!;
        play(c.node, [{ transform: "scale(1.16)", filter: "brightness(1.9)" }, { transform: "scale(.97)", offset: 0.5 }, { transform: "scale(1)", filter: "none" }], 380);
        if (n.k === "up" && n.gold) sayLine.show(say("hud.gold_now", { name: w(`seat.${n.seat}`) }), "gold");
        else if (n.k === "up" && n.level === 3) sayLine.show(w(`seat.${n.seat}_3`), "teal");
        return;
      }
      case "vote":
        shout(n.all ? w("hud.unanimous") : w("hud.votes", { n: n.seats.length }), "", n.all ? "gold" : "teal");
        n.seats.forEach((id, i) => play(cards.find((c) => c.id === id)!.node, [{ transform: "scale(1)", filter: "none" }, { transform: "scale(1.13)", filter: "brightness(2)", offset: 0.25 }, { transform: "scale(1)", filter: "none" }], 420, { delay: i * 120 }));
        return;
      case "shown":
        if (n.by === "you" && at) pop({ x: at.x, y: at.y - 24 }, plus(r, SPOTTED * r.mult), "you", 200);
        return;
      case "friend":
        if (n.how === "gift" && n.thing >= 0) alert.show(w("thing.back", { thing: thing(n.thing) }), "teal");
        if (!at) return;
        if (n.how === "hurt") pop(at, `-${n.n}`, "bad", 700);
        else if (n.n) for (let i = 0; i < 3; i++) fly("crystal", at, spots.purse, i * 80, "crystal");
        return;
      case "outage":
        over.outage = true;
        if (n.on) shout(w("hud.outage"), w("hud.outage_text"), "teal", "", 3);
        else sayLine.show(w("hud.outage_end"));
        return;
      case "cat":
        over.cat = true;
        if (n.step === "up") sayLine.show(w("hud.cat_up"), "gold", 3);
        else if (n.step === "wet") shout(w("hud.cat_wet"), "", "red", "", 3);
        else if (n.step === "dry") shout(w("hud.cat_dry"), "", "teal", "", 3);
        else if (n.step === "push") sayLine.show(w("hud.cat_push"));
        else {
          if (at) pop(at, plus(r, CAT.points), "you", 60);
          if (n.step === "down") sayLine.show(w("hud.cat_down"), "gold", 3);
        }
        return;
      case "rent":
        if (n.step === "yes") sayLine.show(w("rent.yes"), "gold");
        else if (n.step === "bill") {
          billed = true;
          sayLine.show(w("rent.bill", { n: n.price }), "red");
        } else if (n.step === "gone") sayLine.show(w("rent.gone"), "teal");
        else if (n.step === "traitor") {
          if (!cheated) sayLine.show(w("rent.traitor"), "red", 3);
          cheated = true;
        } else bump(cancel, 0.9, 260);
        return;
      case "jar":
        over.jar = true;
        if (n.step === "bought") sayLine.show(w("hud.jar_have"), "teal");
        else if (n.step === "saved") shout(w("hud.jar_saved"), "", "gold", "", 3);
        return;
      case "clear":
        Object.assign(over, { wave: n.wave, points: n.points, perfect: n.perfect, dawn: false });
        table.wait = LAY.after;
        return;
      case "dawn":
        over.dawn = true;
        table.wait = LAY.dawn;
        hush();
        sayLine.clear();
        passLeft = 0;
        passOff(true);
        Object.assign(sun, { on: true, age: 0 });
        dawn(true);
        shout(w("hud.dawn"), w("hud.dawn_text"), "dawn", `+${comma(n.points)}`, LAY.dawn);
        return;
      case "over":
        shouts.now = shouts.next = null;
        shouts.wait = score.air = 0;
        if (n.why === "empty") shout(w("end.lost"), "", "red", "", 4);
        // He goes home. The sun stays, and his number jumps.
        else if (n.why === "home") shout(`+${comma(r.went.points)}`, "", "gold", `x${r.went.times.toFixed(1)}`, 4);
        sayLine.clear();
        alert.clear();
        return;
    }
  }

  // ---------------------------------------------------------------- everything together
  // An iPhone shows ":active" only when somebody listens to touches.
  hud.addEventListener("touchstart", () => {}, { passive: true });
  root.append(hud);
  new ResizeObserver(measure).observe(hud);
  measure();

  return {
    root: hud,
    draw(raid, s, dt) {
      g = raid;
      online = s.live;
      shut = !!s.shut;
      now += dt;
      billed = false;
      if (!hud.classList.contains("r-hidden")) takePhoto();
      drawPause(raid, s);
      if (s.paused) return;
      // "Take your time": the break is over, and nobody comes before he says so.
      const waits = s.slow && raid.phase === "break" && raid.pause <= 1;
      drawScore(raid, s, dt);
      drawPig(raid, dt);
      drawPass(dt);
      drawHaus(raid);
      drawChase(s);
      pale(hides(spots.head, s.face));
      drawSum(raid, dt);
      drawWave(raid, dt, waits);
      drawPurse(raid, dt);
      drawBreath(raid);
      drawDeck(raid, s);
      drawInfo(raid, s, dt);
      drawPress(raid, dt, waits);
      drawGuide(raid, s);
      drawLast(raid);
      drawPick(raid, dt);
      drawSun(dt);
      drawShout(dt);
      sayLine.tick(dt);
      alert.tick(dt);
      ear.tick(dt);
    },
    news: hear,
    insets() {
      measure();
      return { ...insets };
    },
    get cards() {
      return table.open && table.ready <= 0;
    },
    get reads() {
      return look !== null || short.seat !== null;
    },
    passed,
    refuse,
    say: (words, seconds) => sayLine.show(words, "", seconds),
    show(yes) {
      hud.classList.toggle("r-hidden", !yes);
      hud.inert = !yes;
      if (!yes) free(hud);
    },
    reset() {
      g = null;
      rival = null;
      Object.assign(score, { shown: 0, goal: 0, from: 0, party: 0, best: false, air: 0, age: 0 });
      Object.assign(money, { shown: 0, goal: 0 });
      Object.assign(piggy, { shown: 0, goal: 0, broken: false, told: -1 });
      Object.assign(start, { fresh: false, on: false, night: false, said: "" });
      Object.assign(sum, { out: 0, home: THINGS.length, wait: 0 });
      Object.assign(sun, { on: false, age: 0 });
      dawn(false);
      leads(false);
      guideOff(true);
      passLeft = 0;
      passOff(true);
      Object.assign(table, { open: false, ready: 0, wait: 0, chosen: -1 });
      Object.assign(over, { wave: 0, points: 0, perfect: false, dawn: false, outage: false, cat: false, jar: false, title: "" });
      read.length = 0;
      short = { seat: null, left: 0 };
      look = null;
      billed = cheated = false;
      filled = 0;
      coming = { wave: 0, title: "" };
      behind = 1;
      for (const r of rooms) r.was = "home";
      for (const p of pops) p.until = p.points = 0;
      for (const f of flies) f.until = 0;
      for (const n of [...pops, ...flies]) n.runs?.cancel();
      party.end();
      chaseOff(true);
      hunt.on = online = false;
      taking.at = "";
      shouts.now = shouts.next = null;
      hush();
      sayLine.clear();
      alert.clear();
      free(pick);
      pick.classList.add("r-off");
      deck.inert = false;
      lastOff(true);
      edge(false);
      infoOn(false);
      ear.clear();
      live.textContent = crier.textContent = "";
    },
  };
}
