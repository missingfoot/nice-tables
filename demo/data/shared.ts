// Shared by the demo's datasets: the demo's "today" and a seeded random number generator for made-up data

export const day = 86400000;
export const today = Date.UTC(2026, 11, 2);

// A small seeded random number generator, so the made-up data is the same on every load
export function random(seed: number) {
  return {
    next: () => ((seed = (seed * 16807) % 2147483647) / 2147483647),
    pick<T>(a: T[]): T { return a[Math.floor(this.next() * a.length)]; },
  };
}
