// Chance that is the same on each machine.
/** A text becomes 1 whole number (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
/** Numbers from 0 to 1, always the same ones for the same seed (mulberry32). */
export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The seed of a day. Everybody in the world gets the same raid on the same day. */
export const seedOf = (day: string): number => hash(`sanctum.haus|${day}`);
/** The raid of a day begins at this hour in UTC. That is 5 in the morning in New York and 11 in Paris in winter: nobody's evening is cut in 2. */
export const STARTS = 10;
const HOUR = 3_600_000;
/** A moment as a date in UTC, such as 2026-12-25. */
export const dateOf = (at: Date): string => at.toISOString().slice(0, 10);
/** Which raid runs now? */
export const dayOf = (now: Date): string => dateOf(new Date(now.getTime() - STARTS * HOUR));
/** When does the raid after this day begin? */
export const endOf = (day: string): Date => new Date(Date.parse(`${day}T00:00:00Z`) + (24 + STARTS) * HOUR);
