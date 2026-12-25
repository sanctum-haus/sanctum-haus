// The first 40 seconds. He gets a base for free, it salutes the thieves, and then a Mac of his own falls into the snow.
// It has 1 message: what you rent does not defend you. Nobody explains it. He sees it.
// Where he must press, a white hand shows it, and it waits. Everywhere else a tap, Space or Enter ends a line that has stood
// for a moment. So a quick player is through in 22 seconds. Who does nothing sees the same story, slower.
import { Group, Vector3 } from "three";
import { still, type Actor, type AnyModel } from "../actors";
import { clamp, lerp, PALETTE, setPower } from "../kit";
import { inCubic, linear, outBack, side, smooth, type Ease } from "../clock";
import type { TagLook } from "../hud";
import type { Made } from "../make";
import { rentedTurret, yourMac, type TurretModel } from "../models/buildings";
import { MAC } from "../numbers";
import type { Insets, Shot } from "../stage";
import { CALM, GATE, HAUS, type Mood } from "../world";
import type { ThingId } from "./types";
import { crowd, puppet, type Extra } from "./trial-cast";
import { createHand } from "./trial-hand";
import { contract, stamp, tag, type Tag } from "./trial-props";
import { createUnits } from "./units";

// ---------------------------------------------------------------- numbers

/** Nobody has to read faster than this: seconds for a line, and for each letter of it. Less movement = more time. */
const READ = { least: 1.8, letter: 0.066, calm: 1.7 };
/** So long each line stands, however fast he taps. */
const QUICK = 0.7;
/** After so many lines that he has ended himself, he knows it. Then the small arrow goes. */
const LEARNED = 2;
/** 1 line and 1 bubble. Nobody reads 3 things at the same time. */
const TEXTS = 2;
/** So long the story waits for a tap, in seconds. Then it goes on alone. */
const PATIENCE = { first: 2.8, next: 0.8, sign: 5, no: 2.4, chase: 2.8, chaseNext: 0.7, go: 6 };
/** Seconds between 2 turrets, however fast he taps: so each FREE! has its moment. */
const BEAT = 0.68;
const YAW = { laptop: 26, phone: 14 };
/** Where the turrets stand: a guard of honor, on both sides of the path. */
const PLACES = { laptop: [[-3.3, 8.7], [6.4, 8.3], [8, 4]], phone: [[-3.3, 8.7], [6.4, 8.3], [6.4, 4]] } as const;
const DOOR = { x: 1.5, z: 3.5 };
/** How high the cloud floats, and where. */
const SKY = { x: 1.5, y: 8.3, z: 3 };
/** From here it watches the robbery. It has the best seat. */
const SEAT = { laptop: { x: -6, y: 3.6, z: 2 }, phone: { x: 1.5, y: 7.4, z: -1 } };
/** Out of the door, 1 after the other. */
const LOOT: readonly ThingId[] = ["photos", "diary", "money"];
/** There the thieves wait on the street, with your things on their heads. */
const STREET = [[-1.7, 15.3], [2.8, 16.8], [7.2, 15.4]] as const;
const THING = 1.9;

type View = "lawn" | "gate" | "dark" | "mac" | "home";
const SHOTS: Record<View, [laptop: Shot, phone: Shot]> = {
  lawn: [{ x: 1.6, z: 4.6, y: 5.4, wide: 27, high: 19.5, yaw: YAW.laptop, pitch: 24 }, { x: 1.4, z: 5, y: 5, wide: 15.5, high: 24, yaw: YAW.phone, pitch: 32 }],
  gate: [{ x: 1.4, z: 8.4, y: 2.8, wide: 23, high: 15, yaw: YAW.laptop, pitch: 26 }, { x: 1.4, z: 8, y: 3.4, wide: 14.5, high: 21, yaw: YAW.phone, pitch: 36 }],
  dark: [{ x: 1.5, z: 0, y: 2.6, wide: 18, high: 10.6, yaw: YAW.laptop, pitch: 16 }, { x: 1.5, z: 0, y: 2.8, wide: 12.5, high: 15, yaw: YAW.phone, pitch: 20 }],
  mac: [{ x: 6.4, z: -4.2, y: 2.4, wide: 19, high: 11.5, yaw: YAW.laptop, pitch: 22 }, { x: 8.3, z: -6.7, y: 2.5, wide: 9.5, high: 10.5, yaw: 24, pitch: 25 }],
  home: [{ x: 1.6, z: 7.4, y: 2.4, wide: 26, high: 17.5, yaw: YAW.laptop, pitch: 30 }, { x: 1.5, z: 7.2, y: 2.4, wide: 15.5, high: 23, yaw: YAW.phone, pitch: 38 }],
};
/** The edges of the picture that belong to the tools, the line and the button. */
const EDGES: Record<"laptop" | "phone" | "low", Insets> = {
  laptop: { top: 78, right: 0, bottom: 118, left: 0 },
  phone: { top: 118, right: 0, bottom: 140, left: 0 },
  // A phone on its side. Every meter counts.
  low: { top: 44, right: 0, bottom: 88, left: 0 },
};

/** x and y = where he has tapped. A key has no place. */
type Press = (x?: number, y?: number) => void;
interface Thief extends Extra {
  thing: Actor | null;
  caught: boolean;
}
/** A line, a bubble or a big word that stands now. */
interface Text {
  from: number;
  /** Until then somebody may still read it. */
  to: number;
  hide(): void;
  /** A joke that he has earned with a tap. The next tap does not take it away. */
  stays?: boolean;
}

/** Plays the story 1 time. It ends by itself, or with a Stop when somebody skips it. It leaves the street as it was. */
export async function trial(g: Made): Promise<void> {
  const { clock, cast, hud, world, stage, audio } = g;
  const canvas = stage.renderer.domElement;
  const before: Mood = { ...world.mood };
  const { room } = g;
  const places = PLACES[g.phone ? "phone" : "laptop"];
  const edges = (): Insets => EDGES[g.phone ? "phone" : canvas.clientHeight < 480 ? "low" : "laptop"];
  const yaw = () => ((g.phone ? YAW.phone : YAW.laptop) * Math.PI) / 180;
  const units = createUnits();
  const loops: (() => void)[] = [];
  const mine: Actor[] = [];

  const { w } = g;
  const view = (name: View, seconds: number) => stage.look(SHOTS[name][g.phone ? 1 : 0], g.calm ? Math.min(seconds, 0.01) : seconds);
  const shake = (power: number) => void (g.calm || stage.shake(power));
  const each = (f: (dt: number, t: number) => void | false) => void loops.push(clock.each(f));
  function add<M extends AnyModel>(id: string, model: M, x: number, z: number, ry = 0, track: Parameters<typeof cast.add>[5] = null): Actor<M> {
    const a = cast.add(id, model, x, z, ry, track);
    mine.push(a as unknown as Actor);
    return a;
  }

  // ---------------------------------------------------------------- texts
  /** Everybody who wants less movement gets more time too. */
  const pace = g.calm ? READ.calm : 1;
  /** The last tap that meant "go on". */
  let onward = -1;
  let learned = 0;
  const texts = new Map<string, Text>();
  /** Has he read it, or does he want to go on? */
  function over(x: Text): boolean {
    if (clock.t >= x.to) return true;
    if (x.stays || onward <= x.from || clock.t < x.from + QUICK) return false;
    learned++;
    x.hide();
    return true;
  }
  /** How many texts stand now. */
  function reading(): number {
    for (const [k, x] of texts) if (over(x)) texts.delete(k);
    return texts.size;
  }
  /** Shows a text as soon as there is room for it. */
  async function text(place: string, words: string, show: (seconds: number) => void, hide: () => void = () => {}, extra = 0, stays = false): Promise<Text> {
    const free = () => reading() < TEXTS && !texts.has(place);
    while (!free()) await clock.until(free);
    const seconds = Math.max(READ.least, words.length * READ.letter) * pace + extra;
    // A little more on the screen than in the count: a picture may come late.
    show(seconds + 0.06);
    const x = { from: clock.t, to: clock.t + seconds, hide, stays };
    texts.set(place, x);
    return x;
  }
  /** The calm line at the lower edge. */
  const tell = (key: string, extra = 0) => text("line", w(key), (s) => hud.say(w(key), s), hud.hush, extra);
  /** A bubble. */
  function speak(a: Actor<AnyModel>, key: string, o: { look?: TagLook; values?: Record<string, string | number>; stays?: boolean } = {}): Promise<Text> {
    const words = w(key, o.values);
    return text(a.id, words, (s) => {
      a.say(words, s, o.look ?? "shout");
      hud.read(words);
    }, () => a.hush(), 0, o.stays);
  }
  const shout = (key: string, look: "bad" | "good") => text("big", w(key), (s) => hud.big(w(key), look, s), () => hud.big(""));
  /** Waits until he has read it. */
  const heard = async (coming: Promise<Text>) => {
    const x = await coming;
    await clock.until(() => clock.t >= x.to || (reading(), ![...texts.values()].includes(x)));
  };
  /** Waits for the picture. A tap makes it shorter, but the picture gets at least so many seconds. */
  async function rest(seconds: number, least: number): Promise<void> {
    const from = clock.t;
    await clock.until(() => onward > from && clock.t >= from + least, seconds);
  }

  // ---------------------------------------------------------------- his hand
  let press: Press | null = null;
  function button(label: string | null, look: "red" | "teal" | "plain" = "red", sub?: string): void {
    hud.action(label === null ? null : { label, look, sub, press: () => press?.() });
  }
  const ground = (x: number, z: number, y = 0.4) => new Vector3(x, world.heightAt(x, z) + y, z);
  const root = canvas.parentElement!;
  const hand = createHand(root, g.calm);
  /** The place of the finger on the big button: beside the words, not on them. */
  const onButton = () => {
    const b = root.querySelector(".g-act:not([hidden])")?.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    return b ? { x: b.right - r.left - Math.min(46, b.width * 0.13), y: b.top - r.top + b.height * 0.26 } : null;
  };
  /** The next thief, on his body. */
  const onThief = () => {
    const e = nearest();
    return e ? stage.toScreen(e.a.middle()) : null;
  };
  /** Nothing waits for a press now: a tap means "go on". And nobody taps into nothing. */
  function touch(x?: number, y?: number): void {
    onward = clock.t;
    poke(x, y);
  }
  function poke(x?: number, y?: number): void {
    if (x === undefined || y === undefined) {
      const mac = cast.get("core");
      return mac ? side(mac.hop(0.3, 0.26)) : squeeze(0.5);
    }
    const id = cast.pick(x, y, mine.filter((a) => !a.gone && a !== (haus as Actor<AnyModel>) && a.model.radius).map((a) => a.id), 60);
    const a = id ? cast.get(id) : null;
    const p = a ? a.middle() : stage.toGround(x, y, 0.3);
    if (p) g.fx.dust("snow", p, { count: 9, spread: 0.3, up: 1.6 });
    if (!a || a.flat > 0.2 || a.id === "cloud") return g.sfx("tick", p, { gain: 0.6 });
    g.sfx("bounce", a, { gain: 0.5, word: "" });
    side(a.hop(0.35, 0.28));
  }
  g.on = {
    tap: (x, y) => (press ?? touch)(x, y),
    key: (k) => void ((k === "space" || k === "enter") && (press ?? touch)()),
  };

  // ---------------------------------------------------------------- the stage
  g.room = edges;
  g.resize();
  view("lawn", 0);
  world.gate(0);
  Object.assign(world.mood, CALM);
  // The small arrow at the end of a line says that a tap goes on.
  each((_, t) => {
    hand.update(t);
    const line = texts.get("line");
    root.classList.toggle("goes", !press && learned < LEARNED && !!line && t > line.from + QUICK);
  });
  audio.worn(0);
  audio.music("rented");

  const cloud = add("cloud", puppet(units.take("cloud")), 25, 0);
  // As wide as the haus, however big it is in the raid.
  cloud.scale = 3.5 / (cloud.model.radius ?? 3.5);
  /** Where it wants to be. It follows like a balloon on a string. */
  const goal = { ...SKY, pull: 2.6 };
  cloud.lift = SKY.y + 1.5;
  each((dt, t) => {
    if (cloud.gone) return false;
    const k = Math.min(1, dt * goal.pull);
    const go = (goal.x - cloud.x) * k;
    cloud.x += go;
    cloud.z += (goal.z - cloud.z) * k;
    cloud.lift += (goal.y + Math.sin(t * 1.7) * 0.16 - cloud.lift) * Math.min(1, dt * 4);
    cloud.roll += (clamp(-go / Math.max(dt, 0.001) / 60, -0.2, 0.2) - cloud.roll) * Math.min(1, dt * 5);
    cloud.ry = yaw();
    cloud.pose.speed = Math.abs(go) / Math.max(dt, 0.001);
  });
  const belly = () => new Vector3(cloud.x, cloud.lift + 0.4, cloud.z + 0.6);
  /** It got squeezed, and it loves it. */
  function squeeze(power = 1): void {
    cloud.model.hit();
    side(clock.tween(0.32, (k) => (cloud.squash = 1 - Math.sin(k * Math.PI * 2.4) * 0.2 * power * (1 - k)), linear));
  }

  /** The corners say whose it is: first the haus, then the Mac. The haus belongs to the world, so an empty actor stands in it. */
  let claim: "enemy" | "yours" | null = null;
  const haus = add("haus", still(new Group(), 6.6, 4.4), HAUS.x, HAUS.z);
  each(() => hud.bracket("claim", claim && cast.box(claim === "yours" ? "core" : "haus", 14), claim ?? "yours"));

  const cookies = crowd(g, "cookie", units.swarm.cookie);
  const trackers = crowd(g, "tracker", units.swarm.tracker);
  mine.push(cast.get("cookies")!, cast.get("trackers")!);
  const turrets: Actor<TurretModel>[] = [];
  const tags: Actor<AnyModel & { tag: Tag }>[] = [];
  const thieves: Thief[] = [];

  try {
    await offers();
    await signs();
    await visitors();
    await robbery();
    await outage();
    await silence();
    await arrival();
    await justice();
    await promise();
  } finally {
    tidy();
  }

  // ---------------------------------------------------------------- 1 and 2: free, free, free
  async function offers(): Promise<void> {
    let asked = 0;
    press = (x, y) => {
      asked++;
      hand.show(null);
      squeeze();
      g.sfx("bounce", cloud, { pitch: 1 + Math.min(asked, 6) * 0.14, word: "" });
      const p = x === undefined || y === undefined ? null : stage.toGround(x, y, 0.3);
      g.fx.dust("glint", p ?? belly(), { count: 14, color: PALETTE.amber, spread: 0.4 });
      hud.actionFill(Math.min(1, asked / places.length));
    };
    g.sfx("whoosh", null);
    await clock.wait(0.75);
    side(speak(cloud, "s.cloud1"));
    await clock.wait(0.45);
    button(w("s.tap"));
    if (!asked) hand.show(onButton);
    for (let i = 0; i < places.length; i++) {
      if (!(await clock.until(() => asked > i, (i ? PATIENCE.next : PATIENCE.first) * pace))) {
        press();
        if (!i) side(speak(cloud, "s.for_you"));
      }
      side(falls(i));
      await clock.wait(BEAT);
    }
    button(null);
    press = null;
    goal.x = SKY.x;
  }
  async function falls(i: number): Promise<void> {
    const [x, z] = places[i]!;
    goal.x = lerp(SKY.x, x, 0.3);
    const from = belly();
    const t = add(`turret${i}`, rentedTurret(), from.x, from.z, yaw());
    turrets.push(t);
    await clock.tween(0.4, (k) => {
      t.x = lerp(from.x, x, k);
      t.z = lerp(from.z, z, k);
      t.lift = from.y * (1 - k * k);
      t.roll = (1 - k) * (x < SKY.x ? 0.7 : -0.7);
      t.squash = 1 + k * 0.25;
    }, linear);
    t.lift = t.roll = 0;
    g.sfx("place", t, { word: "" });
    g.sfx("bounce", t, { pitch: 0.8 + i * 0.2, word: "" });
    g.fx.dust("snow", ground(x, z, 0.2), { count: 26, spread: 1.3 });
    g.fx.ring(ground(x, z, 0.1), 3.4, 0xff8fa3, 0.5);
    shake(0.26);
    const words = w(`s.turret${i + 1}`);
    side(text(`free${i}`, words, (s) => {
      g.shouts.rise(words, t.head(-0.2), "theirs", g.phone ? 0.95 : 1.2, s / 0.62);
      hud.read(words);
    }));
    side(clock.tween(0.7, (k) => {
      t.squash = 1 + Math.sin(k * Math.PI * 5) * 0.3 * (1 - k);
      t.lift = Math.abs(Math.sin(k * Math.PI * 3)) * 0.8 * (1 - k);
    }));
    const p = tag(w("rent.label"), w("s.bill"));
    const plate = add(`tag${i}`, { ...still(p.root, 1.6, 0), tag: p }, x + 0.5, z + 1.9, yaw());
    tags.push(plate);
    await plate.pop(0.35);
  }

  // ---------------------------------------------------------------- 3: 47 pages
  async function signs(): Promise<void> {
    // In front of its price tags, and below its smile.
    const from = SKY.z + 2.3;
    const left = SKY.x + 0.4;
    const paper = contract({
      title: w("s.paper"), rules: [1, 2, 3, 4].map((n) => w(`s.rule${n}`)), page: w("s.page"), last: w("s.last"), agreed: w("s.stamp"),
      x: left, z: from, top: SKY.y - 1, end: 11.2,
    });
    const sheet = add("paper", still(paper.root, 1, 0), left, from);
    sheet.lift = -world.heightAt(left, from);
    squeeze(0.7);
    g.sfx("paper", sheet);
    side(clock.tween(0.75, (k) => paper.roll(k), smooth).then(() => {
      g.sfx("place", { x: SKY.x, z: 11 }, { gain: 0.6, word: "" });
      shake(0.2);
    }));
    await clock.wait(0.3);
    let signed = 0;
    const opened = clock.t;
    press = () => (signed ||= clock.t);
    button(w("s.agree"));
    hand.show(onButton);
    const patience = PATIENCE.sign * pace;
    // The line in the button shows that it will press itself.
    each(() => {
      if (signed || clock.t - opened > patience) return false;
      hud.actionFill((clock.t - opened) / patience);
    });
    const he = await clock.until(() => signed > 0, patience);
    hand.show(null);
    press = null;
    button(null);

    // The stamp was in the air already.
    const s = add("stamp", still(stamp(), 3, 0), paper.sign.x, paper.sign.z, 0.12);
    s.lift = 7;
    await clock.tween(he ? 0.1 : 0.16, (k) => (s.lift = lerp(7, paper.sign.y + 0.1, k)), inCubic);
    paper.agreed(true);
    g.sfx("stamp", s, { word: "" });
    shake(0.55);
    g.fx.dust("snow", ground(s.x, s.z), { count: 30, spread: 2.2 });
    g.fx.ring(ground(s.x, s.z, 0.4), 5, PALETTE.red, 0.45);
    visit();
    side(clock.tween(0.22, (k) => (s.squash = 1 - Math.sin(k * Math.PI) * 0.25)));
    side(clock.wait(0.3).then(() => clock.tween(0.45, (k) => (s.lift = 0.4 + 16 * k), inCubic)).then(() => s.remove()));
    side(speak(cloud, he ? "s.agreed" : "s.silence", { values: { s: Math.max(0.1, signed - opened).toFixed(1) }, stays: true }));
    await clock.wait(0.65);
    // It goes back where it came from.
    g.sfx("whoosh", cloud, { pitch: 1.4 });
    side((async () => {
      const low = sheet.lift;
      await clock.tween(0.4, (k) => paper.roll(1 - k), inCubic);
      await clock.tween(0.16, (k) => {
        sheet.lift = low + 1.8 * k;
        sheet.x = lerp(left, SKY.x - 0.8, k);
        sheet.z = lerp(from, SKY.z - 0.4, k);
      });
      sheet.remove();
      squeeze();
      Object.assign(goal, SEAT[g.phone ? "phone" : "laptop"]);
    })());
    side(clock.tween(0.8, (k) => world.gate(k), outBack));
    g.sfx("door", GATE);
    g.fx.ring(ground(GATE.x, GATE.z), 4, PALETTE.red, 0.7);
    view("gate", 1.1);
    side(tell("s.gate"));
  }

  // ---------------------------------------------------------------- 4: here come the partners
  /** They were on the street before he has signed anything. */
  function visit(): void {
    for (let i = 0; i < LOOT.length; i++) {
      const e = trackers.add(17 + i * 1.7, 15.2 + (i % 2) * 0.9, -Math.PI / 2) as Thief;
      e.thing = null;
      e.caught = false;
      mine.push(e.a);
      thieves.push(e);
      side(e.a.go([[2.4 + i * 0.5, 15.2], [1.5, 13.6 + i * 1.3]], 7.2, { ease: 4, turn: 8 }));
    }
    for (let i = 0; i < 6; i++) {
      const e = cookies.add(-14 - i * 1.5, 14.7 + (i % 3) * 0.8, Math.PI / 2);
      mine.push(e.a);
      side(e.a.go([[-1.2 - i * 0.9, 15.6 + (i % 2)]], 6.4, { ease: 4, turn: 8 }));
    }
  }
  async function visitors(): Promise<void> {
    // Now it gets dangerous.
    await rest(1.2, 0.5);
    for (const t of turrets) side(t.turnTo(1.5, 13.6, 0.5));
    g.sfx("servo", turrets[0]);
    // He has to believe it first. Without that there is no joke.
    await tell("s.come");
    await rest(0.9, 0.5);
    for (const n of [0, 1, 2]) {
      g.sfx("tick", null, { pitch: 1 + n * 0.3, gain: 3 });
      if (!g.calm) for (const t of turrets) t.model.blink(n % 2 === 0);
      for (const e of thieves) e.a.x += n % 2 ? 0.08 : -0.08;
      await clock.wait(0.2);
    }
    for (const t of turrets) t.model.blink(false);
    await clock.wait(0.2);
    // It is a guard of honor.
    g.sfx("ready", null, { pitch: 1.5 });
    turrets.forEach((t, i) => {
      t.model.glove(1);
      side(clock.wait(i * 0.07).then(() => clock.tween(0.16, (k) => t.model.bow(k))));
      side(t.hop(0.3, 0.26));
    });
    side(speak(turrets[1]!, "s.salute", { stays: true }));
    side(clock.wait(0.3).then(() => g.sfx("toot", null)));
    thieves.forEach((e, i) => {
      side(e.a.hop(0.7, 0.24, 2).then(() => e.a.go([[1.3, 11.4], [1.2, 6 + i * 1.2], [DOOR.x - 0.2, DOOR.z + i * 1.5]], 5.4, { ease: 3.4, turn: 9 })));
    });
    cookies.all.forEach((e, i) => {
      const [x, z] = places[i % 3]!;
      const around = i * 1.05;
      side(clock.wait(0.35 + i * 0.12).then(() => e.a.go([[1.5, 12.6], [1.5, 10.8], [x + Math.cos(around) * 2.5, z + Math.sin(around) * 1.9]], 6, { ease: 3, turn: 9 })).then(() => party(e)));
    });
    await clock.wait(0.5);

    // He may try. That is the whole joke.
    let tried = 0;
    press = (x, y) => {
      denied(x, y);
      // From here on nothing waits for him any more. That is what he feels.
      onward = clock.t;
      if (tried++) return;
      hand.show(null);
      squeeze(0.6);
      button(w("word.you"), "plain", w("s.premium"));
      side(speak(cloud, "s.no", { stays: true }));
    };
    button(w("word.you"), "red", w("s.tap_them"));
    hand.show(onThief);
    if (!(await clock.until(() => tried > 0, PATIENCE.no * pace))) press();
    await clock.wait(0.7);
  }
  /** Cookies are happy everywhere. */
  async function party(e: Extra): Promise<void> {
    while (!e.a.gone && !e.look.flee) {
      await e.a.hop(0.45, 0.34);
      await clock.wait(0.12 + Math.random() * 0.3);
    }
  }
  /** A NO that he did not pay for. It comes out, and it falls down again. */
  function denied(x?: number, y?: number): void {
    const near = nearest(x, y);
    const p = near ? near.a.head(0.5) : ground(1.5, 7, 2);
    g.sfx("deny", p);
    g.shouts.rise(w("word.you"), p, "ask", 1.1, 0.8);
    if (near) side(near.a.hop(0.5, 0.26));
  }
  /** The thief under his finger. A key has no finger: then it is the next one. */
  function nearest(x?: number, y?: number): Thief | null {
    const free = thieves.filter((e) => !e.caught && !e.a.gone);
    if (x === undefined || y === undefined) return free.find((e) => !e.look.flee) ?? free[0] ?? null;
    const far = (e: Thief) => {
      const p = stage.toScreen(e.a.middle());
      return Math.hypot(p.x - x, p.y - y);
    };
    return free.reduce<Thief | null>((a, b) => (a && far(a) < far(b) ? a : b), null);
  }

  // ---------------------------------------------------------------- 5: bye
  async function robbery(): Promise<void> {
    audio.worn(0.4);
    for (const [i, id] of LOOT.entries()) {
      if (i === 2) side(prices());
      side(takes(thieves[i]!, id, i));
      await heard(tell(`s.${id}`));
    }
    await clock.wait(0.2);
    press = null;
    button(null);
  }
  /** A thing jumps out of the door, on a head that is not yours. */
  async function takes(e: Thief, id: ThingId, i: number): Promise<void> {
    const body = new Group();
    body.add(units.thing(id));
    const thing = add(`thing${i}`, still(body, 0.7, 0), HAUS.x, 1.2, yaw());
    e.thing = thing;
    thing.scale = THING;
    const top = trackers.all[0]!.a.model.height + 0.05;
    g.sfx("door", thing, { gain: 0.5, word: "" });
    g.sfx("suck", thing, { pitch: 1 + i * 0.12, word: "" });
    g.fx.dust("snow", ground(DOOR.x, 2.4, 0.8), { count: 10 });
    const light = world.mood.haus;
    side(clock.tween(0.5, (k) => (world.mood.haus = light - 0.2 * k)));
    await clock.tween(0.36, (k) => {
      thing.x = lerp(HAUS.x, e.a.x, k);
      thing.z = lerp(1.2, e.a.z, k);
      thing.lift = lerp(1, top, k) + Math.sin(k * Math.PI) * 1.6;
    }, linear);
    each((_, t) => {
      if (thing.gone || e.thing !== thing) return false;
      thing.x = e.a.x;
      thing.z = e.a.z;
      thing.ry = yaw() + Math.sin(t * 5) * 0.12;
      thing.roll = Math.sin(t * 9 + i) * 0.1 * Math.min(1, e.a.pose.speed);
      thing.lift = e.a.lift + top + Math.abs(Math.sin(t * 9 + i)) * 0.1;
    });
    e.look.flee = true;
    // The next one steps forward.
    thieves.slice(i + 1).forEach((o, n) => side(o.a.go([[DOOR.x - 0.2, DOOR.z + n * 1.5]], 4, { turn: 9 })));
    const [x, z] = STREET[i]!;
    await e.a.go([[2.7, 5.6], [2, 11.6], [x * 0.5 + 0.8, 14.2], [x, z]], 6.2, { ease: 3.4, turn: 8 });
    side(e.a.turnTo(1.5, 4, 0.4));
  }
  async function prices(): Promise<void> {
    await clock.wait(0.25);
    side(speak(cloud, "s.price"));
    squeeze(0.8);
    for (const [i, t] of tags.entries()) {
      g.sfx("clack", t, { pitch: 1 + i * 0.15 });
      g.sfx("bill", t, { gain: 0.5 });
      side(clock.tween(0.34, (k) => t.model.tag.flip(k), outBack));
      side(t.hop(0.3, 0.3));
      await clock.wait(0.2);
    }
  }

  // ---------------------------------------------------------------- 6: a cable, far away
  async function fade(to: Partial<Mood>, seconds: number, ease: Ease = smooth): Promise<void> {
    const from = { ...world.mood };
    await clock.tween(seconds, (k) => {
      for (const n of Object.keys(to) as (keyof Mood)[]) world.mood[n] = lerp(from[n], to[n]!, k);
    }, ease);
  }
  async function outage(): Promise<void> {
    g.sfx("powerdown");
    audio.worn(1);
    const read = tell("s.outage");
    // Everybody hears the silence, also somebody who taps.
    side(fade({ city: 0, next: 0, street: 0, haus: 0 }, 0.5));
    goal.y -= 1.2;
    goal.pull = 1.2;
    cloud.pose.awake = 0;
    setPower(cloud.root, 0.12);
    side(clock.wait(0.7).then(() => audio.music("none")));
    for (const e of cookies.all) {
      e.look.flee = true;
      side(clock.wait(Math.random() * 0.8).then(() => e.a.go([[1.5 + Math.random(), 10.6], [1.6, 13], [Math.random() * 12 - 4.5, 15 + Math.random() * 2.4]], 6.5, { ease: 3, turn: 8 })));
    }
    // 3 heroes, 1 after the other.
    for (const [i, t] of turrets.entries()) {
      await clock.wait(i ? 0.22 : 0.45);
      t.model.glove(0);
      t.model.bow(0);
      g.sfx("pfft", t, { pitch: 1 - i * 0.12 });
      side(clock.tween(1.1, (k) => {
        t.pose.power = 1 - k;
        t.flat = tags[i]!.flat = Math.max(0.01, k);
      }));
    }
    await clock.wait(0.2);
    side(speak(cloud, "s.limp", { look: "speech" }));
    await heard(read);
    await clock.until(() => !reading());
  }

  // ---------------------------------------------------------------- 7: only snow
  async function silence(): Promise<void> {
    audio.music("wind");
    canvas.style.transition = g.calm ? "none" : "filter 0.9s";
    canvas.style.filter = "grayscale(0.9) contrast(1.1) brightness(0.85)";
    view("dark", 2.6);
    // The wind takes it along. Nobody waves.
    each((dt) => {
      if (cloud.gone) return false;
      goal.x -= dt * 26;
      goal.y += dt * 1.2;
      if (cloud.x < -34) cloud.remove();
    });
    await rest(0.8, 0.35);
    await heard(shout("s.turn1", "bad"));
    g.sfx("step");
    await clock.until(() => !reading());
    claim = "enemy";
    await heard(shout("s.turn2", "bad"));
  }

  // ---------------------------------------------------------------- 8: yours
  async function arrival(): Promise<void> {
    const [x, z] = MAC;
    view("mac", 0.7);
    const mac = add("core", yourMac(), x, z, 0.72);
    mac.pose.phase = 0;
    mac.lift = 34;
    g.sfx("whoosh", mac, { pitch: 0.7 });
    claim = null;
    await clock.tween(0.55, (k) => (mac.lift = 34 * (1 - k)), (k) => k * k);
    mac.lift = 0;
    // The first thing tonight that is heavy.
    cast.land(mac);
    shake(0.7);
    g.sfx("crash", mac, { gain: 0.5, word: "" });
    g.fx.dust("snow", ground(x, z), { count: 60, spread: 1.6, speed: 5, up: 4 });
    if (!g.calm) g.fx.beam(ground(x, z, 0), ground(x, z, 26), PALETTE.teal, 3, 0.8);
    side(clock.tween(0.3, (k) => (mac.squash = 1 - Math.sin(k * Math.PI) * 0.3)));
    side(mac.to({ phase: 1 }, 0.8));
    g.sfx("powerup", mac);
    canvas.style.filter = "none";
    side(fade({ ...CALM, aurora: 1 }, 0.9));
    audio.worn(0);
    audio.intensity(1);
    audio.music("owned");
    claim = "yours";
    for (const [i, r] of [30, 22, 12].entries()) side(clock.wait(i * 0.14).then(() => g.fx.ring(ground(x, z, 0.2), r, PALETTE.teal, 1.1)));
    side(clock.wait(0.2).then(junk));
    // Above the Mac, not in front of it: this is what he has to see.
    const words = w("s.mac");
    side(text("mac", words, (s) => {
      g.shouts.rise(words.toUpperCase(), mac.head(1.1), "yours", g.phone ? 0.46 : 1, s / 0.62);
      hud.read(words);
    }, undefined, 0, true));
    // This is the picture that he has to keep: the first thing tonight that is his.
    await rest(1.3, 0.9);
    await heard(tell("s.mac2"));
    claim = null;
  }
  /** Everything that was rented flies away, as balloons do. */
  function junk(): void {
    g.sfx("whoosh");
    [...turrets, ...tags].forEach((a, i) => {
      const { x, z } = a;
      const wild = Math.random() * 6;
      side(clock.wait((i % 3) * 0.1).then(() => {
        g.sfx("suck", a, { pitch: 0.6 + Math.random() * 0.6, word: "" });
        return clock.tween(1.3, (k) => {
          a.flat = 0.5 * (1 - k);
          a.lift = k * k * 26;
          a.x = x + Math.sin(k * 15 + wild) * 3 * k;
          a.z = z + Math.cos(k * 13 + wild) * 3 * k;
          a.roll = k * 14;
          a.scale = 1 - k * 0.6;
        }, linear);
      }).then(() => a.remove()));
    });
  }

  // ---------------------------------------------------------------- 9: now it works
  async function justice(): Promise<void> {
    // The camera goes on, and half a sentence at the edge helps nobody.
    g.shouts.clear();
    view("home", 0.9);
    audio.intensity(2);
    // They thought that nobody was home.
    for (const e of thieves) side(e.a.hop(0.9, 0.3));
    // A NO needs somebody in the picture who hears it.
    await clock.wait(0.35);
    let said = 0;
    let home = 0;
    press = (x, y) => {
      const e = nearest(x, y);
      if (!e) return poke(x, y);
      hand.show(null);
      e.caught = true;
      side(no(e, said++).then(() => void home++));
    };
    button(w("word.you"), "teal", w("s.tap_them"));
    hand.show(onThief);
    for (let i = 0; i < LOOT.length; i++) {
      if (!(await clock.until(() => said > i, (i ? PATIENCE.chaseNext : PATIENCE.chase) * pace))) press();
    }
    press = null;
    button(null);
    await clock.until(() => home === LOOT.length);
    // Nobody else shuts it tonight.
    await clock.tween(0.26, (k) => world.gate(1 - k), inCubic);
    g.sfx("clack", GATE, { pitch: 0.7 });
    g.sfx("place", GATE, { gain: 0.8, word: "" });
    shake(0.4);
    g.fx.ring(ground(GATE.x, GATE.z), 5, PALETTE.teal, 0.7);
    g.fx.dust("snow", ground(GATE.x, GATE.z), { count: 26, spread: 1.4 });
  }
  /** 1 NO, and it is enough. n = how many he has said before. */
  async function no(e: Thief, n: number): Promise<void> {
    g.sfx("no", e.a, { pitch: 1 + n * 0.12 });
    let there = false;
    const up = e.a.head(6);
    g.shouts.throw(w("word.you"), up, () => e.a.head(0.2), { size: 2, seconds: 0.12, hold: 0.55, hit: () => (there = true) });
    await clock.until(() => there, 0.2);
    e.a.halt();
    e.look.hit = 0;
    const thing = e.thing;
    e.thing = null;
    shake(0.42);
    g.sfx("hit", e.a, { pitch: 1 + n * 0.12 });
    g.fx.ring(ground(e.a.x, e.a.z, 0.2), 4.2, PALETTE.teal, 0.45);
    g.fx.dust("snow", ground(e.a.x, e.a.z), { count: 26, spread: 0.8, speed: 4 });
    // The cookies beside him have seen it.
    const away = e.a.x < 1 ? -1 : 1;
    for (const c of cookies.all) if (Math.hypot(c.a.x - e.a.x, c.a.z - e.a.z) < 5 && !c.look.bare) leaves(c, c.a.x < 1 ? -1 : 1, 0.1 + Math.random() * 0.2);
    side(e.a.hop(0.8, 0.3).then(() => leaves(e, away, 0)));
    if (!thing) return;
    const from = { x: thing.x, z: thing.z, y: thing.lift };
    await clock.tween(0.85, (k) => {
      thing.x = lerp(from.x, HAUS.x, k);
      thing.z = lerp(from.z, 2, k);
      thing.lift = lerp(from.y, 1.2, k) + Math.sin(k * Math.PI) * 5.5;
      thing.roll = k * Math.PI * 2 * -away;
      thing.scale = THING * (1 - 0.35 * k * k * k);
    }, smooth);
    thing.remove();
    const door = ground(HAUS.x, 2.6, 1.4);
    g.fx.dust("glint", door, { count: 24, spread: 0.6 });
    g.fx.ring(ground(HAUS.x, 3, 0.2), 3, PALETTE.teal, 0.4);
    g.sfx("crystal", door, { pitch: 1 + n * 0.12 });
    side(clock.tween(0.4, (k) => (world.mood.haus = 1 + Math.sin(k * Math.PI) * 0.5)));
  }
  /** They go home. Not proud. */
  function leaves(e: Extra, way: number, after: number): void {
    e.look.bare = e.look.flee = true;
    side(clock.wait(after).then(() => e.a.go([[way * 26, 15 + Math.random() * 2.4]], 10, { ease: 6, turn: 12 })).then(() => e.a.remove()));
  }

  // ---------------------------------------------------------------- the end is the beginning
  async function promise(): Promise<void> {
    g.shot("play", 2);
    audio.intensity(3);
    await clock.until(() => !reading());
    const patience = PATIENCE.go * pace;
    const words = w("s.ready");
    side(text("line", words, (s) => hud.say(words, s), hud.hush, patience, true));
    let go = false;
    // The most important line of the story. A fast finger may not press it away. It stays above the button, so nobody has to look at an empty street until he has read it.
    await rest(1.7 * pace, 0.9);
    button(w("s.go"), "teal");
    const from = clock.t;
    press = (x, y) => {
      // Only the button or a key goes on. A finger in the snow may still play.
      if (x !== undefined) return poke(x, y);
      go = true;
    };
    each(() => {
      if (go) return false;
      hud.actionFill(Math.min(1, (clock.t - from) / patience));
    });
    await clock.until(() => go, patience);
    press = null;
    g.sfx("ready");
    g.fx.ring(ground(HAUS.x, 3, 0.2), 24, PALETTE.teal, 0.8);
    await fade(before, 0.35);
  }

  // ---------------------------------------------------------------- after it
  function tidy(): void {
    if (g.room === edges) g.room = room;
    hand.remove();
    root.classList.remove("goes");
    for (const a of mine) a.remove();
    units.free();
    // Somebody has begun another part already. Everything else belongs to that one now.
    if (g.clock !== clock) return;
    for (const off of loops) off();
    g.on = {};
    button(null);
    hud.hush();
    hud.big("");
    hud.dropTag();
    g.fx.clear();
    g.shouts.clear();
    canvas.style.transition = canvas.style.filter = "";
    world.gate(0);
    world.clearMarks();
    Object.assign(world.mood, before);
  }
}
