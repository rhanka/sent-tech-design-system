import { compareKeys } from "./model.js";

export interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
export interface SymbolBox extends Box { id: string; radius: number; fixed?: boolean }

export const round = (v: number) => Math.round(v * 64) / 64 || 0;
const move = (p: Point, dx: number, dy: number) => ({ x: round(p.x + dx), y: round(p.y + dy) });
export const overlaps = (a: Box, b: Box, gap = 4) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;

// Store each inflated box in every intersected cell, including boundary cells.
function* pairs(boxes: SymbolBox[]) {
  const grid = new Map<string, SymbolBox[]>();
  for (const b of boxes) {
    const nearby = new Set<SymbolBox>();
    for (let x = Math.floor((b.x - b.w/2 - 4)/128); x <= (b.x + b.w/2 + 4)/128; x++) {
      for (let y = Math.floor((b.y - b.h/2 - 4)/128); y <= (b.y + b.h/2 + 4)/128; y++) {
        const cell = x + "," + y;
        const bucket = grid.get(cell) ?? [];
        for (const a of bucket) nearby.add(a);
        bucket.push(b);
        grid.set(cell, bucket);
      }
    }
    for (const a of nearby) if (overlaps(a, b, 8)) yield [a,b] as const;
  }
}

export function separate<T extends SymbolBox>(input: T[]) {
  const boxes = input.map(b => ({...b})).sort((a,b) => compareKeys(a.id,b.id));
  const conflicts = new Set<string>();
  for (let sweep = 0; sweep < 12; sweep++) {
    const hits = [...pairs(boxes)].sort(([a,b],[c,d]) => compareKeys(a.id,c.id) || compareKeys(b.id,d.id));
    if (!hits.length) break;
    for (const [a,b] of hits) {
      if (!overlaps(a,b,8)) continue;
      if (a.fixed && b.fixed) {
        conflicts.add(a.id + "|" + b.id);
        continue;
      }
      const dx = a.x - b.x, dy = a.y - b.y;
      const px = (a.w+b.w)/2 - Math.abs(dx), py = (a.h+b.h)/2 - Math.abs(dy);
      const cardinal = parseInt(a.id.slice(-2),16) & 3;
      const horizontal = dx || dy ? px <= py : cardinal < 2;
      const sign = Math.sign(horizontal ? dx : dy) || (cardinal % 2 ? 1 : -1);
      const delta = sign * ((horizontal ? px : py) + 16) / (a.fixed || b.fixed ? 1 : 2);
      const x = horizontal ? delta : 0, y = horizontal ? 0 : delta;
      if (!a.fixed) Object.assign(a, move(a,x,y));
      if (!b.fixed) Object.assign(b, move(b,-x,-y));
    }
  }
  const placed = boxes.filter(b => b.fixed);
  for (const b of boxes.filter(b => !b.fixed)) {
    const blocked = (p: Point) => placed.some(a => overlaps(a, {...b,...p}, 8));
    if (blocked(b)) {
      let x = 0, y = 0, dx = 1, dy = 0;
      let slot: Point | undefined;
      for (let i = 0; i < 256; i++) {
        x += dx; y += dy;
        const p = move(b, x*32, y*32);
        if (!blocked(p)) { slot = p; break; }
        if (x === y || (x < 0 && x === -y) || (x > 0 && x === 1-y)) [dx,dy] = [-dy,dx];
      }
      Object.assign(b, slot ?? { x: Math.max(...placed.map(a => a.x+a.w/2)) + b.w/2 + 16 });
    }
    placed.push(b);
  }
  return { boxes, conflicts: [...conflicts] };
}

function unit(a: Point, b: Point) {
  const dx = b.x-a.x, dy = b.y-a.y;
  const length = Math.hypot(dx,dy);
  if (!length) throw Error("OG_ZERO_SEGMENT");
  return { x: dx/length, y: dy/length, length };
}

function clip(b: SymbolBox, toward: Point) {
  const {x,y} = unit(b,toward);
  const d = b.radius ? b.radius + 1 : Math.min((b.w/2+1)/Math.abs(x), (b.h/2+1)/Math.abs(y));
  return move(b, x*d, y*d);
}

// Slab intersection over the entire segment, including horizontal and vertical runs.
export function crosses(points: Point[], box: Box, gap = 6) {
  return points.slice(1).some((b,i) => {
    const a = points[i]!;
    let lo = 0, hi = 1;
    for (const axis of ["x","y"] as const) {
      const d = b[axis] - a[axis], offset = box[axis] - a[axis];
      const half = (axis === "x" ? box.w : box.h)/2 + gap;
      if (!d) { if (Math.abs(offset) > half) return false; continue; }
      const t = offset/d, spread = half/Math.abs(d);
      lo = Math.max(lo,t-spread);
      hi = Math.min(hi,t+spread);
    }
    return lo <= hi;
  });
}

function* lanes(a: SymbolBox, b: SymbolBox, obstacles: SymbolBox[]) {
  yield [clip(a,b),clip(b,a)];
  const {x,y} = unit(a,b);
  // Flatten each quadratic once. The audit and SVG use the identical polyline.
  for (const offset of [32,-32,64,-64,96,-96,128,-128]) {
    const mid = move({x:(a.x+b.x)/2,y:(a.y+b.y)/2}, -y*offset*2, x*offset*2);
    const start = clip(a,mid), end = clip(b,mid);
    yield Array.from({length:33}, (_,i) => {
      const t = i/32, s = 1-t;
      return move({x:0,y:0}, s*s*start.x+2*t*s*mid.x+t*t*end.x, s*s*start.y+2*t*s*mid.y+t*t*end.y);
    });
  }
  for (const o of obstacles.filter(o => crosses([a,b],o)).slice(0,4)) {
    for (const side of [-1,1]) {
      const p = move(o, -Math.sign(x)*(o.w/2+24), side*(o.h/2+24));
      const q = move(o, Math.sign(x)*(o.w/2+24), side*(o.h/2+24));
      const r = move(o, side*(o.w/2+24), -Math.sign(y)*(o.h/2+24));
      const s = move(o, side*(o.w/2+24), Math.sign(y)*(o.h/2+24));
      if (x) yield [clip(a,p),p,q,clip(b,q)];
      if (y) yield [clip(a,r),r,s,clip(b,s)];
    }
  }
}

export function route(a: SymbolBox, b: SymbolBox, symbols: SymbolBox[], directed: boolean) {
  const obstacles = symbols.filter(s => s.id !== a.id && s.id !== b.id);
  for (const points of lanes(a,b,obstacles)) {
    if (obstacles.some(o => crosses(points,o,10))) continue;
    const tip = points.at(-1)!;
    const {x,y} = unit(points.at(-2)!,tip);
    const base = move(tip,-12*x,-12*y);
    const head = directed ? [move(base,-5*y,5*x),tip,move(base,5*y,-5*x)] : [];
    return { points, head };
  }
  return undefined;
}

export function* candidates(points: Point[]) {
  const segments = points.slice(1).map((p,i) => ({ start: points[i]!, ...unit(points[i]!,p) }));
  const length = segments.reduce((sum,s) => sum + s.length,0);
  for (const fraction of [0.50,0.35,0.65,0.20,0.80]) {
    let d = fraction*length;
    for (const s of segments) {
      if (d > s.length) { d -= s.length; continue; }
      const start = move(s.start,d*s.x,d*s.y);
      for (const offset of [0,16,-16,32,-32]) {
        const end = move(start,-s.y*offset,s.x*offset);
        yield { ...end, leader: offset ? [start,end] : [] };
      }
      break;
    }
  }
}
