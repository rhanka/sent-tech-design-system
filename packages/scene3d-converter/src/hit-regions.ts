import type { RasterInstanceInfo } from "./rasterizer.js";

/**
 * Trace exact SVG hit regions with even-odd holes and interior label anchors
 * from an occurrence-id buffer (§5.5).
 *
 * - Fully hidden instances (0 visible pixels) are omitted.
 * - Boundary contours are extracted as directed unit pixel edges around foreground pixels
 *   (foreground always on the right of the directed edge in Y-down screen space) and chained
 *   into closed outer + hole rings, emitted with `fill-rule="evenodd"`.
 * - Collinear intermediate vertices are removed losslessly.
 * - Label anchor is guaranteed to land strictly on a visible pixel of that instance
 *   (midpoint of the longest contiguous horizontal run inside the visible area).
 */

export interface HitRegion {
  id: number;
  occ: string;
  item: string;
  label: string;
  areaPx: number;
  bbox: [number, number, number, number]; // [minX, minY, maxX, maxY]
  anchor: [number, number]; // [px + 0.5, py + 0.5] guaranteed inside visible region
  path: string; // SVG path data string for fill-rule="evenodd"
}

type EdgeKey = string;

function ptKey(x: number, y: number): string {
  return `${x},${y}`;
}

function simplifyClosedRing(ring: [number, number][]): [number, number][] {
  if (ring.length <= 3) return ring;
  const out: [number, number][] = [];
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const prev = ring[(i - 1 + n) % n]!;
    const cur = ring[i]!;
    const next = ring[(i + 1) % n]!;
    const dx1 = cur[0] - prev[0];
    const dy1 = cur[1] - prev[1];
    const dx2 = next[0] - cur[0];
    const dy2 = next[1] - cur[1];
    // Keep only non-collinear corners (cross product != 0)
    if (dx1 * dy2 - dy1 * dx2 !== 0) {
      out.push(cur);
    }
  }
  return out.length >= 3 ? out : ring;
}

function traceContoursForId(
  idBuffer: Uint32Array,
  width: number,
  height: number,
  targetId: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): string {
  const isInside = (x: number, y: number): boolean =>
    x >= minX && x <= maxX && y >= minY && y <= maxY && idBuffer[y * width + x] === targetId;

  // Directed boundary edges: start -> list of end points
  const outgoing = new Map<EdgeKey, [number, number][]>();
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const k = ptKey(x1, y1);
    let list = outgoing.get(k);
    if (!list) {
      list = [];
      outgoing.set(k, list);
    }
    list.push([x2, y2]);
  };

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (idBuffer[y * width + x] !== targetId) continue;
      // Top edge (inside below -> right)
      if (!isInside(x, y - 1)) addEdge(x, y, x + 1, y);
      // Right edge (inside left -> down)
      if (!isInside(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1);
      // Bottom edge (inside above -> left)
      if (!isInside(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1);
      // Left edge (inside right -> up)
      if (!isInside(x - 1, y)) addEdge(x, y + 1, x, y);
    }
  }

  // Deterministic iteration over sorted start keys
  const startKeys = [...outgoing.keys()].sort();
  const rings: [number, number][][] = [];

  for (const startKey of startKeys) {
    while (true) {
      const firstList = outgoing.get(startKey);
      if (!firstList || firstList.length === 0) break;
      const [sxStr, syStr] = startKey.split(",");
      const sx = Number(sxStr);
      const sy = Number(syStr);
      const firstNext = firstList.shift()!;
      const ring: [number, number][] = [[sx, sy]];
      let cx = firstNext[0];
      let cy = firstNext[1];
      let prevDx = cx - sx;
      let prevDy = cy - sy;

      let guard = width * height * 4 + 16;
      while ((cx !== sx || cy !== sy) && guard-- > 0) {
        ring.push([cx, cy]);
        const ck = ptKey(cx, cy);
        const nextList = outgoing.get(ck);
        if (!nextList || nextList.length === 0) break;
        let pickIdx = 0;
        if (nextList.length > 1) {
          // Prefer right-turn in Y-down screen space to keep loops non-crossing around checker corners.
          let bestScore = -Infinity;
          for (let i = 0; i < nextList.length; i += 1) {
            const nx = nextList[i]![0];
            const ny = nextList[i]![1];
            const dx = nx - cx;
            const dy = ny - cy;
            const cross = prevDx * dy - prevDy * dx;
            const dot = prevDx * dx + prevDy * dy;
            // Right turn in Y-down: cross > 0; straight: cross == 0 && dot > 0; left: cross < 0
            const score = cross > 0 ? 3 : cross === 0 && dot > 0 ? 2 : 1;
            if (score > bestScore) {
              bestScore = score;
              pickIdx = i;
            }
          }
        }
        const picked = nextList.splice(pickIdx, 1)[0]!;
        prevDx = picked[0] - cx;
        prevDy = picked[1] - cy;
        cx = picked[0];
        cy = picked[1];
      }

      const simplified = simplifyClosedRing(ring);
      if (simplified.length >= 3) rings.push(simplified);
    }
  }

  return rings
    .map((ring) => {
      const head = `M${ring[0]![0]},${ring[0]![1]}`;
      const rest = ring
        .slice(1)
        .map((p) => `L${p[0]},${p[1]}`)
        .join("");
      return `${head}${rest}Z`;
    })
    .join(" ");
}

function findInteriorAnchor(
  idBuffer: Uint32Array,
  width: number,
  targetId: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): [number, number] {
  // Longest contiguous horizontal run across visible rows (deterministic tie-break: top-most, left-most).
  let bestLen = 0;
  let bestX = minX;
  let bestY = minY;
  for (let y = minY; y <= maxY; y += 1) {
    const row = y * width;
    let runStart = -1;
    for (let x = minX; x <= maxX + 1; x += 1) {
      const match = x <= maxX && idBuffer[row + x] === targetId;
      if (match && runStart === -1) {
        runStart = x;
      } else if (!match && runStart !== -1) {
        const len = x - runStart;
        if (len > bestLen) {
          bestLen = len;
          bestX = runStart + Math.floor(len * 0.5);
          bestY = y;
        }
        runStart = -1;
      }
    }
  }
  return [bestX + 0.5, bestY + 0.5];
}

export function traceHitRegions(
  idBuffer: Uint32Array,
  width: number,
  height: number,
  instances: readonly RasterInstanceInfo[],
): HitRegion[] {
  const byId = new Map<number, RasterInstanceInfo>();
  for (const inst of instances) byId.set(inst.id, inst);

  const stats = new Map<number, { area: number; minX: number; minY: number; maxX: number; maxY: number }>();
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const id = idBuffer[row + x]!;
      if (id === 0 || !byId.has(id)) continue;
      let st = stats.get(id);
      if (!st) {
        st = { area: 1, minX: x, minY: y, maxX: x, maxY: y };
        stats.set(id, st);
      } else {
        st.area += 1;
        if (x < st.minX) st.minX = x;
        if (x > st.maxX) st.maxX = x;
        if (y < st.minY) st.minY = y;
        if (y > st.maxY) st.maxY = y;
      }
    }
  }

  const regions: HitRegion[] = [];
  const sortedIds = [...stats.keys()].sort((a, b) => a - b);
  for (const id of sortedIds) {
    const inst = byId.get(id)!;
    const st = stats.get(id)!;
    const path = traceContoursForId(idBuffer, width, height, id, st.minX, st.minY, st.maxX, st.maxY);
    if (!path) continue;
    const anchor = findInteriorAnchor(idBuffer, width, id, st.minX, st.minY, st.maxX, st.maxY);
    regions.push({
      id,
      occ: inst.occ,
      item: inst.item,
      label: inst.label,
      areaPx: st.area,
      bbox: [st.minX, st.minY, st.maxX + 1, st.maxY + 1],
      anchor,
      path,
    });
  }
  return regions;
}

function escapeXmlAttr(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function hitRegionsToSvg(regions: readonly HitRegion[], width: number, height: number): string {
  const paths = regions
    .map(
      (r) =>
        `  <path data-occ="${escapeXmlAttr(r.occ)}" data-item="${escapeXmlAttr(r.item)}" data-label="${escapeXmlAttr(r.label)}" data-anchor="${r.anchor[0]},${r.anchor[1]}" fill-rule="evenodd" d="${r.path}" />`,
    )
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">\n${paths}\n</svg>\n`;
}
