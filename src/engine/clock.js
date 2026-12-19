// ─────────────────────────────────────────────────────────────
// SimClock: simulated time that scales with the speed control (1×/2×/4×).
// All engine waits go through clock.wait(), so changing speed mid-task
// speeds up (or slows down) every pending wait consistently.
// ─────────────────────────────────────────────────────────────

export class SimClock {
  constructor() {
    this.time = 0;
    this.speed = 1;
    this.waiters = [];
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 50);
  }

  tick() {
    const now = performance.now();
    // Clamp so a throttled background tab doesn't fast-forward the demo.
    const real = Math.min(now - this.last, 250);
    this.last = now;
    this.time += real * this.speed;
    const due = this.waiters.filter((w) => w.at <= this.time);
    if (due.length) {
      this.waiters = this.waiters.filter((w) => w.at > this.time);
      due.forEach((w) => w.resolve());
    }
  }

  setSpeed(s) { this.speed = s; }

  /** Resolve after `ms` of simulated time. */
  wait(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push({ at: this.time + ms, resolve }));
  }

  dispose() { clearInterval(this.timer); }
}
