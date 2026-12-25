// The end card. It has 1 job: "I want to play again". So the score comes first, then how near the next one is, then the
// 2 buttons. The board stands beside it, and the haus stays in sight. The real Sanctum comes last, calm and true.
import { LEAST, type NightRow, type Race, type RaceBoard, type RaceRow } from "./board.ts";
import { badge, newName } from "./callsign.ts";
import { RANKS, rankOf } from "./data.ts";
import { leadWord, nobody } from "./hud-plan.ts";
import type { BoardClient, Dare, End, EndOptions, Result, Rival, Row, Speak } from "./parts";
import { comma as fine, date, nights as split, row as signs, time, whole } from "./print.ts";
import { read } from "./replay.ts";
import { dateOf, dayOf, endOf, seedOf } from "./rng.ts";
import { dareLink, share, takesPictures, type Shared } from "./share.ts";
import { Raid } from "./sim.ts";
import { THINGS } from "./types.ts";
import { RAID } from "./words.ts";

/** Somebody who still says NO to thieves must not start the next raid, or leave, by mistake. Milliseconds. */
const GUARD = { again: 500, leave: 1_500 } as const;
/** Seconds until the score stands there. */
const COUNT = 1.5;
/** So many rows, and yours is in the middle of them. A high screen has room for more. */
const ROWS = { usual: 8, high: 10 } as const;
const HIGH = "(min-width: 1180px) and (min-height: 860px)";
/** "Only 900 points" is true when that is less than this part of the score. */
const NEAR = 0.25;
/** The pig is worth a line when it was more than this part of the score. */
const PIG = 0.1;
/** Who comes further than this wave without the pig hears about it, 1 time a day. The day stands under this key. */
const NO_PIG = 5;
const PIG_KEY = "haus.pig";
/** More lines than this nobody reads. */
const FACTS = 3;
/** The picture for the friend is drawn when the stamp and the medals stand still. Milliseconds. */
const REST = 1_200;
/** So many nights in a row are worth a line. */
const ROW = 2;
/** On a wide screen the card is 2 slabs with the haus between them. The same number stands in end.css. */
const WIDE = "(min-width: 1180px) and (min-height: 560px)";
const INSTALL = "https://sanctum.haus/install/";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, ...inside: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (name) e.className = name;
  e.append(...inside.filter((x) => x !== null));
  return e;
}
function button(name: string, label: string, press: () => void): HTMLButtonElement {
  const b = el("button", name, label);
  b.type = "button";
  b.addEventListener("click", press);
  return b;
}
/** Only our own shapes come in here, never a text of somebody else. */
function picture(name: string, box: number, inside: string): SVGSVGElement {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", `0 0 ${box} ${box}`);
  s.setAttribute("class", name);
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = inside;
  return s;
}

/** The feats, 24 x 24. Each one is a picture that works without its name. */
const MEDALS: Record<string, string> = {
  dawn: `<path d="M5 17a7 7 0 0 1 14 0z" fill="currentColor"/><path d="M2 20.500h20M12 3.500v3M4.500 7l2 2M19.500 7l-2 2M1.500 14h2M20.500 14h2"/>`,
  never: `<path d="M4 11.500 11.500 4H19a1 1 0 0 1 1 1v7.500L12.500 20z"/><circle cx="16" cy="8" r="1.300" fill="currentColor"/><path d="M3.500 3.500l17 17" stroke-width="2.600"/>`,
  all7: [[12, 12], [12, 4.5], [18.500, 8.200], [18.500, 15.800], [12, 19.500], [5.500, 15.800], [5.500, 8.200]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.700" fill="currentColor" stroke="none"/>`).join(""),
  perfect: `<path d="M12 2.800l2.800 6 6.500.8-4.800 4.500 1.300 6.500L12 17.300l-5.800 3.300 1.300-6.500L2.700 9.600l6.500-.8z" fill="currentColor"/>`,
  late: `<circle cx="12" cy="13.500" r="7.500"/><path d="M12 13.500V9M12 13.500l3 1.800M9.500 2.500h5M12 2.500V6M18.500 6.500l1.500 1.500"/>`,
  cat: `<path d="M4 20V6l4.500 3.500h7L20 6v14z" fill="currentColor"/><path d="M8.500 14v1.300M15.500 14v1.300M10.700 17.500l1.300.9 1.300-.9" stroke="#ffd36e"/>`,
  grandma: `<path d="M3 12.500 14.500 6 21 12.500V20H3z" fill="currentColor"/><path d="M4.500 16.200h15" stroke="#ffd36e"/><circle cx="14" cy="4" r="2" fill="currentColor" stroke="none"/>`,
  eyes: `<path d="M2 12s3.700-6 10-6 10 6 10 6-3.700 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3.200" fill="currentColor"/>`,
  combo: `<path d="M13.500 2 5 13.500h5.500L9 22l9.500-12.500H13z" fill="currentColor"/>`,
  early: `<path d="M4 9.500h4L17 4v16l-9-5.500H4z" fill="currentColor"/><path d="M20.500 9v6M7.500 15l1.500 5"/>`,
  // A haus with a heart: nothing is missing in it.
  whole: `<path d="M2.500 11.500 12 3l9.500 8.500"/><path d="M5 11.500V20.500h14V11.500L12 5.300z" fill="currentColor"/><path d="M12 18.200c-3.600-2.300-3.900-3.800-3.900-4.800a1.900 1.900 0 0 1 3.900-.7 1.900 1.900 0 0 1 3.900.7c0 1-.3 2.500-3.900 4.800z" fill="#ffd36e" stroke="none"/>`,
  // The pig, and a coin that falls into it.
  more: `<path d="M4 14c0-3.600 3.300-5.500 7.500-5.500 1.200 0 2.300.2 3.300.5l2.700-1.700v3.200c.8.7 1.400 1.500 1.700 2.500H21v3.500h-2.300c-.5.8-1.200 1.500-2.200 2V21h-3v-1.500h-3.500V21H7v-2.600c-1.900-1-3-2.500-3-4.400z" fill="currentColor"/><circle cx="11" cy="3.800" r="2.300" fill="currentColor" stroke="none"/><path d="M15.300 13.200v.1M9.300 11.300h3.400" stroke="#ffd36e"/>`,
  // A plug that is out, and the sparks.
  plug: `<path d="M7 11h10v3.500a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M9.300 11V6.500M14.700 11V6.500M12 19.500V22.500M3.500 5.500l2 1.700M20.500 5.500l-2 1.700M12 1.500v2"/>`,
};
/** The next rank stands at the end of the street when nobody else does. */
const GOAL = `<path d="M0 0H24V24H0Z" fill="#7a4a08"/><path d="M12 4.200l2.300 5 5.400.7-4 3.700 1 5.400L12 16.300 7.300 19l1-5.400-4-3.700 5.400-.7z" fill="#ffd36e"/>`;
const medal = (id: string): SVGSVGElement => picture("e-medal", 24, `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${MEDALS[id] ?? MEDALS.perfect}</g>`);

/** The board of the race knows more than parts.ts asks for. Any other board works too. */
const asRace = (b: BoardClient): Partial<Race> => b as Partial<Race>;

/** A sentence of the table, and what stands in it. */
type Line = [key: string, values: Record<string, string | number>];

/** What happened, in 1 title and 1 line. It says only what is true: who has lost everything does not own everything. */
export function story(r: Result): Line[] {
  const n = Math.max(0, r.wave - 1);
  const held: Line = [n > 1 ? "end.lost_text" : n ? "end.lost_1" : r.why === "stop" ? "end.stop_0" : "end.lost_0", { n }];
  if (r.why === "home") return [[r.dawns >= 3 ? "end.third" : r.left === THINGS.length ? "end.dawn" : "end.home", {}], ["end.bonus", { n: r.left, times: r.times.toFixed(1), points: fine(r.bonus) }]];
  if (r.why === "stop") return [["end.stop", {}], r.dawns ? ["end.dawn_text", { n }] : held];
  // Not everybody who takes things has a sentence of his own.
  const cause = `end.cause_${r.cause?.kind}`;
  return [[r.dawns ? "end.lost_dawn" : "end.lost", {}], cause in RAID ? [cause, { wave: r.wave }] : held];
}
/** GO HOME had offered him more than he has now. Whom would he have passed? The friend counts first, and then the best one. */
export function regret(r: Result, rows: readonly Row[], dare: Dare | null): Line[] {
  const { missed } = r;
  if (!missed || missed.score <= r.score) return [];
  const between = (x: { score: number }): boolean => x.score > r.score && x.score < missed.score;
  const who = dare && between(dare) ? dare : rows.filter((x) => !x.me && between(x)).sort((a, b) => b.score - a.score)[0];
  return [["end.missed", { wave: missed.wave, score: fine(missed.score) }], ...(who ? [["end.missed_pass", { name: whole(who.name) }] as Line] : [])];
}
/** Has he asked for more of them, in any wave? The pig may be gone, and then the points do not tell it. */
function fed(r: Result): boolean {
  try {
    return read(r.log).some((x) => x.c.k === "more");
  } catch {
    return true; // Nobody knows. Then nobody teaches him.
  }
}
/** 1 thing that he can do better, or the bill of the free turret. mayTeach is asked only when it is about the pig. */
export function lesson(r: Result, mayTeach: () => boolean): Line | null {
  if (r.wave > NO_PIG && !fed(r) && mayTeach()) return ["end.no_pig", {}];
  if (r.rentTook) return ["end.rent_things", { n: fine(r.rent), m: r.rentTook }];
  return r.rent ? ["end.rent", { n: fine(r.rent) }] : null;
}
/** What the server has said. Number 1 of the people is not the leader while a bot has more points. */
export function checked(place: number, score: number, rows: readonly Row[]): Line {
  const bots = rows.filter((x) => x.bot && x.score > score).length;
  return !place ? ["end.sent_low", {}] : place === 1 && bots ? ["end.sent_first", { n: bots }] : ["end.sent", { n: place }];
}
/** The raid after this one: everybody can know it, because the day makes it. It may have begun while he played. */
export function coming(say: Speak, day: string, now: Date): string {
  const at = endOf(day);
  if (at <= now) return say("end.new_raid");
  const g = new Raid(seedOf(dateOf(at)), true);
  // Who plays at 2 in the morning gets the next one on the same day.
  const when = say(at.toDateString() === now.toDateString() ? "end.today" : "end.tomorrow");
  return say(g.twist.id === "calm" ? "end.next_calm" : "end.next", { when, time: time(at), twist: say(`twist.${g.twist.id}`), name: say(`seat.${g.chair}`) });
}
/** The friend may not stand on the board, or with a worse run: only his link knows this one. Then he stands in the list without a place, because nobody has checked it. */
export function withFriend(rows: readonly RaceRow[], dare: Dare | null): RaceRow[] {
  const his = rows.find((x) => x.name === dare?.name);
  if (!dare || (his && (his.me || his.score >= dare.score))) return [...rows];
  rows = rows.filter((x) => x !== his);
  const at = rows.findIndex((x) => x.score <= dare.score);
  const friend: RaceRow = { n: 0, name: dare.name, score: dare.score, wave: 0, splits: dare.splits };
  return at < 0 ? [...rows, friend] : [...rows.slice(0, at), friend, ...rows.slice(at)];
}
/** So many lines: the leader, the friend, and the ones around you. gap: there are others between this line and the one above it. */
export function around(rows: readonly RaceRow[], most: number, friend?: string): { row: RaceRow; gap: boolean }[] {
  const at = rows.findIndex((x) => x.me);
  const from = Math.max(0, Math.min((at < 0 ? 0 : at) - Math.floor(most / 2), rows.length - most));
  const lines = rows.slice(from, from + most).map((_, i) => from + i);
  // The first line belongs to the leader.
  if (from > 0) lines[0] = 0;
  const his = rows.findIndex((x) => x.name === friend);
  if (his >= 0 && !lines.includes(his)) lines[his <= from ? 1 : lines.length - 1] = his;
  return lines.map((n, i) => ({ row: rows[n]!, gap: i > 0 && n > lines[i - 1]! + 1 }));
}
/** What he sends to a friend. The link comes behind it. 3 lines: a stranger must want to know more after 2 seconds. */
export const message = (say: Speak, r: Result): string => [say("end.dare_title", { day: date(r.day) }), signs(r.marks), say("end.dare_text", { score: fine(r.score) })].filter(Boolean).join("\n");

/** true = today nobody has told him about the pig. */
function mayTeach(): boolean {
  const today = dayOf(new Date());
  try {
    if (localStorage.getItem(PIG_KEY) === today) return false;
    localStorage.setItem(PIG_KEY, today);
  } catch {
    // A private window. Then he hears it again.
  }
  return true;
}

export function showEnd(root: HTMLElement, w: Speak, r: Result, o: EndOptions): End {
  const say = w;
  const off = new AbortController();
  const on = { signal: off.signal };
  const born = performance.now();
  const calm = o.calm;
  const race = asRace(o.board);
  const rank = rankOf(r.score);
  /** The points that he had to beat on all nights before. */
  const other = race.other?.(r.day) ?? 0;
  const again = (): void => {
    if (performance.now() - born > GUARD.again) o.again();
  };
  const leave = (): void => {
    if (performance.now() - born > GUARD.leave) o.leave();
  };
  /** The raid of an old day is over for everybody else. So the raid of tonight is the big button then. */
  const first = (): void => {
    if (!o.tonight) again();
    else if (performance.now() - born > GUARD.again) o.tonight();
  };

  // ---------------------------------------------------------------- the first slab: you

  const look = r.why === "home" ? "dawn" : r.why === "stop" ? "stop" : "lost";
  const [top, line1] = story(r).map(([key, values]) => say(key, values)) as [string, string];
  // Each sentence stays together: "Good morning." and then "The haus is still yours."
  const title = el("h2", "e-title", ...top.split(/(?<=\.) /).flatMap((s, i) => (i ? [" ", el("span", "", s)] : [el("span", "", s)])));
  title.id = "e-title";
  // A screen reader begins here, and not on a button that somebody presses by mistake.
  title.tabIndex = -1;
  const text = el("p", "e-text", line1);
  const digits = el("span", `e-digits${r.score >= 1e6 ? " long" : ""}`, calm ? fine(r.score) : "0");
  digits.setAttribute("aria-hidden", "true");
  const score = el("p", "e-score", el("small", "", say("end.score")), digits, el("span", "e-only", fine(r.score)));
  const print = el("span", "", say(`rank.${RANKS[rank]![1]}`));
  // Here and not in the CSS file: some browsers look for #e-ink inside of that file.
  print.style.filter = "url(#e-ink)";
  const stamp = el("p", "e-stamp", print);
  const ink = picture(
    "e-ink", 1,
    `<filter id="e-ink" x="-10%" y="-20%" width="120%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.500" result="d"/><feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.200"/><feComposite in="d" operator="in"/></filter>`,
  );
  /** 1 sign for each wave, night after night. The same row goes to the friend. */
  const night = el("div", "e-night", ...split(r.marks).flatMap((n) => [...[...n].map((c) => el("i", c)), ...(n.length === 10 && !n.endsWith("x") ? [el("i", "sun")] : [])]));
  night.setAttribute("role", "img");
  night.setAttribute("aria-label", say("end.marks", { n: [...r.marks].filter((c) => c === "o").length, all: r.marks.length }));
  night.hidden = !r.marks;
  /** The reason to press Again: this much was on the table. */
  const missed = el("p", "e-missed");
  const pig = r.pig >= r.score * PIG && r.pig > 0 && !regret(r, [], null).length ? el("p", "e-pig", say("end.pig", { n: fine(r.pig) })) : null;
  const street = el("div", "e-street");
  const near = el("p", "");
  const chase = el("div", "e-chase", street, near);
  const facts = el("ul", "e-facts");
  const feats = el("ul", `e-feats${r.feats.length > 4 ? " many" : ""}`, ...r.feats.filter((f) => f in MEDALS).map((f) => el("li", "", medal(f), el("span", "", say(`feat.${f}`)))));
  const tomorrow = el("p", "e-tomorrow");
  const main = el("section", "e-main", title, text, el("div", "e-top", score, stamp), missed, night, pig, chase, facts, r.feats.length ? feats : null, tomorrow);

  // ---------------------------------------------------------------- the 2 buttons

  const go = button("e-go", say(o.tonight ? "end.tonight" : "end.again"), first);
  const once = o.tonight ? button("e-once", say("end.again"), again) : null;
  const dare = button("e-dare", say("end.dare"), () => void send());
  // Nobody can be asked to beat nothing.
  dare.hidden = r.score < 1;
  const told = el("p", "e-told");
  told.setAttribute("role", "status");
  const bar = el("div", "e-bar", told, el("div", `e-acts${once ? " three" : ""}`, go, once, dare));
  /** 1 line above the buttons, for the eyes and for a screen reader. */
  const tell = (line: string, link?: string): void => {
    told.replaceChildren(line);
    if (!link) return;
    const box = el("input", "e-link");
    box.readOnly = true;
    box.value = link;
    box.setAttribute("aria-label", line);
    told.append(box);
    box.focus();
    box.select();
  };
  const after = (how: Shared, link: string): void => {
    if (how === "copied") tell(say("end.dare_copied"));
    else if (how === "show") tell(say("end.dare_show"), link);
  };
  /** His face and his score as a picture. It is ready before he presses: a phone shares only inside of the press itself. */
  let photo: File | null = null;
  async function takePhoto(): Promise<void> {
    photo = null;
    if (dare.hidden || !takesPictures()) return;
    const { name } = o.board;
    const made = await import("./postcard.ts").then((m) => m.postcard(say, r, name)).catch(() => null);
    // He may have another name by now.
    if (name === o.board.name) photo = made;
  }
  async function send(): Promise<void> {
    const link = dareLink(r, o.board.name);
    after(await share(link, message(say, r), photo), link);
  }

  // ---------------------------------------------------------------- how near is the next one

  /** 0 to 1: how far the count of the score is. The picture of the race moves with it. */
  let k = calm ? 1 : 0;
  let part = 1; // where you stand on the street, 0 to 1
  const move = (): void => {
    digits.textContent = fine(r.score * k);
    chase.style.setProperty("--k", String(part * k));
  };
  const named = (key: string, name: string, n: number): (Node | string)[] => say(key, { n: fine(n), name: "\n" }).split("\n").flatMap((t, i) => (i ? [el("b", "", name), t] : [t]));
  /** He was dared, and he has won. Then the next one stands in the lines below. */
  const beaten = o.dare !== null && r.score > o.dare.score;
  function gap(next: Rival): (Node | string)[] {
    const n = next.score - r.score;
    if (n <= 0) return named("hud.split_even", next.name, 0);
    return next.name === RAID["name.you"] ? [say("end.gap_best", { n: fine(n) })] : named(n < r.score * NEAR ? "end.close" : "end.not_yet", next.name, n);
  }
  /** Who is in front of him, without the friend. A rank, or himself on another night: then nobody of tonight is left. */
  const ahead = (): { next: Rival | null; leads: boolean } => {
    const next = o.board.rival(r.score, null);
    return { next, leads: nobody(next) };
  };
  /** The street from you to the next one. Who has nobody in front of him sees the next rank there, or the one behind him. */
  function drawChase(b: RaceBoard): void {
    const me = badge(o.board.name, "e-face e-you");
    const { next: near1, leads } = ahead();
    // Who was dared wants to know that first.
    const next: Rival | null = o.dare ?? near1;
    const line = beaten ? named("end.beaten", o.dare!.name, 0) : o.dare ? gap(o.dare) : leads ? [say(leadWord(b.live, late))] : gap(next!);
    const behind = next ?? b.rows.find((x) => !x.me && x.score < r.score) ?? null;
    const front = next !== null && next.score > r.score;
    // The street ends at the better one of the 2. Very near and very far must still look like 2 people.
    part = front ? Math.min(0.86, Math.max(0.04, r.score / next!.score)) : 1;
    const other = !behind ? null : next?.rank ? picture("e-face e-next", 24, GOAL) : badge(behind.name === RAID["name.you"] ? o.board.name : behind.name, "e-face e-next");
    if (other) other.style.setProperty("--at", String(front ? 1 : Math.min(0.86, Math.max(0.04, behind!.score / r.score))));
    chase.className = `e-chase${front && !leads ? "" : " won"}${leads && !o.dare ? " lead" : ""}`;
    street.replaceChildren(...[el("i", ""), other, me].filter((n) => n !== null));
    near.replaceChildren(...line);
    dare.classList.toggle("hot", beaten);
    move();
  }
  /** Chosen 1 time, so that it stays when the board comes. */
  const lore = regret(r, [], null).length ? null : lesson(r, mayTeach);
  function drawMissed(b: RaceBoard): void {
    missed.replaceChildren(...regret(r, b.day === r.day ? b.rows : [], o.dare).map(([key, values]) => el("span", "", say(key, values), " ")));
    missed.hidden = !missed.firstChild;
  }
  function drawFacts(): void {
    const list: (Node | string)[][] = [];
    const record = r.score > Math.max(o.best, other) && other > 0;
    // Nothing of another day is "tonight".
    if (record) list.push([say("end.ever_new")]);
    else if (r.score > o.best && !late) list.push([o.best ? say("end.new", { n: fine(o.best) }) : other ? say("end.ever", { n: fine(other) }) : say("end.first")]);
    const { next, leads } = ahead();
    // The friend stands above. Here is the one whom he can pass before him, or after him.
    if (o.dare && next && !next.rank && next.name !== o.dare.name && (beaten || next.score < o.dare.score)) list.push(gap(next));
    else if (leads && next && !next.rank && o.best) list.push(gap(next));
    const percent = race.beaten?.(r.score) ?? null;
    if (percent !== null && percent >= 10 && !leads && !late) list.push([say("end.beat", { n: percent })]);
    const up = RANKS[rank + 1];
    if (up) list.push([say("end.rank_up", { n: fine(up[0] - r.score), rank: say(`rank.${up[1]}`) })]);
    if (lore) list.splice(FACTS - 1, list.length, [say(...lore)]);
    facts.replaceChildren(...list.slice(0, FACTS).map((t, i) => el("li", i === 0 && (record || (r.score > o.best && !other && !late)) ? "new" : "", ...t)));
    const nights = race.streak?.(r.day) ?? 0;
    tomorrow.replaceChildren(...[nights >= ROW ? el("b", "", say("end.row", { n: nights })) : null, old ? null : el("span", "", coming(say, r.day, new Date()))].filter((x) => x !== null));
  }

  // ---------------------------------------------------------------- the second slab: everybody

  const list = el("ol", "e-rows");
  const note = el("p", "e-note");
  const tabs = el("div", "e-tabs");
  tabs.setAttribute("role", "group");
  const most = matchMedia(HIGH).matches ? ROWS.high : ROWS.usual;
  /** Its board is closed. */
  const old = race.open ? !race.open(r.day) : false;
  /** After 5 in the morning his raid is no longer "tonight", also when its board is still open. */
  const late = r.day !== dayOf(new Date());
  let all = false;
  const tab = (yes: boolean, label: string): HTMLButtonElement =>
    button("", label, () => {
      all = yes;
      drawRows();
    });
  const tonight = tab(false, late ? say("end.old_raid", { day: date(r.day) }) : say("end.board"));
  const nights = tab(true, say("end.board_all"));
  tabs.append(tonight, nights);

  const row = (n: string, name: string, points: number, small: string, kind: string): HTMLLIElement => {
    const place = el("span", "e-n", n);
    if (n) place.setAttribute("aria-label", say("end.place", { n }));
    return el("li", kind, place, badge(name), el("span", "e-name", whole(name), small ? el("small", "", small) : null), el("span", "e-points", fine(points)));
  };
  function drawRows(): void {
    const b = o.board.board as RaceBoard;
    const best: NightRow[] = b.all ?? [];
    nights.hidden = !best.length;
    if (!best.length) all = false;
    tonight.setAttribute("aria-pressed", String(!all));
    nights.setAttribute("aria-pressed", String(all));
    note.textContent = b.live ? "" : say("end.board_off");
    note.hidden = b.live;
    const rows = b.day === r.day ? withFriend(b.rows, o.dare) : [];
    // Bots have no place. Without a server nobody has one.
    list.classList.toggle("plain", !all && !rows.some((x) => x.n));
    if (all) return list.replaceChildren(...best.map((x, i) => row(String(i + 1), x.name, x.score, date(x.day), race.mine?.(x.day, x.name) ? "me sent" : "")));
    list.replaceChildren(
      ...around(rows, most, o.dare?.name).map(({ row: x, gap }) => {
        const wait = x.me && !x.sent && b.live && !old;
        const friend = !x.me && x.name === o.dare?.name;
        return row(x.n ? String(x.n) : "", x.name, x.score, x.bot ? "" : friend ? say("end.friend") : wait ? say("end.not_sent") : say("wave.n", { n: x.wave }), [x.me ? "me" : "", x.sent ? "sent" : "", x.bot ? "bot" : "", friend ? "friend" : "", gap ? "gap" : ""].join(" ").trim());
      }),
    );
  }

  // ---------------------------------------------------------------- your name on the board, only when you press

  const face = el("div", "e-who");
  const sign = el("div", "e-sign");
  let state: "ask" | "wait" | "done" | "bad" | "taken" | "early" | "many" = r.wave < LEAST ? "early" : "ask";
  let place = 0;
  /** The server takes his rows off just now. Whoever sends a new one in this moment would lose the button that takes it off. */
  let busy = false;
  /** Names that stand on the board already are left out. */
  function rename(): void {
    if (race.roll) race.roll();
    else o.board.name = newName();
    void takePhoto();
  }
  const put = button("e-put", say("end.send"), () => void sendRun());
  const roll = button("e-roll", say("end.sign_new"), () => {
    rename();
    state = "ask";
    draw();
  });
  const mark = el("i", "");
  const wait = el("p", "e-wait", say("end.sending"), el("span", "", mark));
  const said = el("p", "e-said");
  for (const p of [wait, said]) p.setAttribute("role", "status");
  /** The short promise stands there. The whole one is 1 press away, 1 thing in each line. */
  const privacy = el("details", "e-privacy", el("summary", "", say("end.sign_text"), " ", el("u", "", say("end.privacy_more"))), ...say("end.privacy").split(/(?<=\.) (?!So )/).map((s) => el("p", "", s)));
  sign.append(face, el("div", "e-acts", put, roll), wait, said, privacy);
  function drawSign(): void {
    const b = o.board.board as RaceBoard;
    const me = b.rows.find((x) => x.me);
    // A worse run than the one that stands there already would change nothing.
    const better = !me?.sent || r.score > me.score;
    sign.hidden = !b.live || old || r.score < 1 || ((state === "ask" || state === "early") && !better);
    face.hidden = state === "early";
    face.replaceChildren(badge(o.board.name), el("div", "", el("h3", "", say("end.sign")), el("b", "", o.board.name)));
    put.hidden = roll.hidden = busy || state === "wait" || state === "done" || state === "early";
    // The server counts the browser and not the name. Another name would not help him.
    if (state === "many") roll.hidden = true;
    privacy.hidden = state === "done" || state === "early";
    wait.hidden = state !== "wait";
    said.hidden = state === "ask" || state === "wait";
    said.className = `e-said ${state}`;
    said.textContent = state === "bad" ? say("end.sent_not") : state === "taken" ? say("end.taken") : state === "early" ? say("end.early") : state === "many" ? say("end.many") : say(...checked(me?.sent ? me.n : place, r.score, b.rows));
    gone.hidden = state === "wait" || !(stands() || heard.textContent);
    remove.hidden = !stands();
  }
  async function sendRun(): Promise<void> {
    const had = sign.contains(document.activeElement);
    state = "wait";
    heard.textContent = "";
    drawSign();
    mark.style.setProperty("--k", "0.05");
    const a = await (o.board as Race).send(r, o.board.name, (x) => mark.style.setProperty("--k", String(Math.max(0.05, x))));
    if (off.signal.aborted) return;
    state = a.ok ? "done" : (a.why ?? "bad");
    place = a.place;
    // Somebody else was quicker. He has a new name before he can be angry, and the button is still there.
    if (state === "taken") rename();
    draw();
    // The button that he has pressed is gone. The keyboard must not fall out of the card.
    if (had) (a.ok ? go : put).focus({ preventScroll: true });
    // While he played, others have come. Now the list may show them, and him between them.
    if (a.ok) void o.board.load(r.day).then(() => off.signal.aborted || draw());
  }

  // ---------------------------------------------------------------- and off again, also from an earlier night

  const remove = button("e-off", say("end.off"), () => void takeOff());
  const heard = el("p", "");
  heard.setAttribute("role", "status");
  const gone = el("div", "e-gone", remove, heard);
  /** Does a row of this browser stand on the board, also with a name that he had before? */
  const stands = (): boolean => o.board.board.live && (race.stands?.() ?? false);
  async function takeOff(): Promise<void> {
    if (busy) return;
    busy = true;
    drawSign();
    const ok = await o.board.off();
    busy = false;
    if (off.signal.aborted) return;
    const had = document.activeElement === remove;
    heard.textContent = say(ok ? "end.off_done" : "end.off_not");
    // He can change his mind: the button that sends stands there again.
    if (ok && state !== "early") state = "ask";
    draw();
    if (had && remove.hidden) (put.offsetParent ? put : go).focus({ preventScroll: true });
  }
  const side = el("section", "e-side", tabs, note, list, gone, sign);
  side.setAttribute("aria-label", say("end.board"));

  // ---------------------------------------------------------------- the real one

  const install = el("a", "e-install", say("end.install"));
  install.href = "/install/";
  const mac = button("e-mac", say("end.send_mac"), () => void share(INSTALL, say("end.real_text")).then((how) => after(how, INSTALL)));
  // Somebody on a Mac has it in front of him already.
  mac.hidden = !matchMedia("(pointer: coarse)").matches;
  const real = el("section", "e-real", el("h3", "", say("end.real")), el("p", "", say("end.real_text")), el("p", "e-needs", say("end.needs")), el("div", "e-links", install, mac, button("e-more", say("end.facts"), o.facts)));

  // ---------------------------------------------------------------- the whole card

  const x = button("e-x", "", leave);
  x.setAttribute("aria-label", say("hud.leave"));
  x.append(picture("", 24, `<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>`));
  const scroll = el("div", "e-scroll", main, side, real);
  scroll.addEventListener("scroll", () => card.classList.toggle("down", scroll.scrollTop > 6), { passive: true });
  const card = el("div", `e-veil ${look}${calm ? " calm" : ""}`, ink, scroll, bar, x);
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", title.id);
  card.addEventListener("click", (e) => {
    // The haus between the 2 slabs is "beside the card".
    if (e.target === card) leave();
    finish();
  });
  /** The pause of the page stands beside the cross: who cannot read beside something that moves stops the picture. */
  const pause = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".g-tools button")];
  // The keyboard works wherever the focus is: Enter = again, Escape = leave, and Tab stays in the card.
  document.addEventListener("keydown", (e) => {
    // The keys of the game sleep behind the card. Only P (stop the picture) and M (sound) go on.
    if (!/^(?:Tab|Enter|[pm])$/i.test(e.key)) e.stopPropagation();
    if (e.key === "Escape") return leave();
    const at = document.activeElement;
    if (e.key === "Enter" && !e.repeat && !(at instanceof HTMLElement && at !== root && root.contains(at) && at.matches("a, button, input, summary"))) {
      e.preventDefault();
      return first();
    }
    if (e.key !== "Tab") return;
    // From the title on: the 2 big buttons, the board, the real one, the pause and the cross. Then again from the start.
    // On a phone his name comes before the board: the focus goes the same way as the eye.
    const middle = matchMedia(WIDE).matches ? [scroll] : [sign, side, real];
    const inside = new Set(middle.flatMap((m) => [...m.querySelectorAll<HTMLElement>("a, button, summary")]));
    const stops = [...bar.querySelectorAll<HTMLElement>("button, input"), ...inside, ...pause(), x].filter((s) => s.offsetParent !== null);
    const i = stops.indexOf(at as HTMLElement);
    e.preventDefault();
    stops[i < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
  }, { ...on, capture: true });

  function draw(): void {
    drawChase(o.board.board as RaceBoard);
    drawMissed(o.board.board as RaceBoard);
    drawFacts();
    drawRows();
    drawSign();
  }

  // ---------------------------------------------------------------- the big moment

  let frame = 0;
  let later: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  /** The number stands. Now the stamp falls, and then the rest comes. A press anywhere brings it at once. */
  function finish(): void {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    k = 1;
    move();
    card.classList.add("set");
    later = setTimeout(() => void takePhoto(), REST);
  }
  function run(t: number): void {
    const at = Math.min(1, Math.max(0, (t - born) / 1000 / COUNT));
    if (at === 1) return finish();
    // Quick first, slow at the end: the last digits are the exciting ones.
    k = 1 - (1 - at) ** 3;
    move();
    frame = requestAnimationFrame(run);
  }

  draw();
  root.append(card);
  // It has to stand in the page before it can have the focus.
  title.focus({ preventScroll: true });
  if (calm) finish();
  else frame = requestAnimationFrame(run);
  // The first answer may be old. A new one changes the card only when it is still there.
  void o.board.load(r.day).then(() => {
    if (!off.signal.aborted && state !== "wait") draw();
  });

  return {
    root: card,
    insets() {
      if (!matchMedia(WIDE).matches) return { top: 0, right: 0, bottom: 0, left: 0 };
      return { top: 0, right: side.offsetWidth, bottom: real.offsetHeight, left: main.offsetWidth };
    },
    close() {
      off.abort();
      cancelAnimationFrame(frame);
      clearTimeout(later);
      card.remove();
    },
  };
}
