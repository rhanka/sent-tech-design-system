/**
 * The depth of the still picture goes back a little, or what lies on the floor would go in and out of it when the picture has few pixels: as far as
 * the depth changes over `slope` pixels, and `most` at most. More than that, and the edge of a wall would let the ball through.
 * Kept with the texts below, which interpolate it.
 */
export const BACK = { slope: 0.75, most: 0.0006 };

/**
 * The shaders that fluid.ts links to lay a still picture and its depth on the canvas. Kept in a file of their own so that production code never
 * imports the test module: fluid.ts imports these texts without exporting them, and the testing entry re-exports them for the tests that read them.
 */
export const LAY_VERTEX = `#version 300 es
uniform vec4 last; // of each picture: scale, then shift
uniform vec4 next;
out vec2 vLast;
out vec2 vNext;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  vLast = at * last.xy + last.zw;
  vNext = at * next.xy + next.zw;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const LAY_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vLast;
in vec2 vNext;
uniform sampler2D lastColor;
uniform sampler2D nextColor;
uniform sampler2D nextDepth;
uniform float share; // of the new picture
out vec4 result;
void main() {
  vec3 color = texture(nextColor, vNext).rgb;
  if (share < 1.0) color = mix(texture(lastColor, vLast).rgb, color, share);
  float depth = texture(nextDepth, vNext).r;
  gl_FragDepth = depth + min(${BACK.slope} * fwidth(depth), ${BACK.most});
  result = vec4(color, 1.0);
}`;
