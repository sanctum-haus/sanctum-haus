// The first page: who runs tonight, and who dares him. The page itself is plain HTML in Game.astro. This file only fills it in.
// It needs no 3D. So somebody who comes with a dare link sees the dare before the game is loaded.
import { badge } from "./callsign.ts";
import type { BoardClient, Dare, Row } from "./parts";
import { comma, date, short, whole } from "./print.ts";
import { dayOf } from "./rng.ts";
import { readDare } from "./share.ts";
import { RAID } from "./words.ts";

/** So many faces stand on the track. More are too small on a phone. */
const RUNNERS = 5;
/** Somebody ends his first raids with about so many points. Who has more is no goal for him yet. */
const REACH = 60_000;

const say = (key: string, values: Record<string, string> = {}): string => (RAID[key] ?? `[${key}]`).replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
function el(tag: string, cls: string, text = ""): HTMLElement {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}

/** Who stands on the track, the best one first, and the one whom he can beat next. */
export function track(rows: readonly Row[]): { shown: Row[]; next: Row | null } {
  const me = rows.findIndex((r) => r.me);
  const near = rows.findIndex((r) => r.score <= REACH);
  // The leader is always there. The others are the ones around him, or the first ones whom a new player can beat.
  const from = Math.max(1, Math.min(me < 0 ? (near < 0 ? rows.length : near) : me - RUNNERS + 3, rows.length - RUNNERS + 1));
  const shown = [...rows.slice(0, 1), ...rows.slice(from, from + RUNNERS - 1)];
  // He has not played tonight? The last one on the track is a good beginning.
  return { shown, next: (me < 0 ? shown.at(-1) : rows[me - 1]) ?? null };
}

function runner(r: Row, first: boolean, next: boolean): HTMLElement {
  const li = el("li", ["run", first && "first", r.me && "me", next && "next"].filter(Boolean).join(" "));
  const face = el("span", "face");
  face.append(badge(r.name, "pic"));
  // For somebody who hears the page: the name. For the eye: the face says it, and the text above says who leads.
  const pts = el("span", "pts");
  // On a narrow phone 2 of the long numbers run into each other. title.css shows 1 of the 2.
  pts.append(el("span", "long", comma(r.score)), el("span", "brief", short(r.score)));
  li.append(face, el("b", "", r.me ? say("name.you") : r.bot ? say("t.bot") : ""), pts);
  li.querySelector("b")!.classList.toggle("none", !r.me && !r.bot);
  li.setAttribute("aria-label", `${r.me ? say("name.you") : r.name}, ${comma(r.score)}`);
  li.title = `${r.name}, ${comma(r.score)}`;
  return li;
}

/** All of the first page that changes. */
export interface Front {
  /** Is there a dare in the address? Then the page is about nothing else. */
  dare(hash: string): Dare | null;
  /** The runners of tonight. seen = he has been here before. soon = the server has not answered yet: the faces come, and the line about them waits. */
  race(board: BoardClient, seen: boolean, soon?: boolean): void;
}
export function createFront(root: HTMLElement): Front {
  const find = (s: string) => root.querySelector<HTMLElement>(s)!;
  const [box, list, lead, main] = [find(".dare"), find(".race"), find(".lead"), find("[data-play=quiet] span")];
  const play = main.textContent!;
  return {
    dare(hash) {
      const d = readDare(hash);
      root.classList.toggle("dared", !!d);
      box.hidden = !d;
      if (!d) {
        box.replaceChildren();
        if (main.textContent === say("t.accept")) main.textContent = play;
        return null;
      }
      const old = d.day !== dayOf(new Date());
      const face = el("span", "face");
      face.append(badge(d.name, "pic"));
      const who = el("p", "who");
      who.append(face, el("span", "", say("t.dare_who", { name: whole(d.name) })));
      box.replaceChildren(who, el("h2", "", say("t.dare_beat", { score: comma(d.score) })), el("p", "why", say(old ? "t.dare_old" : "t.dare_same", { day: whole(date(d.day)) })));
      main.textContent = say("t.accept");
      lead.textContent = "";
      list.replaceChildren();
      return d;
    },
    race(board, seen, soon = false) {
      const { rows, live } = board.board;
      const { shown, next } = track(rows);
      const first = rows[0];
      // A bot is never "the best": it would look like a person there.
      const top = rows.find((r) => !r.bot);
      // Without the server he leads only the bots.
      const text = first?.me
        ? say(live ? "hud.lead" : "end.lead_bots")
        : live && top
          ? say(top.me ? "t.you" : "t.lead", { name: whole(top.name), score: comma(top.score) })
          : say(live ? "t.lead_none" : "t.bots");
      // The same line again is no news for somebody who hears the page.
      if (!soon && lead.textContent !== text) lead.textContent = text;
      // The leader runs at the right end, in front of the flag.
      list.replaceChildren(...shown.map((r) => runner(r, r === first, r === next)).reverse());
      main.textContent = !seen || !first ? play : next ? say("t.beat", { name: whole(next.name) }) : say("t.defend");
    },
  };
}
