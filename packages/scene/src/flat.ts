import type { Color, SceneTheme } from './types.js';

/** What the canvas reads beside the colours: the CSS font families of its texts, 'sans-serif' when missing. */
export interface CanvasTheme extends SceneTheme {
  readonly fontFamily?: string;
  /** Those of the weights 'title' and 'label'. Missing: `fontFamily`. */
  readonly titleFamily?: string;
  readonly labelFamily?: string;
}

export interface RectOptions {
  /** Corner radius in logical units, clamped to half of the shorter side. */
  radius?: number;
  /** Clockwise rotation around the centre of the rectangle, in radians. */
  rotation?: number;
  /** When set, draws only an outline of this width, inside the edge. */
  stroke?: number;
}

export interface CircleOptions {
  /** When set, draws only a ring of this width, inside the edge. */
  stroke?: number;
  /** Light in the air: strong in the middle, nothing at the edge. The alpha of the colour is its strength, can go past 1, and enters the curve, that of `opacity` included; `stroke` is not read. One shape, where circles in circles would paint the same pixels twenty times. */
  halo?: true;
}

export interface TextOptions {
  /** Horizontal anchor of `x`. Default 'center'. */
  align?: 'left' | 'center' | 'right';
  /** Vertical anchor of `y`. Default 'middle'. */
  baseline?: 'top' | 'middle' | 'bottom';
  /**
   * Default 'normal'. 'title' and 'label' are written with fonts of their own, `titleFamily` and `labelFamily`: the first one for a name or a result, never for a
   * sentence, the second one for what is touched, the scores and the numbers.
   */
  weight?: 'normal' | 'bold' | 'title' | 'label';
}

/**
 * Batched 2D drawing in logical units: origin top left, y down, angles clockwise.
 * Later calls draw over earlier ones. Valid only during the first function given to `frame`.
 */
export interface Renderer {
  readonly theme: CanvasTheme;
  /** Logical size of the box. */
  readonly width: number;
  readonly height: number;
  /** CSS pixels of a logical unit on this screen, 1 when missing: texts and buttons can be kept large enough with it. */
  readonly pixels?: number;
  /** A screen wider than high, large enough that the page leaves all of it to a game with a scene: there is room beside the box, and none above it. */
  readonly wide?: boolean;
  /** True when the player asked for reduced motion: draw the end state of animations. */
  readonly reducedMotion: boolean;
  /** Multiplies every colour that follows in this frame, from 0 to 1. For a drawing that appears over a scene. */
  opacity(value: number): void;
  /** Fills the whole canvas. Default colour: `theme.background`. */
  clear(color?: Color): void;
  /** `x`, `y` is the top left corner before rotation. */
  rect(x: number, y: number, width: number, height: number, color: Color, options?: RectOptions): void;
  circle(cx: number, cy: number, radius: number, color: Color, options?: CircleOptions): void;
  /** Straight segment with round ends. */
  line(x1: number, y1: number, x2: number, y2: number, width: number, color: Color): void;
  /** Filled convex polygon: flat list x0, y0, x1, y1, ... in either winding order. */
  poly(points: readonly number[], color: Color): void;
  /** One line of text; `size` is the font size in logical units. */
  text(value: string, x: number, y: number, size: number, color: Color, options?: TextOptions): void;
  /** Width in logical units of the same text drawn by `text`. */
  measureText(value: string, size: number, options?: Pick<TextOptions, 'weight'>): number;
}
