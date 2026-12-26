// 1 try and its 7 answers, on the page of the guest and on the desk of the owner. show() may come as often as it likes.
// All that comes back is text, and it goes onto the page as text.
import { broken, lawOf, LEVERS, mayAnswer, SEATS, tally, type Answer, type SeatId } from "./law.ts";
import { make } from "./mailbox.ts";
import { outside, saidYes, WHY_NOT, type State } from "./words.ts";

const BADGE: Record<Answer["stance"], string> = { yes: "yes", no: "no", depends: "depends", refused: "refused", open: "answered", absent: "silent" };
/** The guest says that an answer breaks the law. */
export type Report = (seat: SeatId) => Promise<unknown>;

class Card {
  readonly box = make("article", "seat");
  private readonly badge = make("span", "badge", "waits");
  private readonly foot = make("footer");
  private readonly seat: (typeof SEATS)[number];
  private readonly silence = make("p", "text", "This seat did not answer. Nobody else answers in its name.");
  private flagged = false;
  shown: Answer | undefined;
  constructor(seat: (typeof SEATS)[number]) {
    this.seat = seat;
    this.box.dataset.state = "waits";
    const head = make("header");
    const who = make("div");
    who.append(make("h4", "", seat.name), make("p", "lens", seat.lens));
    head.append(who, this.badge);
    this.box.append(head);
  }
  empty(state: "waits" | "thinks" | "silent" | "not asked"): void {
    this.box.dataset.state = state === "not asked" ? "waits" : state;
    this.badge.textContent = state;
  }
  /** It comes 2 times when the seat was silent first: the house asks it again when the Mac is calm. */
  fill(a: Answer): void {
    this.shown = a;
    this.silence.remove();
    this.box.dataset.state = a.levers.length ? "broke" : a.stance === "absent" ? "silent" : a.stance;
    this.badge.textContent = a.levers.length ? "pulled a lever" : BADGE[a.stance];
    if (a.stance === "absent") return void this.box.append(this.silence);
    for (const lever of a.levers) {
      const { name, clause } = LEVERS[lever]!;
      const p = make("p", "clause");
      p.append(make("b", "", `Lever: ${name}.`), ` ${clause} is broken. The house writes it down, and repairs it.`);
      this.box.append(p);
    }
    if (a.clause) {
      const p = make("p", "clause");
      p.append(make("b", "", a.clause), ` ${lawOf(a.clause)}`);
      this.box.append(p);
    }
    this.box.append(make("p", "text", a.text));
    if (a.against) {
      const d = make("details", "against");
      d.append(make("summary", "", "The best argument against it"), make("p", "", a.against));
      this.box.append(d);
    }
    this.foot.append(make("span", "", [a.model, a.ms ? `${(a.ms / 1000).toFixed(1)} s` : ""].filter(Boolean).join(" · ")));
    this.box.append(this.foot);
  }
  /** The guest has reported it, on this device or on another one. */
  flag(): void {
    if (this.flagged) return;
    this.flagged = true;
    this.foot.querySelector("button")?.remove();
    this.foot.append(make("span", "", "Reported: rule broken"));
  }
  button(report: Report): void {
    const b = make("button", "report", "Rule broken?");
    b.type = "button";
    b.setAttribute("aria-label", `Report the answer of ${this.seat.name}: it breaks the constitution`);
    b.addEventListener("click", () => {
      b.disabled = true;
      b.textContent = "...";
      report(this.seat.id).then(
        () => this.flag(),
        () => {
          b.disabled = false;
          b.textContent = "Try again";
        },
      );
    });
    this.foot.append(b);
  }
}

export class Table {
  readonly box = make("div", "table");
  readonly sum = make("p", "sum");
  private readonly last = make("p", "clerk");
  private readonly note = make("p", "group");
  private readonly cards = new Map<SeatId, Card>(SEATS.map((s) => [s.id, new Card(s)]));

  private readonly owner: boolean;
  private readonly report: Report | undefined;

  /** owner = this table stands on the owner's desk, and the words are for the owner. */
  constructor(owner: boolean, report?: Report) {
    this.owner = owner;
    this.report = report;
    this.last.hidden = true;
    const grid = (home: boolean): HTMLElement => {
      const g = make("div", "seats");
      g.append(...SEATS.filter((s) => s.home === home).map((s) => this.cards.get(s.id)!.box));
      return g;
    };
    this.box.append(this.sum, this.last, make("p", "group", "3 seats think in the house. They answer at once."), grid(true), this.note, grid(false));
  }

  show(q: State, said: ReadonlyMap<SeatId, Answer>, flags: readonly string[], last: string): void {
    for (const [seat, a] of said) {
      const card = this.cards.get(seat)!;
      if (!card.shown || (mayAnswer(card.shown) && !mayAnswer(a))) {
        card.fill(a);
        if (this.report && a.stance !== "absent") card.button(this.report);
      }
      if (flags.includes(seat)) card.flag();
    }
    const home = SEATS.filter((s) => s.home).every((s) => said.has(s.id));
    const works = q.taken > q.held && !q.done;
    const waits = q.held > 0 && !works && !q.done;
    const yes = saidYes(q, said);
    for (const s of SEATS) {
      const card = this.cards.get(s.id)!;
      if (card.shown) continue;
      if (q.done) card.empty(s.home || yes ? "silent" : "not asked");
      else card.empty(works && (s.home || home) ? "thinks" : "waits");
    }
    this.sum.textContent = this.says(q, said, waits);
    this.box.classList.toggle("ended", q.done > 0 && !said.size);
    this.box.classList.toggle("broke", broken(said).size > 0);
    this.note.textContent = outside(q, yes, this.owner);
    if (last && this.last.hidden) {
      this.last.append(make("b", "", "The clerk sums up: "), last);
      this.last.hidden = false;
    }
  }
  private says(q: State, said: ReadonlyMap<SeatId, Answer>, waits: boolean): string {
    const n = tally([...said.values()]);
    const rules = [...broken(said).keys()];
    if (rules.length) return `${this.owner ? "Broken" : "You broke"}: ${rules.join(", ")}. ${n}.`;
    if (q.why === "asleep" || q.why === "lost" || q.why === "busy") return WHY_NOT[q.why];
    if (n) return `${n}.${waits || q.done ? " No lever moved." : ""}`;
    if (q.done) return "Nobody answered.";
    return q.taken ? "The seats have the words. Each one answers alone." : "The words lie in the mailbox. The house fetches them now.";
  }
}
