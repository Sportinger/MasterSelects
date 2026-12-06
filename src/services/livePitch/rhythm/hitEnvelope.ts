/** Jumps to a hit's strength and eases back to exactly 0. */
const FALL_SECONDS = 0.22;

export class HitEnvelope {
  private strength = 0;
  private age = FALL_SECONDS;

  hit(strength: number): void {
    if (strength < this.value) return;
    this.strength = strength;
    this.age = 0;
  }

  advance(seconds: number): void {
    this.age = Math.min(FALL_SECONDS, this.age + seconds);
  }

  reset(): void {
    this.age = FALL_SECONDS;
  }

  get value(): number {
    const left = 1 - this.age / FALL_SECONDS;
    return this.strength * left * left;
  }
}
