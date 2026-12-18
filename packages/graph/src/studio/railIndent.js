// MIT · Studio port faea9376c


export const RAIL_INDENT = {
  base: 0.7,
  decay: 0.72,
  min: 0.16,
  budget: 2.6,
};
export function options(opts) {
  return { ...RAIL_INDENT, ...(opts ?? {}) };
}

function toDepth(depth) {
  const d = Number(depth);
  return Number.isFinite(d) && d > 0 ? Math.floor(d) : 0;
}

export function cumulativeIndentRem(depth, opts) {
  const o = options(opts);
  const d = toDepth(depth);
  let total = 0;
  for (let i = 0; i < d; i += 1) {
    total += Math.max(o.min, o.base * o.decay ** i);
    if (total >= o.budget) return o.budget;
  }
  return total;
}

export function indentStepRem(depth, opts) {
  const o = options(opts);
  const d = toDepth(depth);
  const remaining = o.budget - cumulativeIndentRem(d, o);
  if (remaining <= 0) return 0;
  return Math.min(remaining, Math.max(o.min, o.base * o.decay ** d));
}

export function indentStepCss(depth, opts) {
  return `${Math.round(indentStepRem(depth, opts) * 1000) / 1000}rem`;
}
