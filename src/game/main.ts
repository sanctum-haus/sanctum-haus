// The way through the game: the first page with a battle behind it, the story (1 time), the raid, the end card. Then the raid again.
import { hasSeen, isSlow, keepOpen, keepSlow, openRun, remember } from "./can";
import { Stop } from "./clock";
import { listen } from "./input";
import { letGo } from "./kit";
import { make, type Made } from "./make";
import { createBoard } from "./raid/board";
import { Bot, HABITS } from "./raid/bots";
import { showEnd } from "./raid/end";
import { createHud } from "./raid/hud";
import { startRaid, type Run } from "./raid/index";
import type { BoardClient, Dare, End, HudState, Points, Result } from "./raid/parts";
import { comma, date, whole } from "./raid/print";
import { dayOf, hash, seedOf } from "./raid/rng";
import { goesOn, readDare } from "./raid/share";
import { createSound } from "./raid/sound";
import { touch, type RaidKey } from "./raid/touch";
import { trial } from "./raid/trial";
import { createView } from "./raid/view";
import { RAID } from "./raid/words";
import type { Insets, Quality } from "./stage";
import { EN } from "./words";

export type Part = "title" | "trial" | "raid" | "end";

export interface Options {
  /** Less movement. By default the browser says what the visitor wants. */
  calm?: boolean;
  quality?: Quality;
  words?: Record<string, string>;
  /** A test steps the clock by itself. */
  manual?: boolean;
  /** Called when a part begins. The page shows its title only with "title". back = he was in the game, with his focus or with his keys. */
  part?(p: Part, back: boolean): void;
  /** 1 line for the first page: who leads tonight, or who has dared this visitor. soon = the bots are ready, and the server has not answered yet. */
  news?(text: string, soon: boolean): void;
  /** Somebody wants to read. */
  facts?(): void;
  /** The browser has taken the 3D away, or something broke. The game is over and has tidied up. plays = he was in it. text = 1 sentence for him. */
  lost?(plays: boolean, text: string): void;
  /** The part of the picture that the words of the first page cover. */
  room?(): Insets;
}
export interface Running {
  game: Made;
  readonly part: Part;
  /** The raid that runs, also behind the first page and behind the end card. */
  readonly run: Run | null;
  readonly board: BoardClient;
  /** Leaves the first page. Who has never been here sees the story first. */
  play(sound: boolean): void;
  /** The same for another part. The last wish counts. */
  go(p: Part): void;
  pause(yes: boolean): void;
  readonly paused: boolean;
  destroy(): void;
}

/**
 * Behind the first page nobody wants to see how a base is built. All 7 are there, and the battle is on: The Cloud hangs over the garden, or everybody comes at once.
 * Nobody votes there: it flashes, and this visitor has not asked for a game yet.
 */
const DEMO = { from: [{ wave: 10, second: 5 }, { wave: 11, second: 5 }], habits: [{ ...HABITS.best, votes: false }, { ...HABITS.good, votes: false }] } as const;
/** The battle behind the first page runs only so fast. On a big screen it would be restless. */
const CALM = 0.6;
/** Hints belong to the first 2 raids. */
const HINTS = 2;

export function start(root: HTMLElement, o: Options = {}): Running {
  const calm = o.calm ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = Math.min(innerWidth, innerHeight) < 620;
  /** What stood in the page before the game. All the rest goes away with the game. */
  const page = new Set<Element>(root.children);
  const g = make(root, { calm, quality: o.quality, words: { ...EN, ...RAID, ...o.words }, cells: small ? 80 : 110, flakes: calm ? 200 : small ? 500 : 900, shadow: small ? 1024 : 2048 });
  const canvas = root.querySelector<HTMLCanvasElement>("canvas.world")!;
  const { loop, audio } = g;
  /** The buttons of the story. The raid has its own ones. */
  const old = g.hud;

  let part: Part = "title";
  let wanted: Part | null = null;
  let paused = false;
  /** The window of the pause is open in the story. */
  let asking = false;
  let alive = true;
  /** The shaders are there. Until then nothing is drawn, and the still picture of the page stands in its place. */
  let ready = !!o.manual;
  /** What somebody has asked for before that. */
  let wish: (() => void) | null = null;
  const when = (f: () => void) => void (ready ? f() : (wish = f));
  /** Somebody wants the facts. The page shows them as soon as the game is back on its first picture. */
  let read = false;
  let run: Run | null = null;
  let end: End | null = null;
  let last: Result | null = null;
  let raids = 0;
  let demos = 0;
  const told = new Set<string>();
  const state: Pick<HudState, "sound" | "slow" | "keys"> = { sound: false, slow: isSlow(), keys: false };
  const board = createBoard();
  /** The day whose race stands on the first page. */
  let today = "";
  /** Nobody loses his points: not because the phone rings, and not because a browser runs out of memory. */
  function save(r: Points | null): void {
    if (r) board.keep(r);
    keepOpen(null);
  }
  // The browser has thrown a page away in the middle of a raid. This counts on this computer only, like every run that nobody has sent.
  save(openRun());
  let dare: Dare | null = readDare(location.hash);
  /** The dare that he has won already. Somebody who only leaves the raid after that is not dared again. */
  let beaten: Dare | null = null;
  /** The dare is over. To load the page again must not bring it back. */
  function forget(): void {
    dare = beaten = null;
    history.replaceState(null, "", location.pathname + location.search);
  }

  // ---------------------------------------------------------------- the sound
  function noise(yes: boolean): void {
    state.sound = yes;
    old.setTool("sound", yes);
    if (!yes) return audio.disable();
    // It takes a moment. Maybe there is a pause by then, or he wants silence again.
    audio.enable().then(() => (state.sound ? hush() : audio.disable()), () => noise(false));
  }
  /** Some browsers allow sound only inside a click. The click that began the game may be over when the game is here. */
  const wake = () => void (state.sound && !audio.on && noise(true));
  addEventListener("click", wake, true);
  /** No noise from a picture that nobody sees, and none in a pause. */
  const hush = () => audio.suspend(document.hidden || paused || !loop.seen);

  // ---------------------------------------------------------------- the parts of the raid
  const view = createView(g);
  const hud = createHud(
    root,
    g.w,
    {
      card: (s) => run?.buttons.card(s),
      vote: () => run?.buttons.vote(),
      call: () => run?.buttons.call(),
      more: () => run?.buttons.more(),
      pick: (i) => run?.buttons.pick(i),
      rent: () => run?.buttons.rent(),
      cancel: () => run?.buttons.cancel(),
      jar: () => run?.buttons.jar(),
      stop() {
        pause(false);
        run?.buttons.stop();
      },
      pause,
      sound: () => noise(!state.sound),
      slow() {
        state.slow = !state.slow;
        keepSlow(state.slow);
      },
      again: () => go("raid"),
      leave: () => go("title"),
    },
    { calm, icon: (s) => g.icon(s), rival: (score) => board.rival(score, dare) },
  );
  hud.show(false);
  const parts = { view, hud, sound: createSound(audio) };

  // ---------------------------------------------------------------- pause, and the way from part to part
  function facts(): void {
    if (part === "title") return o.facts?.();
    read = true;
    noise(false);
    go("title");
  }
  old.tools(
    { sound: [g.w("tool.sound_on"), g.w("tool.sound_off")], pause: [g.w("tool.pause"), g.w("tool.go_on")], skip: g.w("t.skip"), facts: g.w("tool.facts") },
    {
      sound() {
        noise(!state.sound);
        return state.sound;
      },
      pause: () => pause(!paused),
      skip: () => go("raid"),
      facts,
    },
  );
  const open = old.card;
  function pause(yes: boolean): void {
    if (paused === yes || (yes && part === "raid" && run?.raid.over)) return;
    paused = yes;
    old.setTool("pause", yes);
    hush();
    // In a raid the snow goes on falling. Only the clock of the raid stands still.
    if (part === "raid" && run) {
      run.paused = yes;
      if (!yes) root.focus({ preventScroll: true });
      return;
    }
    if (yes && part === "trial" && !old.open) void comeBack();
    else if (!yes && asking) {
      asking = false;
      old.closeCard();
    }
    if (o.manual) return;
    if (yes) loop.stop();
    else if (ready) loop.start();
  }
  async function comeBack(): Promise<void> {
    asking = true;
    const a = await open({
      title: g.w("hud.pause"),
      text: [g.w("hud.pause_text")],
      buttons: [
        { id: "on", label: g.w("hud.back"), main: true },
        { id: "leave", label: g.w("hud.leave") },
      ],
    });
    // A key, or another tool, has ended the pause already.
    if (!asking) return;
    asking = false;
    pause(false);
    if (a === "leave") go("title");
  }
  /** Ends what runs now. The next part begins as soon as the old one has let go. */
  function go(p: Part): void {
    if (!alive) return;
    wanted = p;
    pause(false);
    g.clock.stop();
    old.closeCard();
  }

  /** Ends the pictures of the raid that ran before. */
  let still: (() => void) | null = null;
  /** A raid that runs with the clock of this part. */
  function begin(s: Parameters<typeof startRaid>[2]): void {
    still?.();
    run?.end();
    const mine = (run = startRaid(g, parts, s, state));
    // Behind the first page somebody reads. So the battle runs slower there.
    still = g.clock.each((dt) => mine.tick(s.from ? dt * CALM : dt));
  }
  /** Behind the first page: a bot plays the raid of tonight, again and again. */
  function demo(): void {
    const n = demos++;
    begin({
      seed: seedOf(dayOf(new Date())), day: "", quiet: true, from: DEMO.from[n % DEMO.from.length], best: 0, rival: () => null, hint: () => false,
      bot: new Bot(DEMO.habits[n % DEMO.habits.length]!, hash(`demo ${n}`)),
      over: () => part === "title" && demo(),
    });
  }
  async function news(day: string): Promise<void> {
    const tell = (text: string, soon = false) => void (alive && part === "title" && o.news?.(text, soon));
    today = day;
    if (dare) return tell(g.w(dare.day === day ? "t.dared" : "t.dared_old", { name: whole(dare.name), score: comma(dare.score), day: date(dare.day) }));
    const { rows, live } = await board.load(day, () => tell("", true));
    const top = rows.find((r) => !r.bot);
    const best = board.best(day);
    // Never a bot in this line: it looks like a person there.
    tell([live && !top?.me ? (top ? g.w("t.lead", { name: whole(top.name), score: comma(top.score) }) : g.w("t.lead_none")) : "", best ? g.w("t.you", { score: comma(best) }) : ""].filter(Boolean).join(" "));
  }

  async function play(p: Part): Promise<Part> {
    const { clock } = g;
    switch (p) {
      case "title": {
        if (dare && dare === beaten) forget();
        g.shot("play");
        demo();
        // Who has asked for less motion gets 1 picture. The pause button at the lower left makes it run.
        if (calm) void clock.wait(0.3).then(() => part === "title" && pause(true), () => {});
        void news(dayOf(new Date()));
        await clock.until(() => false);
        return "raid";
      }
      case "trial":
        await trial(g);
        remember();
        return "raid";
      case "raid": {
        // The day of a raid is the day on which it begins. When the next day comes, nobody loses his run.
        const day = dare?.day ?? dayOf(new Date());
        const best = board.best(day);
        const new_ = !hinted && raids < HINTS;
        const first = new_ && raids === 0;
        raids++;
        last = null;
        g.shot("play");
        void board.load(day);
        begin({
          seed: dare?.seed ?? seedOf(day), day, best, first,
          rival: (score) => board.rival(score, dare),
          live: () => board.board.live, shut: day !== dayOf(new Date()),
          hint: (key) => new_ && !told.has(key) && !!told.add(key),
          over: (r) => (last = r),
        });
        await clock.until(() => last !== null);
        return "end";
      }
      case "end": {
        const r = last!;
        /** The dare of this raid. While the card stands here, he may open the link of somebody else: that one goes on. */
        const his = dare;
        const over = (): void => void (his && dare === his && forget());
        const best = board.best(r.day);
        save(r);
        let answer: Part | null = null;
        const say = (p: Part) => {
          answer = p;
          // Behind the card somebody may have stopped the picture. Then the clock stands still, and nobody hears the answer.
          pause(false);
        };
        /** It was the raid of another day, and only a dare leads there. */
        const old = his !== null && his.day !== dayOf(new Date());
        const won = his !== null && r.score > his.score;
        if (won) beaten = his;
        const card = showEnd(root, g.w, r, {
          best, board, dare: his, calm, facts,
          again: () => say("raid"),
          tonight: old
            ? () => {
                over();
                say("raid");
              }
            : null,
          leave() {
            if (old) over();
            say("title");
          },
        });
        end = card;
        // On a wide screen the haus stands between the 2 halves of the card.
        g.room = () => card.insets();
        g.resize();
        try {
          await clock.until(() => answer !== null);
        } finally {
          if (!goesOn(old, won, answer === "raid")) over();
        }
        return answer!;
      }
    }
  }
  /** Somebody who knows the game already needs no hints. */
  const hinted = hasSeen();

  async function live(): Promise<void> {
    /** The part before this one had his focus, or his keys. */
    let back = false;
    while (alive) {
      // The end card stands over the picture of the raid. Everything else begins on an empty street.
      if (part !== "end") {
        run?.end();
        run = null;
        g.reset();
      }
      root.dataset.part = part;
      old.onlyPause(part !== "trial");
      hud.show(part === "raid");
      o.part?.(part, back);
      // The letters are keys of the game only while the focus is in it. Safari gives no focus to a button that you click.
      if (part !== "title" && part !== "end") root.focus({ preventScroll: true });
      if (part === "title") {
        // The first page is quiet, until he asks for the sound.
        noise(false);
        if (read) o.facts?.();
        read = false;
      }
      g.room = part === "title" ? (o.room ?? null) : part === "trial" ? null : () => hud.insets();
      g.resize();
      let next: Part;
      try {
        next = await play(part);
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        next = part;
        if (part === "trial") remember();
      }
      // The end card takes the focus along when it goes. So we ask before that.
      const focus = document.activeElement;
      back = part !== "title" && (root.contains(focus) || (state.keys && focus === document.body));
      end?.close();
      end = null;
      if (wanted) next = wanted;
      wanted = null;
      // After the end card nothing runs any more on the old clock.
      if (next === "end" && !last) next = "title";
      part = next;
      // The old part may still have a few words to say. Nobody listens any more.
      await Promise.resolve();
    }
  }

  // ---------------------------------------------------------------- the page around it
  const tool = (k: RaidKey | string | number): boolean => {
    if (k === "pause" || (k === "escape" && part === "trial")) pause(!paused);
    else if (k === "sound") part !== "title" && noise(!state.sound);
    else return false;
    return true;
  };
  const offs = [
    // The story uses the calm keys and taps.
    listen(
      canvas,
      {
        ...g.input,
        key(k) {
          if (part === "raid" || tool(k)) return;
          if (k === "facts") facts();
          else if (!paused) g.input.key(k);
        },
      },
      () => alive && part === "trial" && !old.open,
    ),
    // The raid wants quick fingers.
    touch(
      canvas,
      {
        down: (x, y, finger) => run?.down(x, y, finger),
        drag: (x, y, finger) => run?.drag(x, y, finger),
        up: (finger) => run?.up(finger),
        hover: (x, y) => run?.hover(x, y),
        leave: () => run?.leave(),
        key(k) {
          if (part !== "raid" || !run) return;
          state.keys = true;
          // Escape first drops the seat that he holds. The second one is the pause.
          if (k === "escape" && !run.aim) return pause(!paused);
          if (!tool(k)) run.key(k);
        },
      },
      () => alive && part === "raid" && !paused && !!run,
    ),
  ];
  const hand = () => void (state.keys = false);
  addEventListener("pointerdown", hand, true);
  const size = new ResizeObserver(() => {
    g.resize();
    // A new size makes the canvas empty, and in a pause nobody draws the next picture.
    if (ready) g.frame(0);
  });
  size.observe(root);
  /** Nobody loses his haus because the phone rings. */
  const away = () => {
    if (document.hidden && part === "raid") {
      pause(true);
      const r = run?.result();
      // Only the storage: when he comes back, this raid goes on, and its best score must not be itself.
      if (r?.score) keepOpen(r);
    } else if (!document.hidden && part === "title") {
      // A tab from last night. The battle behind the page is the one of tonight too.
      const day = dayOf(new Date());
      if (day === today) void news(day);
      else go("title");
    }
    hush();
  };
  document.addEventListener("visibilitychange", away);
  const linked = () => {
    dare = readDare(location.hash) ?? dare;
    if (part === "title") void news(dayOf(new Date()));
  };
  addEventListener("hashchange", linked);
  loop.moved = hush;
  loop.broken = lost;

  function destroy(): void {
    if (!alive) return;
    alive = false;
    for (const off of offs) off();
    size.disconnect();
    removeEventListener("click", wake, true);
    removeEventListener("pointerdown", hand, true);
    removeEventListener("hashchange", linked);
    document.removeEventListener("visibilitychange", away);
    canvas.removeEventListener("webglcontextlost", lost);
    loop.end();
    noise(false);
    end?.close();
    run?.end();
    audio.dispose();
    g.clock.stop();
    old.reset();
    old.dispose();
    for (const n of [...root.children]) if (!page.has(n)) n.remove();
    canvas.style.cssText = "";
    root.classList.remove("live");
    root.dataset.part = "title";
    g.stage.dispose();
    letGo();
  }
  function lost(): void {
    if (!alive) return;
    const plays = part !== "title" && loop.seen;
    const r = part === "raid" ? run?.result() : part === "end" ? last : null;
    if (r?.score) save(r);
    const text = r?.score ? g.w("t.lost", { n: comma(r.score) }) : g.w("t.lost_0");
    destroy();
    o.part?.("title", false);
    o.lost?.(plays, text);
  }
  canvas.addEventListener("webglcontextlost", lost);

  // Something broke? Then nobody may stay in a page that stands still. The error is still seen in the console.
  live().catch((e) => {
    lost();
    throw e;
  });
  const go1 = () => {
    if (!alive) return;
    ready = true;
    if (!o.manual && !paused) loop.start();
    else g.frame(0);
    root.classList.add("live");
    wish?.();
  };
  if (o.manual) go1();
  else g.warm(view.samples()).then(go1, go1);
  return {
    game: g,
    board,
    get run() {
      return run;
    },
    get part() {
      return part;
    },
    get paused() {
      return paused;
    },
    play(yes) {
      if (yes) noise(true);
      when(() => go(hasSeen() || dare ? "raid" : "trial"));
    },
    go: (p) => when(() => go(p)),
    pause,
    destroy,
  };
}
