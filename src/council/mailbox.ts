// What the page of a guest and the desk of the owner both need: a word with the mailbox, and text that stays text.
import type { Why } from "../../functions/api/council.ts";
import { SORRY } from "./words.ts";

export const by = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
/** An element with text in it. Nothing here can turn words into a part of the page. */
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
export const clock = (ms: number): string => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(ms);
export const date = (ms: number): string => new Intl.DateTimeFormat("en", { day: "numeric", month: "long" }).format(ms);

export class Sorry extends Error {
  readonly why: Why | "net";
  constructor(why: Why | "net") {
    super(why);
    this.why = why;
  }
}
export const whyOf = (e: unknown): Why | "net" => (e instanceof Sorry ? e.why : "net");
/** The line is broken, or the mailbox is. Both come back. */
export const comesBack = (why: Why | "net"): boolean => why === "net" || why === "closed";

export type Call = <T>(body: object) => Promise<T>;
export const caller =
  (door: string): Call =>
  async <T>(body: object): Promise<T> => {
    let got: { ok?: boolean; why?: string };
    try {
      const r = await fetch("/api/council", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${door}` },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      got = (await r.json()) as typeof got;
    } catch {
      throw new Sorry("net");
    }
    if (!got.ok) throw new Sorry(got.why && Object.hasOwn(SORRY, got.why) ? (got.why as Why) : "closed");
    return got as T;
  };

/** Looks again and again, until the door is closed. look() says how many milliseconds it can wait, and wake() ends the wait. */
export class Watch {
  private readonly look: () => Promise<number>;
  private wakes = (): void => {};
  private soon = false;
  constructor(look: () => Promise<number>) {
    this.look = look;
    document.addEventListener("visibilitychange", () => document.hidden || this.wake());
  }
  wake(): void {
    this.soon = true;
    this.wakes();
  }
  async start(): Promise<void> {
    for (;;) {
      this.soon = false;
      const ms = await this.look();
      if (ms < 0) return;
      if (this.soon) continue;
      await new Promise<void>((r) => {
        this.wakes = r;
        setTimeout(r, document.hidden ? Math.max(ms, 30_000) : ms);
      });
    }
  }
}
