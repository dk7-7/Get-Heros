export class BidAnimQueue {
  private animations: Animation[] = [];
  private timeoutIds: number[] = [];

  cancelAll() {
    for (const anim of this.animations) {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    }
    this.animations.length = 0;

    for (const id of this.timeoutIds) {
      window.clearTimeout(id);
    }
    this.timeoutIds.length = 0;
  }

  trackAnim(anim: Animation | undefined | null) {
    if (!anim) return;
    this.animations.push(anim);
    anim.onfinish = () => {
      const idx = this.animations.indexOf(anim);
      if (idx !== -1) this.animations.splice(idx, 1);
    };
  }

  trackTimeout(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      const idx = this.timeoutIds.indexOf(id);
      if (idx !== -1) this.timeoutIds.splice(idx, 1);
      fn();
    }, ms);
    this.timeoutIds.push(id);
    return id;
  }
}
