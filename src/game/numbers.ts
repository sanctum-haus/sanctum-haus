// The map: where everything stands on your lawn, in meters. +x is right, +z is the street.
// The numbers of the battle are in raid/data.ts.

/** The 7 seats of the council. The order is part of the tape of a night (raid/replay.ts): do not change it. */
export type SeatId = "yoda" | "windu" | "mundi" | "cilghal" | "jocasta" | "quigon" | "mothma";
export const SEATS: readonly SeatId[] = ["yoda", "windu", "mundi", "cilghal", "jocasta", "quigon", "mothma"];
export type XZ = readonly [x: number, z: number];

/** Where a seat can stand. The last 2 stand at the fence, next to the street. Each place is good for somebody. */
export const LOTS: readonly XZ[] = [
  [-2.6, 9.2],
  [5.6, 9.2],
  [9.2, 7.4],
  [-3.4, 4.6],
  [6.6, 4.6],
  [-0.9, 6.9],
  [11.2, 5],
  [-4.2, 11.3],
  [7.9, 11.2],
];
/** The best place for each seat: it lights up when you take the seat in your hand. */
export const GOOD: Record<SeatId, number> = {
  yoda: 3,
  windu: 0,
  mundi: 1,
  cilghal: 5,
  jocasta: 8,
  quigon: 7,
  mothma: 2,
};
/** Your Mac stands here, behind the haus. */
export const MAC: XZ = [8.6, -7.2];
/** The toboggan waits here, at the corner of the haus. */
export const HOME: XZ = [-4.4, 1.2];
/** The mug stands here, across the street. Nobody explains it. */
export const MUG = { x: 18.1, z: 3.4, scale: 2.6 };
/** The crystals grow here. */
export const GARDEN: readonly XZ[] = [
  [-8.2, 9.9],
  [-10.6, 9.3],
  [-7, 7.6],
  [-9.4, 7],
  [-11.8, 6.8],
  [-7.4, 5],
  [-10, 4.6],
  [-12.2, 4.2],
];
