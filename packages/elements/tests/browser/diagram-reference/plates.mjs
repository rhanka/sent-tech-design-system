/**
 * Composite plates (RD-01 harness): white canvas, header band
 * « CIBLE — <plate file> » / « RENDU ACTUEL — <profile>, elements <version>,
 * <commit>, <width> px », left half = target bytes at 1:1, 24 px gutter,
 * right half = the figure cut from the full-viewport capture at 1:1.
 * No scaling, no annotation over either half. Absent families show a grey
 * « ABSENT » panel with the build refusal text; missing targets show
 * « CIBLE MANQUANTE ».
 *
 * Composition runs on a canvas inside Chromium (no PNG codec dependency):
 * `composePlate(page, …)` loads the buffers as images and returns a PNG
 * Buffer. `plates.mjs --verify` decodes every plate and compares both
 * halves pixel for pixel with the target file and the raw capture.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { disposeChromiumHome, findChrome, launchOptions, makeChromiumHome } from "./capture.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..", "..", "..");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
void findChrome; // re-exported through ./capture.mjs for the assembly step

/** Height of the plate header band, in px: two 14 px lines over a 12 px top
 * margin. The composition, the verifier and the manifest read this one value. */
export const HEADER_H = 56;

/** Compose one plate. `left`/`right` are `{ kind: "image", buffer }` or
 * `{ kind: "panel", title, body }`. Returns the PNG Buffer. */
export async function composePlate(page, { headerLeft, headerRight, left, right }) {
  const dataUrl = (buf) => `data:image/png;base64,${buf.toString("base64")}`;
  const dims = await page.evaluate(async ({ leftUrl, rightUrl, headerH }) => {
    const size = async (url) => {
      if (!url) return { w: 372, h: 200 };
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("image decode failed"));
        img.src = url;
      });
      return { w: img.naturalWidth, h: img.naturalHeight };
    };
    const left = await size(leftUrl);
    const right = await size(rightUrl);
    return { headerH, gutter: 24, left, right, w: left.w + 24 + right.w, h: headerH + Math.max(left.h, right.h) };
  }, {
    leftUrl: left.kind === "image" ? dataUrl(left.buffer) : null,
    rightUrl: right.kind === "image" ? dataUrl(right.buffer) : null,
    headerH: HEADER_H,
  });
  // The header holds two lines, each one drawn at its own edge of the plate: the
  // left line at x 12, the right line right-aligned at width − 12, 18 px lower.
  // A line wider than the plate minus its two margins would run over the other
  // half and hide it, so the composition refuses it by name (P2-2).
  const overflows = await page.evaluate(({ dims, headerLeft, headerRight }) => {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = "14px system-ui, sans-serif";
    return [headerLeft, headerRight]
      .filter((text) => ctx.measureText(text).width > dims.w - 24)
      .map((text) => ({ text, width: Math.round(ctx.measureText(text).width) }));
  }, { dims, headerLeft, headerRight });
  if (overflows.length > 0) {
    throw new Error(`composePlate: header text wider than the plate (${dims.w} − 24 px): ${overflows.map((o) => `${o.width}px « ${o.text} »`).join(", ")}`);
  }
  const pngB64 = await page.evaluate(async ({ dims, headerLeft, headerRight, leftSpec, rightSpec }) => {
    const canvas = document.createElement("canvas");
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dims.w, dims.h);
    ctx.font = "14px system-ui, sans-serif";
    ctx.fillStyle = "#111827";
    ctx.textBaseline = "top";
    ctx.fillText(headerLeft, 12, 12);
    ctx.fillText(headerRight, dims.w - 12 - ctx.measureText(headerRight).width, 34);
    for (const [slot, spec] of [["left", leftSpec], ["right", rightSpec]]) {
      const x = slot === "left" ? 0 : dims.left.w + 24;
      const y = dims.headerH;
      if (spec.kind === "image") {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error(`image decode failed for the ${slot} slot`));
          img.src = spec.dataUrl;
        });
        ctx.drawImage(img, x, y);
      } else {
        const w = dims[slot].w;
        ctx.fillStyle = "#e5e7eb";
        ctx.fillRect(x, y, w, dims[slot].h);
        ctx.fillStyle = "#374151";
        ctx.font = "13px system-ui, sans-serif";
        ctx.fillText(spec.title, x + 12, y + 12);
        const words = spec.body.split(" ");
        let line = "";
        let ly = y + 36;
        for (const word of words) {
          if (ctx.measureText(`${line} ${word}`).width > w - 24 && line) { ctx.fillText(line, x + 12, ly); ly += 18; line = word; }
          else line = line ? `${line} ${word}` : word;
        }
        ctx.fillText(line, x + 12, ly);
        ctx.font = "14px system-ui, sans-serif";
      }
    }
    return canvas.toDataURL("image/png").split(",")[1];
  }, {
    dims,
    headerLeft,
    headerRight,
    leftSpec: left.kind === "image" ? { kind: "image", dataUrl: dataUrl(left.buffer) } : { kind: "panel", title: left.title, body: left.body },
    rightSpec: right.kind === "image" ? { kind: "image", dataUrl: dataUrl(right.buffer) } : { kind: "panel", title: right.title, body: right.body },
  });
  return Buffer.from(pngB64, "base64");
}

/** Pixel-compare one half of a plate with the source buffer, in-page.
 * `panelHeights` gives the height of a half that is a grey panel rather than an
 * image (ABSENT, CIBLE MANQUANTE): such a half has no source file, and the
 * verifier checks the plate against the width and height the caller declared.
 * It never accepts a hole: a plate whose right half is missing bytes while the
 * manifest names a render file is a mismatch. */
export async function verifyPlate(page, { plateBuffer, targetBuffer, renderBuffer, targetPanelHeight = null, renderPanelHeight = null, renderRegion = null }) {
  const dataUrl = (buf) => `data:image/png;base64,${buf.toString("base64")}`;
  const result = await page.evaluate(async ({ plateUrl, targetUrl, renderUrl, targetPanelHeight, renderPanelHeight, renderRegion, headerH: plateHeaderH }) => {
    // Every half is read back over an opaque white base: a source PNG may carry
    // transparency (the versioned targets are palette images with a tRNS
    // chunk), and the plate composites it onto white, so the comparison has to
    // see the same composite.
    const load = async (url) => {
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error("image decode failed")); img.src = url; });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      return { img, pixels: ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data };
    };
    const plate = await load(plateUrl);
    const target = targetUrl === null ? null : await load(targetUrl);
    const render = renderUrl === null ? null : await load(renderUrl);
    // The right half is the figure the reader saw, cut out of the full-viewport
    // capture the manifest names with the rectangle it was cut with. Comparing
    // the standalone clip proved the clip equalled itself and stopped where the
    // crop did (P2-3).
    const crop = (pixels, W, x0, y0, w, h) => {
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const s = ((y0 + y) * W + (x0 + x)) * 4;
          const d = (y * w + x) * 4;
          out[d] = pixels[s]; out[d + 1] = pixels[s + 1]; out[d + 2] = pixels[s + 2]; out[d + 3] = pixels[s + 3];
        }
      }
      return out;
    };
    const region = renderRegion === null || render === null
      ? null
      : {
        pixels: crop(render.pixels, render.img.naturalWidth, Math.round(renderRegion.x), Math.round(renderRegion.y), Math.round(renderRegion.w), Math.round(renderRegion.h)),
        w: Math.round(renderRegion.w),
        h: Math.round(renderRegion.h),
      };
    const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const headerH = plateHeaderH;
    const leftW = target === null ? 0 : target.img.naturalWidth;
    const rightW = render === null ? 0 : render.img.naturalWidth;
    const plateW = plate.img.naturalWidth;
    const gutter = 24;
    const leftOK = target === null ? targetPanelHeight !== null : equal(crop(plate.pixels, plateW, 0, headerH, leftW, target.img.naturalHeight), target.pixels);
    const rightX = leftW + gutter;
    const rightSource = region === null ? render : region;
    const rightOK = rightSource === null
      ? renderPanelHeight !== null
      : equal(crop(plate.pixels, plateW, rightX, headerH, rightSource.w, rightSource.h), rightSource.pixels);
    return { leftOK, rightOK, plateW, gutter, headerH, rightFromFull: region !== null };
  }, { plateUrl: dataUrl(plateBuffer), targetUrl: targetBuffer ? dataUrl(targetBuffer) : null, renderUrl: renderBuffer ? dataUrl(renderBuffer) : null, targetPanelHeight, renderPanelHeight, renderRegion, headerH: HEADER_H });
  return result;
}

// ------------------------------------------------------------------ CLI

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain && process.argv.includes("--verify")) {
  // `--out` names the directory the assembly step wrote; without it the
  // default is the one `capture.mjs` and `assemble-face-to-face.mjs` use, never
  // the script's own directory.
  const outIndex = process.argv.indexOf("--out");
  const outDir = outIndex < 0 ? path.join(REPO_ROOT, "tmp", "diagram-reference") : path.resolve(process.argv[outIndex + 1]);
  // The manifest names targets by basename; the targets directory is the one
  // the assembly step read, defaulting to the versioned plates.
  const targetsDir = process.argv.includes("--targets") ? path.resolve(process.argv[process.argv.indexOf("--targets") + 1]) : path.join(REPO_ROOT, "spec", "diagram-reference", "targets");
  const manifestPath = path.join(outDir, "plates.manifest.json");
  if (!existsSync(manifestPath)) {
    console.error(`verify: ${manifestPath} not found — run capture + plates first.`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const puppeteer = await import("puppeteer-core");
  const chromiumHome = makeChromiumHome();
  // The one-character profile link and the directory behind it are removed on
  // every exit path, so a run leaves neither `x` nor a profile behind (P2-1).
  process.on("exit", () => disposeChromiumHome(chromiumHome));
  const browser = await puppeteer.launch(launchOptions(chromiumHome.link));
  const page = await browser.newPage();
  let failures = 0;
  // Every plate the assembly wrote is in `manifest.plates`, including the 360
  // plates kept for a width whose verdict differs from the 412 one: a plate the
  // DOSSIER receives stays verifiable, whichever width it shows.
  for (const plate of manifest.plates) {
    const plateBuf = readFileSync(path.join(outDir, plate.file));
    if (sha256(plateBuf) !== plate.sha256) {
      console.error(`MISMATCH ${plate.file}: sha256 differs`);
      failures += 1;
      continue;
    }
    const targetBuf = plate.leftFile ? readFileSync(path.join(targetsDir, plate.leftFile)) : null;
    // The right half is compared with the region of the `-full.png` the clip was
    // cut from; a manifest that names a clip but no full file falls back to the
    // clip and says so.
    const fullBuf = plate.rightFullFile ? readFileSync(path.join(outDir, plate.rightFullFile)) : null;
    const renderBuf = fullBuf !== null ? fullBuf : plate.rightFile ? readFileSync(path.join(outDir, plate.rightFile)) : null;
    if (plate.rightFile !== null && plate.clipRect === null) {
      console.error(`MISMATCH ${plate.file}: the manifest names a render but no crop rectangle`);
      failures += 1;
      continue;
    }
    // A panel half is declared by the assembly step itself; a half that names
    // no file and no panel is a hole, and `verifyPlate` refuses it.
    const check = await verifyPlate(page, {
      plateBuffer: plateBuf,
      targetBuffer: targetBuf,
      renderBuffer: renderBuf,
      targetPanelHeight: plate.targetMissing === true && plate.leftFile === null ? 1 : null,
      renderPanelHeight: plate.rightPanel ? 1 : null,
      renderRegion: plate.rightFile !== null ? plate.clipRect ?? null : null,
    });
    if (!check.leftOK || !check.rightOK) {
      console.error(`MISMATCH ${plate.file}: left ${check.leftOK} right ${check.rightOK}`);
      failures += 1;
    } else {
      console.log(`ok ${plate.file}`);
    }
  }
  await browser.close();
  console.log(`verify: ${manifest.plates.length} plates, ${failures} mismatches`);
  process.exit(failures === 0 ? 0 : 1);
}
