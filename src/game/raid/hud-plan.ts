// What the buttons say, and to whom. No page here: so a test can ask it.
import type { Face, Rival } from "./parts";

/** Nobody of tonight is in front of him: only a rank, or he himself on another night. */
export const nobody = (next: Rival | null): boolean => !next || !!next.rank || !!next.old;

/** Whom would he pass with so many points? The friend who has dared him counts more than anybody behind him, and everybody counts more than he himself on another night. all: then nobody of tonight is in front of him. */
export function passes(score: number, sum: number, rival: (score: number) => Rival | null): { who: Rival | null; all: boolean } {
  let who: Rival | null = null;
  let next = rival(score);
  while (next && !next.rank && next.score <= sum) {
    if (!who || (!who.dare && !next.old)) who = next;
    next = rival(next.score);
  }
  return { who, all: !!who && !who.old && nobody(next) };
}

/** Does something that ends at this corner lie over his face? The score stands in the corner at the top left. */
export const hides = (corner: { right: number; bottom: number }, face?: Face | null): boolean => !!face && face.x - face.r < corner.right && face.y - face.r < corner.bottom;

/** Without the server he knows only the bots. Then nobody may tell him that he leads. shut: the raid of another day. */
export const leadWord = (live: boolean, shut = false): string => (!live ? "end.lead_bots" : shut ? "hud.lead_old" : "hud.lead");
/** The band under the picture. The panel beside the score names the next one in the same moment, so the 2 never say the same. */
export function cheers(was: Rival, next: Rival | null, you: boolean, live: boolean, shut = false): string {
  if (was.rank) return "hud.new_rank";
  if (was.dare) return "hud.pass";
  if (was.old) return "hud.pass_you";
  return next && nobody(next) ? leadWord(live, shut) : you ? "hud.pass_you" : "hud.pass";
}
/** Why the vote does not work now. */
export const noVote = (vote: number, wave: boolean): string => (vote >= 1 && !wave ? "hint.vote_wait" : "hint.vote_not");

/** loss: something is gone, so it goes first. spare: only when nothing else is to say. */
export type Weight = "loss" | "news" | "spare";
/** Seconds that each sentence has for itself, and so many may wait. */
const SAY = { least: 1.5, most: 3 } as const;
/** For somebody who listens. Without the list 3 messages in 1 second would kill each other, and he would hear only the last one. */
export function voice(put: (words: string) => void) {
  let left = 0;
  let said = "";
  let list: { words: string; weight: Weight }[] = [];
  const tick = (dt: number): void => {
    left -= dt;
    const next = left <= 0 && list.shift();
    if (!next) return;
    left = SAY.least;
    put((said = next.words));
  };
  return {
    tick,
    tell(words: string, weight: Weight = "news"): void {
      if ((left > 0 && words === said) || list.some((x) => x.words === words)) return;
      if (weight === "spare" && list.length) return;
      list = list.filter((x) => x.weight !== "spare");
      const at = weight === "loss" ? list.findIndex((x) => x.weight !== "loss") : -1;
      list.splice(at < 0 ? list.length : at, 0, { words, weight });
      // Too many? The oldest one is no news any more.
      if (list.length > SAY.most) list.splice(Math.max(0, list.findIndex((x) => x.weight !== "loss")), 1);
      tick(0);
    },
    clear(): void {
      left = 0;
      said = "";
      list = [];
    },
  };
}
