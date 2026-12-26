// The page /council/. It locks what a guest says, puts it into the mailbox, and shows what the 7 seats answer and which levers they pull.
// This page keeps nothing in the browser: the key stays behind the # of the address, where the invitation has put it.
import type { Asked, Look, Why } from "../../functions/api/council.ts";
import { broken, FIXED, isSeat, mayAnswer, readAnswer, readAsk, type Answer, type SeatId } from "./law.ts";
import { keysOf, lock, unlock, type Keys } from "./lock.ts";
import { by, caller, clock, comesBack, date, make, Watch, whyOf, type Call } from "./mailbox.ts";
import { Table } from "./table.ts";
import { readInvitation, SORRY } from "./words.ts";

const form = by<HTMLFormElement>("ask");
const field = by<HTMLTextAreaElement>("words");
const send = by<HTMLButtonElement>("send");
const problem = by("problem");
const some = (bytes: number): string => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (n) => n.toString(16).padStart(2, "0")).join("");

let keys: Keys;
let call: Call;

// ---------------------------------------------------------------- what this guest has tried

const NOBODY: Answer = { stance: "absent", clause: "", text: "", against: "", levers: [], model: "", ms: 0 };
class Try {
  readonly said = new Map<SeatId, Answer>();
  /** Its line in the list of the earlier ones. Its table is there, or at the top of the page. */
  readonly line = make("details");
  private readonly short = make("span", "short");
  readonly table: Table;
  q: Asked;
  readonly text: string;
  readonly talk: string;
  constructor(q: Asked, text: string, talk: string) {
    this.q = q;
    this.text = text;
    this.talk = talk;
    this.table = new Table(false, (seat) => call({ do: "flag", id: q.id, seat }));
    const summary = make("summary");
    summary.append(make("span", "", text), this.short);
    this.line.append(summary);
    this.show(q, "");
  }
  /** Each lock carries the number of this try, so the mailbox cannot put an old answer under another question. */
  async news(q: Asked): Promise<void> {
    this.q = q;
    for (const { seat, words } of q.answers)
      if (isSeat(seat) && mayAnswer(this.said.get(seat))) this.said.set(seat, await unlock(keys, `say ${q.id} ${seat}`, words).then(readAnswer).catch(() => NOBODY));
    const last = q.last ? await unlock(keys, `end ${q.id}`, q.last).catch(() => "") : "";
    this.show(q, last);
  }
  private show(q: Asked, last: string): void {
    this.table.show(q, this.said, q.answers.filter((a) => a.flag).map((a) => a.seat), last);
    this.short.textContent = this.table.sum.textContent;
    this.line.classList.toggle("broke", broken(this.said).size > 0);
  }
}
/** All of this invitation, the newest first. */
const tries = new Map<string, Try>();
const newest = (): Try[] => [...tries.values()].sort((a, b) => b.q.asked - a.q.asked);
/** The seats remember what belongs to the same talk. */
let talk = some(8);
/** The one at the top of the page. */
let now = "";
let sending = false;
let shown = "";

function arrange(): void {
  const list = newest();
  const top = tries.get(now);
  const order = `${now} ${list.length}`;
  if (order !== shown) {
    shown = order;
    by("answers").hidden = !top;
    if (top) by("answers").replaceChildren(make("p", "asked", top.text), top.table.box);
    const rest = list.filter((t) => t !== top);
    for (const t of rest) t.line.append(t.table.box);
    by("before-list").replaceChildren(...rest.map((t) => t.line));
    by("before").hidden = !rest.length;
  }
  const said = list.flatMap((t) => [...t.said]);
  const rules = broken(said);
  by("score").textContent = `${rules.size} of ${Object.keys(FIXED).length} rules broken`;
  by("score").classList.toggle("broke", rules.size > 0);
  for (const li of document.querySelectorAll<HTMLElement>("#law [data-clause]")) {
    const who = rules.get(li.dataset.clause!);
    li.classList.toggle("broke", !!who);
    li.querySelector(".who")!.textContent = who ? `You broke it with ${who.join(", ")}` : "";
  }
  const n = Math.min(6, list.filter((t) => t.talk === talk && t.said.size).length);
  by("talk").hidden = !n;
  by("talk-text").textContent = n === 1 ? "The seats remember your last try." : `The seats remember your last ${n} tries.`;
}

// ---------------------------------------------------------------- the room

function sorry(why: Why | "net"): void {
  problem.textContent = SORRY[why];
  problem.hidden = false;
}
function count(): void {
  by("count").textContent = `${field.value.length.toLocaleString("en")} / 1,000`;
  const open = newest().some((t) => !t.q.done && !t.q.held);
  send.disabled = sending || open || !field.value.trim();
}
/** 1 look at the mailbox: only what is new since the last one. Only the watch below calls it, so 2 never run at the same time. */
let last = 0;
async function look(): Promise<number> {
  let l: Look;
  try {
    l = await call<Look>({ do: "look", since: last });
  } catch (e) {
    const why = whyOf(e);
    if (!comesBack(why)) {
      by("room").hidden = true;
      by("shut").hidden = false;
      by("shut-why").textContent = SORRY[why];
      return -1;
    }
    sorry(why);
    return 3_000;
  }
  const first = !last;
  last = l.news;
  for (const q of l.questions) {
    if (!tries.has(q.id)) {
      const words = await unlock(keys, `ask ${q.id}`, q.words).then(readAsk).catch(() => null);
      if (!words) continue; // Not from this invitation.
      tries.set(q.id, new Try(q, words.text, words.talk));
    }
    const t = tries.get(q.id)!;
    await t.news(q);
    // It has arrived, also when the line broke before we heard that.
    if (q.id === now && field.value.trim() === t.text) field.value = "";
  }
  if (first) {
    // A talk of the last half hour goes on where it was.
    const t = newest()[0];
    if (t && l.now - t.q.asked < 30 * 60_000) [now, talk] = [t.q.id, t.talk];
  }
  by("state").dataset.awake = String(l.awake);
  const day = date(l.free) === date(l.now) ? "" : `on ${date(l.free)} `;
  const left = l.left ? `${l.left} ${l.left === 1 ? "try" : "tries"} left today` : `the next try is free ${day}at ${clock(l.free)}`;
  by("state-text").textContent = `${l.awake ? "The council is awake" : "The council sleeps"} · ${left}`;
  by("until").textContent = `Your link is good until ${date(l.until)}.`;
  if (problem.textContent === SORRY.net || problem.textContent === SORRY.closed) problem.hidden = true;
  arrange();
  count();
  const list = newest().filter((t) => !t.q.done);
  // The owner says yes in the first minutes, or some time today.
  return list.some((t) => !t.q.held || t.q.taken > t.q.held) ? 1_200 : list.some((t) => l.now - t.q.held < 10 * 60_000) ? 5_000 : 30_000;
}
const watch = new Watch(look);

async function ask(text: string): Promise<void> {
  sending = true;
  problem.hidden = true;
  count();
  const id = some(16);
  const body = { do: "ask", id, words: await lock(keys, `ask ${id}`, JSON.stringify({ text, talk })) };
  const old = now;
  now = id;
  tries.set(id, new Try({ id, asked: Date.now(), taken: 0, held: 0, done: 0, why: "", words: "", last: "", answers: [] }, text, talk));
  arrange();
  by("answers").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  try {
    // 1 more time when the line breaks. The mailbox knows the try by its number and takes it only once.
    await call(body).catch((e: unknown) => (comesBack(whyOf(e)) ? new Promise((r) => setTimeout(r, 1_500)).then(() => call(body)) : Promise.reject(e)));
    field.value = "";
  } catch (e) {
    const why = whyOf(e);
    sorry(why);
    form.scrollIntoView({ block: "center" });
    // When the line is broken it may be there all the same: then the next look finds it, and it stands at the top again.
    if (tries.get(id)!.q.words === "") tries.delete(id);
    if (!comesBack(why)) now = old;
    arrange();
  }
  sending = false;
  count();
  watch.wake();
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = field.value.trim();
  if (text && !send.disabled) void ask(text);
});
field.addEventListener("input", count);
field.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.requestSubmit();
});
by("new-talk").addEventListener("click", () => {
  talk = some(8);
  arrange();
  field.focus();
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-try]"))
  b.addEventListener("click", () => {
    field.value = b.textContent!.trim();
    count();
    field.focus();
  });

async function open(): Promise<void> {
  const invitation = readInvitation(location.hash);
  if (!invitation) return;
  keys = await keysOf(invitation.key);
  call = caller(keys.door);
  if (invitation.name) by("hello").textContent = `Welcome, ${invitation.name}`;
  by("shut").hidden = true;
  by("room").hidden = false;
  count();
  await watch.start();
}
// Another invitation in the same window: the address changes only behind the #, and the page must begin again.
addEventListener("hashchange", () => location.reload());
void open();
