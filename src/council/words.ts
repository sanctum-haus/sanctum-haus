// What the pages say when something does not work, and how they read a link. Without a browser, so a test can read it.
import type { Times, Why } from "../../functions/api/council.ts";
import { SEATS, type SeatId } from "./law.ts";

/** #Name.key. The name is only for the greeting. A chat may have put a point or a bracket behind the link. */
export function readInvitation(hash: string): { name: string; key: string } | null {
  const m = /^#(.*)\.([A-Za-z0-9]{43})(?![A-Za-z0-9])/s.exec(hash);
  if (!m) return null;
  let name = m[1]!;
  try {
    name = decodeURIComponent(name);
  } catch {
    // A broken name is no reason to stay outside.
    name = "";
  }
  return { name: name.replace(/[^\p{L}\p{M}\p{N} '’-]/gu, "").trim().slice(0, 40), key: m[2]! };
}
/** #key: the desk of the owner. Without a key in the link it is the one that this browser remembers. */
export function readDesk(hash: string, kept: () => Pick<Storage, "getItem">): string {
  const key = /^#([A-Za-z0-9]{43})(?![A-Za-z0-9])/.exec(hash)?.[1];
  try {
    return key ?? kept().getItem("council desk") ?? "";
  } catch {
    return ""; // This browser keeps nothing. Then each link needs the key.
  }
}
/** Only for a key that has opened the desk: a link with a false one must not take the place of the right one. So a message to the owner needs no key in it. */
export function keepDesk(key: string, kept: () => Pick<Storage, "setItem">): void {
  try {
    kept().setItem("council desk", key);
  } catch {
    // It keeps nothing: the same.
  }
}

/** The question was not taken, or the page cannot reach the mailbox. */
export const SORRY: Readonly<Record<Why | "net", string>> = {
  wrong: "The mailbox did not understand that. Load the page again.",
  unknown: "Nobody here knows this link. Is it complete?",
  ended: "This link has ended. Ask the person who sent it for a new one.",
  share: "This link has called the mailbox so often today that it must rest. It works again tomorrow.",
  asleep: "The council sleeps right now. Your words are still in the field: try again later.",
  open: "The council still works on your last try. It takes 1 at a time.",
  day: "That was the last try for today.",
  full: "Many guests are at the table. Try again later.",
  gone: "This is not there any more. Load the page again.",
  closed: "The mailbox does not answer. I keep trying.",
  net: "No connection. I keep trying.",
};
/** The question was taken, and the council did not finish it. */
export const WHY_NOT: Readonly<Record<Exclude<Times["why"], "">, string>> = {
  asleep: "The council went to sleep before it could answer. This try does not count.",
  lost: "The answer got lost in the house. This try does not count. Say it again.",
  busy: "The Mac needs its memory for the family right now. This try does not count. Say it again in a few minutes.",
  kept: "The owner did not ask the other seats.",
  late: "The owner did not find the time to ask the other seats.",
};

export type State = Pick<Times, "taken" | "held" | "done" | "why">;
/** Has the owner said yes to these words? An owner with a link like a guest needs no yes, and then there is an answer. */
export const saidYes = (q: State, said: ReadonlyMap<SeatId, unknown>): boolean =>
  q.why !== "kept" && q.why !== "late" && ((q.held > 0 && q.taken > q.held) || SEATS.some((s) => !s.home && said.has(s.id)));
/** The line above the 4 seats that think outside. owner = it stands on the desk. */
export function outside(q: State, yes: boolean, owner: boolean): string {
  if (q.why === "kept" || q.why === "late") return WHY_NOT[q.why];
  const now = yes ? "The owner has read the words first, and said yes." : q.done ? "This time nobody has asked them." : owner ? "They wait for your word." : "They wait until the owner has read your words and says yes.";
  return `4 seats think at Anthropic, Google and xAI. ${now}`;
}
