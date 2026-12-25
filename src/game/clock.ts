// The time of the game. The story is written as normal async code that waits on this clock.
// Pause = nobody calls tick(). A test calls tick() as fast as it can. No other code asks for the time.

/** Thrown into everything that still waits when a part of the game ends early. */
export class Stop extends Error {
  constructor() {
    super("stop");
    this.name = "Stop";
  }
}

export type Ease = (k: number) => number;
export const linear: Ease = (k) => k;
export const smooth: Ease = (k) => k * k * (3 - 2 * k);
export const inCubic: Ease = (k) => k * k * k;
/** Goes a little too far and comes back. */
export const outBack: Ease = (k) => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);

interface Job {
  /** Returns true when it is done. */
  run(dt: number): boolean;
  resolve(v: boolean): void;
  reject(e: Error): void;
}

export class Clock {
  t = 0;
  private jobs: Job[] = [];
  private loops = new Set<(dt: number, t: number) => void | false>();
  private dead = false;

  /** 1 step. The game calls it for each picture, a test calls it in a loop. */
  tick(dt: number): void {
    if (this.dead) return;
    this.t += dt;
    for (const f of [...this.loops]) {
      // One of them may have ended the part. Then the others do not run any more.
      if (this.dead) return;
      if (f(dt, this.t) === false) this.loops.delete(f);
    }
    const now = this.jobs;
    this.jobs = [];
    const rest: Job[] = [];
    for (const j of now) {
      // A job may end the part too. Nobody may wait for ever then.
      if (this.dead) {
        j.reject(new Stop());
        continue;
      }
      let done = true;
      try {
        done = j.run(dt);
      } catch (e) {
        j.reject(e as Error);
        continue;
      }
      if (done) j.resolve(true);
      else rest.push(j);
    }
    // Jobs that started during this step stand behind the old ones.
    if (this.dead) for (const j of rest) j.reject(new Stop());
    else this.jobs = rest.concat(this.jobs);
  }

  private job(run: (dt: number) => boolean): Promise<boolean> {
    if (this.dead) return Promise.reject(new Stop());
    return new Promise((resolve, reject) => this.jobs.push({ run, resolve, reject }));
  }

  async wait(seconds: number): Promise<void> {
    const due = this.t + seconds;
    await this.job(() => this.t >= due - 1e-6);
  }
  /** Waits for something, at most `max` seconds. false = it did not happen in time. */
  async until(test: () => boolean, max = Infinity): Promise<boolean> {
    if (test()) return true;
    const due = this.t + max;
    let ok = false;
    await this.job(() => (ok = test()) || this.t >= due);
    return ok;
  }
  /** Calls f with a number that goes from 0 to 1. */
  async tween(seconds: number, f: (k: number) => void, ease: Ease = smooth): Promise<void> {
    if (seconds <= 0) {
      f(1);
      return;
    }
    let k = 0;
    f(ease(0));
    await this.job((dt) => {
      k = Math.min(1, k + dt / seconds);
      f(ease(k));
      return k >= 1;
    });
  }
  /** Runs with each step, until it returns false or until you call the function that you get back. */
  each(f: (dt: number, t: number) => void | false): () => void {
    this.loops.add(f);
    return () => this.loops.delete(f);
  }
  /** Ends everything that waits. After this, the clock is of no use any more. */
  stop(): void {
    if (this.dead) return;
    this.dead = true;
    const now = this.jobs;
    this.jobs = [];
    this.loops.clear();
    for (const j of now) j.reject(new Stop());
  }
}

/** For a side story that nobody waits for: a Stop is fine, every other error is not. */
export function side(p: Promise<unknown>): void {
  p.catch((e) => {
    if (!(e instanceof Stop)) throw e;
  });
}
