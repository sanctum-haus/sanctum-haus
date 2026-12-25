// Numbers, days and names, the way somebody reads them.

/** 12345 = 12,345 */
export const comma = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");
/** 12345 = 12.3k, for a place where 5 of them stand side by side. */
export const short = (n: number): string => {
  const [by, unit] = n < 1_000_000 ? [1000, "k"] : [1_000_000, "M"];
  // Never more than it is: 999,999 is 999k.
  return n < 1000 ? String(n) : `${String(n / by).slice(0, n < by * 100 ? 4 : 3).replace(/\.$/, "")}${unit}`;
};
/** 2026-12-25 = Dec 25 */
export const date = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** A name never breaks over 2 lines. */
export const whole = (name: string): string => name.replaceAll(" ", "\u00a0");

/** Waves until a sunrise. */
const NIGHT = 10;
/** The waves of a raid, night after night. Behind each full night stands a sunrise. */
export const nights = (marks: string): string[] => Array.from({ length: Math.ceil(marks.length / NIGHT) }, (_, i) => marks.slice(i * NIGHT, (i + 1) * NIGHT));
/** The raid as 1 row of signs, for a message: full = nothing was stolen, empty = something was, a cross = they got it all, a bar = sunrise. No emoji: these look the same on each phone. */
export const row = (marks: string): string => nights(marks).map((n) => [...n].map((c) => (c === "o" ? "\u25a0" : c === "s" ? "\u25a1" : "\u00d7")).join("") + (n.length === NIGHT && !n.endsWith("x") ? "|" : "")).join("");
/** The time of a day, such as 5:00 AM, on the clock of the player. */
export const time = (at: Date, zone?: string): string => at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).replace(/\s/g, "\u00a0");
