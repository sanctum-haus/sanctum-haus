// The desk of the owner: /council/desk/#key. What guests said, what the seats in the house answered, and 2 buttons.
// 4 seats think behind the owner's own plans at Anthropic, Google and xAI. They hear the words of a guest only when the owner
// has read them here and says yes. To open this page says nothing: only a button does.
import type { Desk, Times } from "../../functions/api/council.ts";
import { readRow, type Row } from "./law.ts";
import { keysOf, lock, print, unlock, type Keys } from "./lock.ts";
import { by, caller, clock, comesBack, date, make, Watch, whyOf, type Call } from "./mailbox.ts";
import { Table } from "./table.ts";
import { keepDesk, readDesk, SORRY } from "./words.ts";

let key = "";
let keys: Keys;
let call: Call;

/** Something on the desk has moved. For 1 second no button works: a finger on its way to one paper must not say yes to another. */
let calm = 0;
function settle(): void {
  by("papers").inert = true;
  clearTimeout(calm);
  calm = window.setTimeout(() => (by("papers").inert = false), 1_000);
}

class Paper {
  readonly box = make("article", "paper");
  private readonly table = new Table(true);
  private readonly buttons = make("div", "yes-no");
  private readonly state = make("p", "state");
  private readonly more = make("details");
  private id: string;
  private text: string;
  private told = "Your council thinks.";
  waits = false;
  works = false;
  constructor(q: Times, row: Row) {
    this.id = q.id;
    this.text = row.text;
    this.more.append(make("summary", "", "The answers"), this.table.box);
    this.buttons.append(this.button("Ask my council", true), this.button("Not this one", false));
    this.box.append(make("p", "from", `${row.guest}, ${date(q.asked)}, ${clock(q.asked)}`), make("p", "asked", row.text), this.state, this.buttons, this.more);
  }
  news(q: Times & { said: number }, row: Row): void {
    this.waits = q.held > 0 && !q.done && !q.said;
    this.works = !q.done && (q.taken > q.held || q.said > 0);
    this.table.show(q, row.seats, row.flags, row.last);
    this.buttons.hidden = !this.waits;
    this.more.hidden = !row.seats.size;
    this.say(this.works ? this.told : this.table.sum.textContent!);
  }
  private say(text: string): void {
    this.state.textContent = text;
  }
  private button(text: string, yes: boolean): HTMLButtonElement {
    const b = make("button", yes ? "yes" : "no", text);
    b.type = "button";
    b.addEventListener("click", () => void this.word(yes));
    return b;
  }
  private async word(yes: boolean): Promise<void> {
    this.buttons.hidden = true;
    this.say("...");
    settle();
    try {
      // The yes belongs to these words, and the house looks if it asks the same ones.
      const words = JSON.stringify({ yes, of: await print(this.text) });
      await call({ do: "word", id: this.id, words: await lock(keys, `word ${this.id}`, words) });
      this.waits = false;
      if (!yes) this.told = "The 4 will not hear it.";
      this.say(this.told);
    } catch (e) {
      this.buttons.hidden = whyOf(e) === "gone";
      this.say(SORRY[whyOf(e)]);
    }
    count();
    watch.wake();
  }
}
const papers = new Map<string, Paper>();
/** Below everything that waits: a new one never takes the place of what the owner reads, and what waits longest stands on top. */
function lay(box: HTMLElement): void {
  const last = [...papers.values()].filter((p) => p.waits).at(-1);
  if (last) last.box.after(box);
  else by("papers").prepend(box);
}
function count(): void {
  const n = [...papers.values()].filter((p) => p.waits).length;
  by("waits").textContent = n ? `${n} ${n === 1 ? "waits" : "wait"} for your word` : papers.size ? "Nothing waits for you." : "Nobody has said anything yet.";
}

let last = 0;
const watch = new Watch(async () => {
  let d: Desk;
  try {
    d = await call<Desk>({ do: "see", since: last });
  } catch (e) {
    const why = whyOf(e);
    by("waits").textContent = SORRY[why];
    return comesBack(why) ? 3_000 : -1;
  }
  if (!last) keepDesk(key, () => localStorage);
  last = d.news;
  if (d.rows.length) settle();
  for (const q of d.rows.sort((a, b) => a.asked - b.asked)) {
    const row = await unlock(keys, `desk ${q.id}`, q.words).then(readRow).catch(() => null);
    if (!row) continue; // Not from the house.
    const paper = papers.get(q.id) ?? new Paper(q, row);
    if (!papers.has(q.id)) lay(paper.box);
    papers.set(q.id, paper);
    paper.news(q, row);
  }
  by("asleep").hidden = d.awake;
  count();
  return [...papers.values()].some((p) => p.works) ? 3_000 : 20_000;
});

async function open(): Promise<void> {
  key = readDesk(location.hash, () => localStorage);
  if (!key) return void (by("waits").textContent = "This desk opens with the link of the owner. Open that link once on this device, and the device remembers it.");
  keys = await keysOf(key);
  call = caller(keys.door);
  await watch.start();
}
addEventListener("hashchange", () => location.reload());
void open();
