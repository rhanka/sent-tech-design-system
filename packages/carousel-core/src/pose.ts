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

// Bridge a navigation target from the current pose and velocity. Follow ordinary scroll samples between bridged moves.
// An initial sample seeds the first bridge, so a recreated travel() continues the outgoing pose and velocity.
export function previewTravel(initial?: Sample) {
  let last = initial ? { ...initial } : { value: 0, speed: 0 };
  let time: number | undefined;
  let target = last.value;
  let seeded = initial !== undefined;
  let bridge: { from: Sample; at: number; duration: number } | undefined;
  return (position: number, now: number, instant: boolean, discontinuity = false) => {
    if (instant) {
      bridge = undefined;
      seeded = false;
    } else if (time === undefined) {
      if (seeded) {
        seeded = false;
        if (position !== last.value || last.speed !== 0) {
          bridge = { from: last, at: now, duration: 240 * Math.max(1, Math.abs(position - last.value)) };
        }
      }
    } else if (position !== target && (discontinuity || bridge || Math.abs(position - last.value) > 0.45)) {
      const from = bridge ? glide(bridge.from, target, now - bridge.at, bridge.duration) : last;
      bridge = { from, at: now, duration: 240 * Math.max(1, Math.abs(position - from.value)) };
    }
    target = position;
    const elapsed = bridge ? now - bridge.at : 0;
    last = bridge ? glide(bridge.from, target, elapsed, bridge.duration) : {
      value: position,
      speed: !instant && time !== undefined && now > time ? (position - last.value) / (now - time) : 0,
    };
    if (bridge && elapsed >= bridge.duration) bridge = undefined;
    time = now;
    return { place: last.value, speed: last.speed, moving: bridge !== undefined };
  };
}
