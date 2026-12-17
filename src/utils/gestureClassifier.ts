import { TrackedHand } from '../types/hud';

export type NaturalGesture =
  | 'wave_hi'
  | 'thumbs_up'
  | 'thumbs_down'
  | 'victory_peace'
  | 'open_palm_pause';

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  pts: { x: number; y: number }[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number
): boolean {
  const wrist = pts[0];
  return (
    dist(pts[tipIdx], wrist) > dist(pts[pipIdx], wrist) * 1.12 &&
    dist(pts[pipIdx], wrist) > dist(pts[mcpIdx], wrist) * 1.05
  );
}

function isFingerCurled(
  pts: { x: number; y: number }[],
  mcpIdx: number,
  tipIdx: number
): boolean {
  const wrist = pts[0];
  return dist(pts[tipIdx], wrist) < dist(pts[mcpIdx], wrist) * 1.16;
}

export class SilentGestureTracker {
  private xHistory: { x: number; t: number }[] = [];
  private holdCounts = new Map<string, number>();
  private lastEmittedAt = new Map<NaturalGesture, number>();
  private openPalmStart: number | null = null;

  update(hands: TrackedHand[], now: number): NaturalGesture | null {
    if (hands.length === 0) {
      this.xHistory = [];
      this.holdCounts.clear();
      this.openPalmStart = null;
      return null;
    }

    const hand = hands[0];
    const pts = hand.screenLandmarks;
    if (pts.length < 21 || hand.isPinching) {
      this.holdCounts.clear();
      this.openPalmStart = null;
      return null;
    }

    const indexExt = isFingerExtended(pts, 5, 6, 8);
    const middleExt = isFingerExtended(pts, 9, 10, 12);
    const ringExt = isFingerExtended(pts, 13, 14, 16);
    const pinkyExt = isFingerExtended(pts, 17, 18, 20);

    const indexCurled = isFingerCurled(pts, 5, 8);
    const middleCurled = isFingerCurled(pts, 9, 12);
    const ringCurled = isFingerCurled(pts, 13, 16);
    const pinkyCurled = isFingerCurled(pts, 17, 20);

    const palmSize = Math.max(24, dist(pts[0], pts[9]));

    // 1. Wave "Oi" detection: open palm oscillating laterally
    if (indexExt && middleExt && ringExt && pinkyExt) {
      const centerX = pts[9].x;
      this.xHistory.push({ x: centerX, t: now });
      this.xHistory = this.xHistory.filter((item) => now - item.t < 1100);

      if (this.xHistory.length >= 8) {
        let minX = Infinity;
        let maxX = -Infinity;
        let reversals = 0;
        let lastDir = 0;

        for (let i = 1; i < this.xHistory.length; i++) {
          const dx = this.xHistory[i].x - this.xHistory[i - 1].x;
          minX = Math.min(minX, this.xHistory[i].x);
          maxX = Math.max(maxX, this.xHistory[i].x);
          if (Math.abs(dx) > 4) {
            const dir = dx > 0 ? 1 : -1;
            if (lastDir !== 0 && dir !== lastDir) {
              reversals++;
            }
            lastDir = dir;
          }
        }

        if (reversals >= 2 && maxX - minX > palmSize * 0.45) {
          this.openPalmStart = null;
          this.xHistory = [];
          if (this.canEmit('wave_hi', now, 5500)) {
            return 'wave_hi';
          }
        } else {
          if (this.openPalmStart === null) {
            this.openPalmStart = now;
          } else if (
            now - this.openPalmStart > 1100 &&
            maxX - minX < palmSize * 0.22
          ) {
            this.openPalmStart = null;
            if (this.canEmit('open_palm_pause', now, 6500)) {
              return 'open_palm_pause';
            }
          }
        }
      }
      return null;
    } else {
      this.xHistory = [];
      this.openPalmStart = null;
    }

    // 2. Thumbs Up / Thumbs Down
    const thumbTip = pts[4];
    const thumbIp = pts[3];
    const thumbMcp = pts[2];
    const thumbSpread = dist(thumbTip, pts[5]) > palmSize * 0.55;

    if (
      thumbSpread &&
      indexCurled &&
      middleCurled &&
      ringCurled &&
      pinkyCurled
    ) {
      if (thumbTip.y < thumbIp.y - 8 && thumbIp.y < thumbMcp.y) {
        if (this.bumpHold('thumbs_up') >= 6 && this.canEmit('thumbs_up', now, 4500)) {
          return 'thumbs_up';
        }
        return null;
      }
      if (thumbTip.y > thumbIp.y + 8 && thumbIp.y > thumbMcp.y) {
        if (
          this.bumpHold('thumbs_down') >= 6 &&
          this.canEmit('thumbs_down', now, 4500)
        ) {
          return 'thumbs_down';
        }
        return null;
      }
    }

    // 3. Peace / Victory sign
    if (indexExt && middleExt && ringCurled && pinkyCurled) {
      if (
        this.bumpHold('victory_peace') >= 6 &&
        this.canEmit('victory_peace', now, 5500)
      ) {
        return 'victory_peace';
      }
      return null;
    }

    this.holdCounts.clear();
    return null;
  }

  private bumpHold(key: string): number {
    const next = (this.holdCounts.get(key) ?? 0) + 1;
    this.holdCounts.set(key, next);
    return next;
  }

  private canEmit(gesture: NaturalGesture, now: number, cooldownMs: number): boolean {
    const prev = this.lastEmittedAt.get(gesture) ?? 0;
    if (now - prev < cooldownMs) return false;
    this.lastEmittedAt.set(gesture, now);
    this.holdCounts.clear();
    return true;
  }
}
