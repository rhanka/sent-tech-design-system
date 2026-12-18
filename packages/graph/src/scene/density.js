// MIT · Studio port faea9376c


export const EDGE_BASE_OPACITY = 0.5;
export const EDGE_MIN_OPACITY = 0.3;
export const EDGE_BASE_ALPHA = Math.round(255 * EDGE_BASE_OPACITY);

export const EDGE_DENSITY_START_DEGREE = 2;
export const EDGE_DENSITY_FULL_DEGREE = 16;
export const EDGE_CURVE_FACTOR = 0.5;
export const DIM_ALPHA = Math.round(255 * 0.35);
export const EDGE_DIM_ALPHA = Math.round(255 * 0.15);
export const HALO_ALPHA = Math.round(255 * 0.28);
export const HALO_RADIUS_SCALE = 1.65;
export const EDGE_HALO_ALPHA = Math.round(255 * 0.7);
export const EDGE_HALO_WIDTH_SCALE = 1.25;
export const EDGE_HALO_TINT = 0.45;


export const DEFAULT_EDGE_CURVATURE = 0.15;
export const COLOR_BY_FOLDER = "folder";
export const COLOR_BY_LAYER = "layer";
export const COLOR_BY_CHURN = "churn";
export const EDGE_ALPHA_DENSE = "dense";
export const EDGE_ALPHA_INVERSE = "inverse";
export const EDGE_ALPHA_MID = "mid";
export const EDGE_ALPHA_FLAT = "flat";
export const EDGE_ALPHA_MODES = [
  EDGE_ALPHA_DENSE,
  EDGE_ALPHA_INVERSE,
  EDGE_ALPHA_MID,
  EDGE_ALPHA_FLAT,
];
export const DEFAULT_EDGE_OPACITY = 0.5;
export const EDGE_ALPHA_FLOOR = 0.15;
const DENSITY_REF = 1000;
const DENSITY_MIN = 0.45;
export function densityScale(nodeCount) {
  const n = Number.isFinite(nodeCount) && nodeCount > 0 ? nodeCount : 1;
  const raw = Math.sqrt(DENSITY_REF / n);
  return Math.min(1, Math.max(DENSITY_MIN, raw));
}
const EDGE_DENSITY_REF = 6000;
const EDGE_DENSITY_MIN = 0.35;
export function edgeDensityScale(edgeCount) {
  const m = Number.isFinite(edgeCount) && edgeCount > 0 ? edgeCount : 1;
  const raw = Math.sqrt(EDGE_DENSITY_REF / m);
  return Math.min(1, Math.max(EDGE_DENSITY_MIN, raw));
}

export function defaultEdgeOpacityFor(edgeCount) {
  return DEFAULT_EDGE_OPACITY * edgeDensityScale(edgeCount);
}

export function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function clampUnit(value) {
  if (!finite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
