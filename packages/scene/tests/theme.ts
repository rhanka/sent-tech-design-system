import type { CanvasTheme } from '../src/flat.js';
import type { Color } from '../src/types.js';

const grey = (value: number): Color => [value, value, value, 1];
/** The colours that the engine reads, with others that only these tests draw with: a caller may give more keys than the engine knows. No colour of a site. */
export const testTheme = {
  dark: false,
  background: [0.97, 0.94, 0.88, 1] as Color,
  inverse: [0.18, 0.11, 0.07, 1] as Color,
  raised: [1, 1, 1, 1] as Color,
  surface: [0.93, 0.88, 0.78, 1] as Color,
  text: grey(0.12),
  accent: [0.55, 0.3, 0.06, 1] as Color,
  pieces: [[0.12, 0.4, 0.64, 1], [0.5, 0.28, 0.16, 1], [0.7, 0.23, 0.14, 1], [0.12, 0.46, 0.47, 1], [0.2, 0.48, 0.28, 1], [0.6, 0.39, 0.03, 1], [0.43, 0.3, 0.62, 1], [0.7, 0.21, 0.41, 1]] as readonly Color[],
  vivid: [[0.3, 0.6, 0.85, 1], [0.85, 0.5, 0.25, 1], [0.85, 0.35, 0.3, 1], [0.25, 0.65, 0.65, 1], [0.4, 0.7, 0.4, 1], [0.9, 0.7, 0.2, 1], [0.6, 0.5, 0.8, 1], [0.85, 0.45, 0.6, 1]] as readonly Color[],
  fontFamily: 'sans-serif',
  titleFamily: 'serif',
  labelFamily: 'sans-serif',
} satisfies CanvasTheme & Record<string, unknown>;
