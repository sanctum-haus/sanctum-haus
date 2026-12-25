// 1 picture after the other, only while somebody looks at them.
export interface Loop {
  start(): void;
  stop(): void;
  /** The game is over. Nothing of it may stay in the page. */
  end(): void;
  /** Is the picture on the screen? Somebody who reads further down does not see it. */
  readonly seen: boolean;
  /** Called when the picture leaves the screen, and when it comes back. */
  moved: (() => void) | null;
  /** Called when 30 pictures in a row break. */
  broken: (() => void) | null;
}

/** step gets the seconds since the last picture. After a long break it gets 0.05 at most: nobody loses while away. */
export function createLoop(canvas: Element, step: (dt: number, real: number) => void): Loop {
  let id = 0;
  let last = 0;
  let wanted = false;
  let seen = true;
  let bad = 0;
  /** A phone with 120 pictures per second gets 60: nobody sees the others, but the battery feels them. */
  const least = matchMedia("(pointer: coarse)").matches ? 10 : 0;
  const frame = (now: number) => {
    id = requestAnimationFrame(frame);
    if (last && now - last < least) return;
    const real = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    try {
      step(Math.min(0.05, Math.max(0, real)), real);
      bad = 0;
    } catch (e) {
      if (++bad === 30) loop.broken?.();
      throw e;
    }
  };
  const set = () => {
    const go = wanted && seen && !document.hidden;
    if (go && !id) {
      last = 0;
      id = requestAnimationFrame(frame);
    } else if (!go && id) {
      cancelAnimationFrame(id);
      id = 0;
    }
  };
  document.addEventListener("visibilitychange", set);
  const view = new IntersectionObserver((list) => {
    seen = list[list.length - 1]!.isIntersecting;
    set();
    loop.moved?.();
  }, { threshold: 0.02 });
  view.observe(canvas);
  const loop: Loop = {
    moved: null,
    broken: null,
    start() {
      wanted = true;
      set();
    },
    stop() {
      wanted = false;
      set();
    },
    end() {
      loop.stop();
      document.removeEventListener("visibilitychange", set);
      view.disconnect();
    },
    get seen() {
      return seen;
    },
  };
  return loop;
}
