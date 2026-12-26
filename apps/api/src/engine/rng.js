/** Seedable PRNG (mulberry32). State is a single int so it can be persisted as JSON. */
export class Rng {
  state;
  constructor(state) {
    this.state = state;
  }
  /** Float in [0, 1). */
  next() {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Weighted pick. Weights need not sum to any particular value. */
  weighted(items) {
    const total = items.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.next() * total;
    for (const [value, weight] of items) {
      roll -= weight;
      if (roll < 0)
        return value;
    }
    return items[items.length - 1][0];
  }
}
