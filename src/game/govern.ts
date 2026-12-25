// Which picture quality this machine can bear. Only numbers go in and out, so a test can play a slow phone.

/** 0 = small and plain, 3 = everything. */
export type Quality = 0 | 1 | 2 | 3;

/** Seconds per picture: above slow it goes down, below quick it may go up. */
const LIMIT = { slow: 0.0215, quick: 0.0172 } as const;
/** Seconds that nobody counts after a change, and seconds that are measured then. */
const TIME = { warm: 1, look: 1.1 } as const;

/**
 * Quality goes down when pictures take too long. When even the smallest picture is not faster, the pixels are not the
 * problem: a phone that saves power draws 30 per second on purpose. Then it goes back up. From there on this speed
 * counts as normal: only when it gets much slower than that, the quality goes down again.
 */
export class Govern {
  quality: Quality;
  private readonly mayRise: () => boolean;
  private warm = 0;
  private sum = 0;
  private longest = 0;
  private n = 0;
  private good = 0;
  private first = 0;
  /** Seconds per picture that this machine takes even for the smallest one. 0 = not known. */
  private floor = 0;
  private top: Quality;

  constructor(quality: Quality, mayRise: () => boolean) {
    this.quality = this.top = quality;
    this.mayRise = mayRise;
  }

  /** dt = seconds since the last picture. true = there is a new quality. */
  look(dt: number): boolean {
    // Somebody was in another window.
    if (dt > 1) return false;
    this.warm += dt;
    if (this.warm < TIME.warm) return false;
    this.sum += dt;
    this.longest = Math.max(this.longest, dt);
    if (++this.n < 3 || this.sum < TIME.look) return false;
    // 1 long picture is an accident, and says nothing about the others.
    const mean = (this.sum - this.longest) / (this.n - 1);
    this.sum = this.longest = this.n = 0;
    if (this.floor) return this.quality > 0 && mean > this.floor * 1.3 && this.step((this.quality - 1) as Quality);
    if (mean > LIMIT.slow) {
      this.good = 0;
      if (this.quality === this.top) this.first = mean;
      if (this.quality > 0) return this.step((this.quality - 1) as Quality);
      this.floor = mean;
      return mean > this.first * 0.88 && this.top > 0 && this.step(this.top);
    }
    if (mean < LIMIT.quick && this.quality === this.top && this.top < 3 && this.mayRise() && ++this.good > 5) return this.step((this.top = (this.top + 1) as Quality));
    return false;
  }

  private step(q: Quality): true {
    this.quality = q;
    this.warm = this.sum = this.longest = this.n = 0;
    return true;
  }
}
