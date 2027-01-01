// Adapted from STP Games. See NOTICE and LICENSE for attribution.
export interface Pose {
  angle: number;
  place: number;
  size: number;
}

export function slotPose(offset: number, spacing: number, yaw: number, turn: number, shrink: number): Pose {
  const distance = Math.min(1, Math.abs(offset));
  // Ease the scale at the centre and at the exit so its velocity stays continuous.
  const falloff = distance * distance * (3 - 2 * distance);
  return {
    angle: yaw - offset * turn,
    place: offset * spacing,
    size: 1 - shrink * falloff,
  };
}

export interface Sample {
  value: number;
  speed: number;
}

// Cubic with the starting velocity and zero velocity at the destination. Time is in ms.
export function glide(from: Sample, to: number, elapsed: number, duration: number): Sample {
  if (elapsed <= 0) return from;
  if (elapsed >= duration) return { value: to, speed: 0 };
  const t = elapsed / duration;
  const left = 1 - t;
  const distance = to - from.value;
  return {
    value: from.value + distance * t * t * (3 - 2 * t) + from.speed * elapsed * left * left,
    speed: left * (6 * distance * t / duration + from.speed * (1 - 3 * t)),
  };
}

// With T >= 240 * distance and T >= 220 ms, the cubic's derivative
// stays within 0.012 slots/ms and its second derivative within 0.00035 slots/ms².
export class PreviewMotion {
  position: number;
  velocity = 0;
  target: number;
  private time: number | undefined;
  private segment: { from: Sample; to: number; at: number; duration: number } | undefined;

  constructor(position: number) {
    this.position = this.target = position;
  }

  get moving() {
    return this.position !== this.target || this.velocity !== 0;
  }

  translate(delta: number) {
    this.position += delta;
    this.target += delta;
    if (this.segment) {
      this.segment.from.value += delta;
      this.segment.to += delta;
    }
  }

  retarget(target: number, now: number) {
    if (this.target === target) return;
    if (!this.moving) this.time = now;
    this.target = target;
  }

  jump() {
    this.position = this.target;
    this.velocity = 0;
    this.segment = undefined;
  }

  advance(now: number, instant: boolean) {
    if (instant) this.jump();
    else if (this.moving) {
      if (this.segment?.to !== this.target) {
        this.segment = {
          from: { value: this.position, speed: this.velocity },
          to: this.target,
          at: this.time ?? now,
          duration: Math.max(220, 240 * Math.abs(this.target - this.position)),
        };
      }
      const { from, to, at, duration } = this.segment;
      const sample = glide(from, to, now - at, duration);
      this.position = sample.value;
      this.velocity = sample.speed;
      if (!this.moving) this.segment = undefined;
    }
    this.time = now;
  }
}

// Compatibility helper for hosts sampling their own logical scroll position.
export function previewTravel(initial?: Sample) {
  let motion: PreviewMotion | undefined;
  return (position: number, now: number, instant: boolean, _discontinuity = false) => {
    if (!motion) {
      motion = new PreviewMotion(initial?.value ?? position);
      motion.velocity = initial?.speed ?? 0;
    }
    motion.retarget(position, now);
    motion.advance(now, instant);
    return { place: motion.position, speed: motion.velocity, moving: motion.moving };
  };
}
