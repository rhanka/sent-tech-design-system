// Type contract for the plain-JavaScript renderer entry. Only the surface
// other packages' tests consume is declared; the implementation in
// drawing.js remains the source of truth at runtime.
export function drawingFrame(
  drawing: unknown,
  prefix: string,
  locale: string,
  options?: { collapsed?: readonly string[]; selected?: unknown },
): {
  svg: string;
  containers: string[];
  collapsed: string[];
  problems: unknown[];
  legend: unknown;
  controls: unknown[];
};
