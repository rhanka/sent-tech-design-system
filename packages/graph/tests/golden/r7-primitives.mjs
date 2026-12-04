import { createWebGLBoxRenderer } from "/graph-dist/index.js";

const background = "#ffffff";
const fill = [241, 245, 249, 255];
const border = [71, 85, 105, 255];
const rgb = (color) => `rgb(${color.slice(0, 3).join(",")})`;
const frame = { x: 13, y: 13, width: 94, height: 46, strokeWidth: 2 };
const title = { x: 24, baseline: 40, size: 32, label: "État r7" };
const titleStyle = { family: "Inter, system-ui, sans-serif", weight: 700, color: [23, 32, 51] };

function canvas(width, height) {
  return Object.assign(document.createElement("canvas"), { width, height });
}

async function referencePixels(svg, width, height) {
  const image = new Image();
  image.src = "data:image/svg+xml," + encodeURIComponent(svg);
  await image.decode();
  const ctx = canvas(width, height).getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0);
  return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
}

function webglPixels(draw, width, height) {
  const gl = canvas(width, height).getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) throw new Error("r7 comparison requires WebGL2");
  const renderer = createWebGLBoxRenderer(gl);
  try {
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    renderer.renderPositionedBoxes([draw], width, height);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw new Error("WebGL readback failed");
    const topDown = new Uint8Array(pixels.length);
    const stride = width * 4;
    for (let y = 0; y < height; y++) {
      topDown.set(pixels.subarray(y * stride, (y + 1) * stride), (height - y - 1) * stride);
    }
    return topDown;
  } finally {
    renderer.destroy();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export async function capturePrimitive(kind, scale, { cardSvg, shift = 0, weight, color } = {}) {
  const width = 160 * scale;
  const height = 72 * scale;
  const draw = {
    nodeIndex: 0, centerX: 0, centerY: 0, halfW: 0, halfH: 0, corner: 0, border: 0,
    fillColor: [0, 0, 0, 0], borderColor: [0, 0, 0, 0], alpha: 1, label: "", fontPx: 0,
  };
  let markup;
  let style = "";
  if (kind === "frame") {
    const { x, y, width: w, height: h, strokeWidth } = frame;
    markup = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${rgb(fill)}" stroke="${rgb(border)}" stroke-width="${strokeWidth}"/>`;
    Object.assign(draw, {
      centerX: (x + w / 2) * scale + shift, centerY: (y + h / 2) * scale,
      halfW: w * scale / 2, halfH: h * scale / 2, border: strokeWidth * scale / 2,
      fillColor: fill, borderColor: border,
    });
  } else if (kind === "text") {
    const { x, baseline, size, label } = title;
    const card = new DOMParser().parseFromString(cardSvg, "image/svg+xml");
    const svgTitle = card.querySelector(".st-diagramCard-title");
    if (!svgTitle) throw new Error("r7 card SVG has no title text");
    svgTitle.setAttribute("x", x);
    svgTitle.setAttribute("y", baseline);
    markup = svgTitle.outerHTML;
    // Give the isolated title the light context used by renderSceneSvg.
    style = `${card.documentElement.getAttribute("style")};--st-font-sans:Inter,system-ui,sans-serif;--st-semantic-text-primary:#172033`;
    Object.assign(draw, {
      label, fontPx: size * scale, textPosition: { x: x * scale + shift, baseline: baseline * scale },
      textStyle: { ...titleStyle, weight: weight ?? titleStyle.weight, color: color ?? titleStyle.color },
    });
  } else {
    throw new Error(`Unknown r7 primitive: ${kind}`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 160 72" style="${style}">${markup}</svg>`;
  const reference = await referencePixels(svg, width, height);
  const candidate = webglPixels(draw, width, height);
  const encode = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  return { width, height, reference: encode(reference), candidate: encode(candidate) };
}
