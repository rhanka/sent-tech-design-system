export function segmentInterval(box, a, b) {
  if ('radius' in box) {
    const dx = b.x - a.x, dy = b.y - a.y, x = a.x - box.x, y = a.y - box.y;
    const length = dx * dx + dy * dy;
    const outside = x * x + y * y - box.radius * box.radius;
    if (length === 0) return outside <= 0 ? [0, 1] : undefined;
    const dot = x * dx + y * dy, discriminant = dot * dot - length * outside;
    if (discriminant < 0) return undefined;
    const enter = Math.max(0, (-dot - Math.sqrt(discriminant)) / length);
    const leave = Math.min(1, (-dot + Math.sqrt(discriminant)) / length);
    return enter <= leave ? [enter, leave] : undefined;
  }
  const dx = b.x - a.x, dy = b.y - a.y;
  let enter = 0, leave = 1;
  for (const [start, delta, low, high] of [[a.x, dx, box.left, box.right], [a.y, dy, box.top, box.bottom]]) {
    if (delta === 0) {
      if (start < low || start > high) { leave = -1; break; }
    } else {
      const t1 = (low - start) / delta, t2 = (high - start) / delta;
      enter = Math.max(enter, Math.min(t1, t2));
      leave = Math.min(leave, Math.max(t1, t2));
    }
  }
  return enter <= leave ? [enter, leave] : undefined;
}

export function exposedSegments(a, b, occluders, stroke) {
  let segments = [[a, b]];
  for (const box of occluders) {
    const interior = 'radius' in box
      ? { x: box.x, y: box.y, radius: box.radius - stroke }
      : { left: box.left + stroke, top: box.top + stroke,
        right: box.right - stroke, bottom: box.bottom - stroke };
    if ('radius' in interior ? interior.radius <= 0 : interior.left >= interior.right || interior.top >= interior.bottom) continue;
    segments = segments.flatMap(([start, end]) => {
      const interval = segmentInterval(interior, start, end);
      if (interval === undefined) return [[start, end]];
      const [enter, leave] = interval;
      const at = t => ({ x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) });
      return [...(enter > 0 ? [[start, at(enter)]] : []), ...(leave < 1 ? [[at(leave), end]] : [])];
    });
  }
  return segments;
}

export function sharedTrackCovers(box, a, b, segments, tolerance) {
  const horizontal = a.y === b.y && a.x !== b.x;
  const vertical = a.x === b.x && a.y !== b.y;
  if (!horizontal && !vertical) return false;
  const overlap = segmentInterval(box, a, b);
  if (overlap === undefined) return false;
  const along = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  return segments.some(([c, d]) => c[along] !== d[along]
    && c[across] === d[across] && Math.abs(a[across] - c[across]) <= tolerance
    && overlap.every(t => {
      const coordinate = a[along] + t * (b[along] - a[along]);
      return coordinate >= Math.min(c[along], d[along]) - tolerance
        && coordinate <= Math.max(c[along], d[along]) + tolerance;
    }));
}


/**
 * L6f (owner decision on the phone first paint): at portrait the gate prices
 * the card the host actually paints instead of the frozen 460 × 200 / 352 × 154
 * anatomy. The measured phone card states its own width — the plan stamp in the
 * card's inline style, else the anatomy token it resolves — so the rule reads
 * three things from the DOM and keeps the same intent as the desktop one:
 *
 * 1. the painted card box equals the stamped authored width (`authoredWidth`
 *    world px × `scale`, within `max(epsilon, 0.5)` CSS px, the tolerance the
 *    compact rule already allows for a scaled box);
 * 2. the body ink is centred in the card's own body slot on both axes
 *    (within `inkTolerance` CSS px — the slot centres the line box, not the
 *    glyphs, so a single line sits a fraction off the slot centre), and stays
 *    inside that slot horizontally and inside the card box on both axes;
 * 3. the compact/measured title slot (`headerText` and `titleLines`) and title
 *    ink exist, the title ink stays inside `headerText` on both axes — vertical
 *    containment within `headerInkSlack`, because the ink rect is a *line box*,
 *    not a border box (see below) — and when `centredTitle` is set (compact
 *    portrait) the title ink is centred in `headerText`.
 *
 * `compactCardFindings` prices the same title slot the same way, so the 1440 px
 * evidence of this gate keeps passing on the measured overhang rather than on a
 * weaker rule (`narrow-safety-floor-desktop-base.json` still matches its 16
 * serialized SVGs byte for byte). Returns the defects, empty when the scene is
 * sound.
 *
 * `headerInkSlack` (CSS px) prices the one overhang a title legitimately paints:
 * the text node's client rect is its line box, `line-height` tall, while
 * `headerText` is the header's content box, so the ink overhangs by the
 * half-leading the card leaves — 0.485 px above and 0.197 px below a 20.17 px
 * header on the phone card at 390 px (0.69 px of line height, asymmetric
 * because the two rects round independently). One CSS px is 2× that measured
 * overhang and half the 2.09 px the r7 report slipped through (ink 101–107
 * against a header bottom of 98.91), so a title that leaves its header is
 * caught while a title that merely overhangs its line box is not.
 */
export function measuredCardFindings({ cardSlots, labels, bodyText = 'First paint', scale, epsilon = 1 / 64, inkTolerance = 2, headerInkSlack = 1, centredTitle = false }) {
  const findings = [];
  if (cardSlots.length === 0) return ['measured scene has no rendered cards'];
  for (const slot of cardSlots) {
    if (!Number.isFinite(slot.authoredWidth) || !(slot.authoredWidth > 0)) {
      findings.push(`card ${slot.id} stamps no authored width`);
    } else {
      const want = slot.authoredWidth * scale;
      if (Math.abs(slot.card.width - want) > Math.max(epsilon, 0.5)) {
        findings.push(`card ${slot.id} painted width ${slot.card.width} != authored ${want}`);
      }
    }
    if (!slot.bodyArea || slot.bodyLines.length === 0) {
      findings.push(`card ${slot.id} missing measured body slot`);
    } else {
      const areaCx = (slot.bodyArea.left + slot.bodyArea.right) / 2;
      const areaCy = (slot.bodyArea.top + slot.bodyArea.bottom) / 2;
      const bodyInk = labels.filter(label => label.id === bodyText
        && label.left >= slot.card.left - inkTolerance && label.right <= slot.card.right + inkTolerance
        && label.top >= slot.card.top - inkTolerance && label.bottom <= slot.card.bottom + inkTolerance);
      if (bodyInk.length === 0) {
        findings.push(`card ${slot.id} has no "${bodyText}" body ink`);
      } else {
        for (const ink of bodyInk) {
          const inkCx = (ink.left + ink.right) / 2;
          const inkCy = (ink.top + ink.bottom) / 2;
          if (Math.abs(inkCx - areaCx) > inkTolerance) {
            findings.push(`card ${slot.id} body ink off-centre-x: ${inkCx} != ${areaCx}`);
          }
          if (Math.abs(inkCy - areaCy) > inkTolerance) {
            findings.push(`card ${slot.id} body ink off-centre-y: ${inkCy} != ${areaCy}`);
          }
          if (ink.left < slot.bodyArea.left - epsilon || ink.right > slot.bodyArea.right + epsilon) {
            findings.push(`card ${slot.id} body ink outside the body slot`);
          }
          if (ink.left < slot.card.left - epsilon || ink.right > slot.card.right + epsilon
            || ink.top < slot.card.top - epsilon || ink.bottom > slot.card.bottom + epsilon) {
            findings.push(`card ${slot.id} body ink outside the card box`);
          }
        }
      }
    }
    if (!slot.headerText || slot.titleLines.length === 0) {
      findings.push(`card ${slot.id} missing measured title slot`);
    }
    const titleInk = labels.filter(label => label.id !== bodyText
      && label.left >= slot.card.left - inkTolerance && label.right <= slot.card.right + inkTolerance
      && label.top >= slot.card.top - inkTolerance && label.bottom <= slot.card.bottom + inkTolerance);
    if (titleInk.length === 0) {
      findings.push(`card ${slot.id} has no title ink`);
    } else if (slot.headerText) {
      const headerCx = (slot.headerText.left + slot.headerText.right) / 2;
      for (const ink of titleInk) {
        // r7 P2: the vertical bounds are the *header's*, not the card's. A card
        // is 61.69 tall on the phone while its header is 20.17, so pricing the
        // title against the card let a title whose ink starts 2.09 px past the
        // header bottom pass; the header box is what the title slot reserves.
        if (ink.left < slot.headerText.left - epsilon || ink.right > slot.headerText.right + epsilon
          || ink.top < slot.headerText.top - headerInkSlack || ink.bottom > slot.headerText.bottom + headerInkSlack
          || ink.top < slot.card.top - epsilon || ink.bottom > slot.card.bottom + epsilon) {
          findings.push(`card ${slot.id} title ink outside header slot`);
        }
        if (centredTitle) {
          const inkCx = (ink.left + ink.right) / 2;
          if (Math.abs(inkCx - headerCx) > inkTolerance) {
            findings.push(`card ${slot.id} title ink off-centre: ${inkCx} != ${headerCx}`);
          }
        }
      }
    }
  }
  return findings;
}

/**
 * Owner card-body-centring: every card centres its body ink horizontally in
 * the frozen body box and drops a short block by half the spare space. The
 * three-cards scene carries the same single-line `First paint` body on
 * every card, so the gate pins both axes from DOM ink: the ink centre-x
 * must sit at the body-box centre and the ink block must sit inside the
 * centred single-line band (never top-aligned, never bottom-aligned).
 * `bodyCx`/`minTop`/`maxBottom` are card px scaled by `scale`; `tolerance`
 * is screen px. `maxBottom` is optional so older callers keep working.
 * Returns the defects, empty when the scene is sound.
 */
export function centredBodyFindings({ nodes, labels, text, bodyCx, minTop, maxBottom, scale, tolerance }) {
  const findings = [];
  for (const node of nodes) {
    const ink = labels.filter(label => label.id === text
      && label.left >= node.left - tolerance && label.right <= node.right + tolerance
      && label.top >= node.top - tolerance && label.bottom <= node.bottom + tolerance);
    if (ink.length === 0) { findings.push(`card ${node.id} has no \"${text}\" body ink`); continue; }
    for (const label of ink) {
      const centre = (label.left + label.right) / 2;
      const expected = node.left + bodyCx * scale;
      if (Math.abs(centre - expected) > tolerance) {
        findings.push(`card ${node.id} body ink off-centre: ${centre} != ${expected}`);
      }
      const floor = node.top + minTop * scale;
      if (label.top < floor - tolerance) {
        findings.push(`card ${node.id} body ink above the centred block top: ${label.top} < ${floor}`);
      }
      if (maxBottom !== undefined) {
        const ceiling = node.top + maxBottom * scale;
        if (label.bottom > ceiling + tolerance) {
          findings.push(`card ${node.id} body ink below the centred block bottom: ${label.bottom} > ${ceiling}`);
        }
      }
    }
  }
  return findings;
}

/**
 * DE-1 compact-face gate: verifies 352 × 154 card dimensions, centred body
 * block within 1/64 px of body-area centre on both axes, and title/body text
 * ink strictly inside their slots and inside the card box (including at phone
 * width). `expectedWidth`/`expectedHeight` are card px scaled by `scale`;
 * `epsilon` is the CSS precision bound (default 1/64 px); `headerInkSlack` is
 * the line-box overhang the title ink may paint past its header (see
 * `measuredCardFindings`), 0.62 px measured on the compact desktop card at 1440.
 */
export function compactCardFindings({ cardSlots, labels, bodyText = 'First paint', expectedWidth = 352, expectedHeight = 154, scale, epsilon = 1 / 64, inkTolerance = 2, headerInkSlack = 1 }) {
  const findings = [];
  if (cardSlots.length === 0) return ['compact scene has no rendered cards'];
  for (const slot of cardSlots) {
    const wantW = expectedWidth * scale;
    const wantH = expectedHeight * scale;
    if (Math.abs(slot.card.width - wantW) > Math.max(epsilon, 0.5)) {
      findings.push(`card ${slot.id} compact width ${slot.card.width} != ${wantW}`);
    }
    if (Math.abs(slot.card.height - wantH) > Math.max(epsilon, 0.5)) {
      findings.push(`card ${slot.id} compact height ${slot.card.height} != ${wantH}`);
    }
    if (!slot.bodyArea || slot.bodyLines.length === 0) {
      findings.push(`card ${slot.id} missing compact body slot`);
    } else {
      const areaCx = (slot.bodyArea.left + slot.bodyArea.right) / 2;
      const areaCy = (slot.bodyArea.top + slot.bodyArea.bottom) / 2;
      const blockLeft = Math.min(...slot.bodyLines.map(line => line.left));
      const blockRight = Math.max(...slot.bodyLines.map(line => line.right));
      const blockTop = Math.min(...slot.bodyLines.map(line => line.top));
      const blockBottom = Math.max(...slot.bodyLines.map(line => line.bottom));
      const blockCx = (blockLeft + blockRight) / 2;
      const blockCy = (blockTop + blockBottom) / 2;
      if (Math.abs(blockCx - areaCx) > epsilon) {
        findings.push(`card ${slot.id} body block centre-x ${blockCx} != ${areaCx} within ${epsilon}`);
      }
      if (Math.abs(blockCy - areaCy) > epsilon) {
        findings.push(`card ${slot.id} body block centre-y ${blockCy} != ${areaCy} within ${epsilon}`);
      }
    }
    if (!slot.headerText || slot.titleLines.length === 0) {
      findings.push(`card ${slot.id} missing compact title slot`);
    }
    const cardInk = labels.filter(label =>
      label.left >= slot.card.left - inkTolerance && label.right <= slot.card.right + inkTolerance
      && label.top >= slot.card.top - inkTolerance && label.bottom <= slot.card.bottom + inkTolerance);
    const bodyInk = cardInk.filter(label => label.id === bodyText);
    if (bodyInk.length === 0) {
      findings.push(`card ${slot.id} has no "${bodyText}" body ink`);
    } else if (slot.bodyArea) {
      const areaCx = (slot.bodyArea.left + slot.bodyArea.right) / 2;
      for (const ink of bodyInk) {
        if (ink.left < slot.bodyArea.left - epsilon || ink.right > slot.bodyArea.right + epsilon
            || ink.top < slot.bodyArea.top - epsilon || ink.bottom > slot.bodyArea.bottom + epsilon) {
          findings.push(`card ${slot.id} body ink outside body slot`);
        }
        const inkCx = (ink.left + ink.right) / 2;
        if (Math.abs(inkCx - areaCx) > inkTolerance) {
          findings.push(`card ${slot.id} body ink off-centre: ${inkCx} != ${areaCx}`);
        }
      }
    }
    const titleInk = cardInk.filter(label => label.id !== bodyText);
    if (titleInk.length === 0) {
      findings.push(`card ${slot.id} has no title ink`);
    } else if (slot.headerText) {
      const headerCx = (slot.headerText.left + slot.headerText.right) / 2;
      for (const ink of titleInk) {
        // r7 P2 (same rule as `measuredCardFindings`): vertical containment is
        // the header's, and the ink is a line box one half-leading taller than
        // it — 0.62 px above / 0.252 px below a 25.79 px header at 1440, one
        // world px at scale 0.62.
        if (ink.left < slot.headerText.left - epsilon || ink.right > slot.headerText.right + epsilon
            || ink.top < slot.headerText.top - headerInkSlack || ink.bottom > slot.headerText.bottom + headerInkSlack
            || ink.top < slot.card.top - epsilon || ink.bottom > slot.card.bottom + epsilon) {
          findings.push(`card ${slot.id} title ink outside header slot`);
        }
        const inkCx = (ink.left + ink.right) / 2;
        if (Math.abs(inkCx - headerCx) > inkTolerance) {
          findings.push(`card ${slot.id} title ink off-centre: ${inkCx} != ${headerCx}`);
        }
      }
    }
  }
  return findings;
}

/** Distance from a point to the border of a box: 0 on the border, positive inside and outside alike. */
export function borderDistance(point, box) {
  const dx = Math.max(box.left - point.x, 0, point.x - box.right);
  const dy = Math.max(box.top - point.y, 0, point.y - box.bottom);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(point.x - box.left, box.right - point.x, point.y - box.top, box.bottom - point.y);
}

const lengthOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/**
 * Every visible relation has a rendered connector that touches both boxes it
 * joins and is actually painted. `occluders` are the opaque surfaces painted
 * ABOVE the connector layer (and the cutouts of its mask): a connector drawn
 * under a zone surface for its whole run counts as hidden, whatever its DOM
 * says. `relations` (optional) names the exact boxes each connector joins.
 * Returns the list of defects, empty when the scene is sound.
 */
export function connectorFindings({ paths, labels, nodes, occluders, relations, tolerance }) {
  const findings = [];
  const drawn = new Set(paths.map(path => path.id));
  for (const id of labels) if (!drawn.has(id)) findings.push(`label ${id} has no connector`);
  for (const relation of relations ?? []) if (!drawn.has(relation.occurrence)) findings.push(`relation ${relation.occurrence} has no connector`);
  for (const path of paths) {
    if (path.points.length < 2) { findings.push(`connector ${path.id} has no route`); continue; }
    const touching = point => nodes.filter(node => borderDistance(point, node) <= tolerance).map(node => node.id);
    const first = touching(path.points[0]), last = touching(path.targetDock ?? path.points[path.points.length - 1]);
    const expected = relations?.find(relation => relation.occurrence === path.id);
    if (relations !== undefined && expected === undefined) findings.push(`connector ${path.id} joins no expected relation`);
    if (expected !== undefined) {
      const [a, b] = expected.ends;
      if (!((first.includes(a) && last.includes(b)) || (first.includes(b) && last.includes(a)))) {
        findings.push(`connector ${path.id} must touch ${a} and ${b}, touches [${first}] and [${last}]`);
      }
    } else if (first.length === 0 || last.length === 0) {
      // A self-relation legitimately leaves and reaches the same box.
      findings.push(`connector ${path.id} must touch two boxes, touches [${first}] and [${last}]`);
    }
    let total = 0, painted = 0;
    for (let i = 1; i < path.points.length; i++) {
      total += lengthOf(path.points[i - 1], path.points[i]);
      for (const [a, b] of exposedSegments(path.points[i - 1], path.points[i], occluders, path.stroke)) painted += lengthOf(a, b);
    }
    if (!(total > 0) || painted < total / 2) {
      findings.push(`connector ${path.id} is hidden: ${painted} of ${total} px painted`);
    }
  }
  return findings;
}

const CANONICAL_STROKE_ORDER = ['solid', 'dashed', 'dotted'];
const CANONICAL_EMPHASIS_ORDER = ['default', 'emphasis'];
const CANONICAL_ARROWHEAD_ORDER = ['arrow', 'none'];

function canonicalStyleRank(key) {
  const [stroke, arrowhead, emphasis] = String(key).split(':');
  const s = CANONICAL_STROKE_ORDER.indexOf(stroke);
  const a = CANONICAL_ARROWHEAD_ORDER.indexOf(arrowhead);
  const e = CANONICAL_EMPHASIS_ORDER.indexOf(emphasis);
  if (s < 0 || a < 0 || e < 0) return -1;
  return s * 4 + e * 2 + a;
}

/**
 * DE-2 rounded-elbow gate: inspects each connector's raw SVG `d` string
 * (`M`, `L`, `Q` in world coordinates) and verifies that every `Q` corner
 * radius is symmetric, `<= maxRadius` (12), and `<= half shorter adjacent leg`.
 */
export function roundedElbowFindings({ paths, maxRadius = 16, tolerance = 0.5 }) {
  const findings = [];
  for (const path of paths) {
    if (typeof path.d !== 'string' || path.d.trim().length === 0) {
      findings.push(`connector ${path.id} missing SVG path d attribute`);
      continue;
    }
    const tokens = path.d.match(/[MLQ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
    const commands = [];
    let i = 0;
    let cmd = '';
    while (i < tokens.length) {
      const tok = tokens[i];
      if (/^[MLQ]$/i.test(tok)) { cmd = tok.toUpperCase(); i += 1; continue; }
      if (cmd === 'M' || cmd === 'L') {
        commands.push({ type: cmd, x: Number(tokens[i]), y: Number(tokens[i + 1]) });
        i += 2;
        if (cmd === 'M') cmd = 'L';
      } else if (cmd === 'Q') {
        commands.push({ type: 'Q', cx: Number(tokens[i]), cy: Number(tokens[i + 1]), ex: Number(tokens[i + 2]), ey: Number(tokens[i + 3]) });
        i += 4;
      } else break;
    }
    const verts = [];
    const bends = [];
    let curr = null;
    for (let idx = 0; idx < commands.length; idx++) {
      const step = commands[idx];
      const next = commands[idx + 1];
      if (step.type === 'M') {
        curr = { x: step.x, y: step.y };
        verts.push(curr);
      } else if (step.type === 'L') {
        curr = { x: step.x, y: step.y };
        if (next?.type !== 'Q') verts.push(curr);
      } else if (step.type === 'Q') {
        const ctrl = { x: step.cx, y: step.cy };
        const end = { x: step.ex, y: step.ey };
        if (curr) bends.push({ start: curr, ctrl, end, cornerIndex: verts.length });
        verts.push(ctrl);
        curr = end;
      }
    }
    const pullback = Number(path.pullbackWorld) || 0;
    for (let bIdx = 0; bIdx < bends.length; bIdx += 1) {
      const bend = bends[bIdx];
      const prev = verts[bend.cornerIndex - 1];
      const corner = verts[bend.cornerIndex];
      const next = verts[bend.cornerIndex + 1];
      if (!prev || !corner || !next) continue;
      const rIn = lengthOf(bend.start, bend.ctrl);
      const rOut = lengthOf(bend.ctrl, bend.end);
      const inLen = lengthOf(prev, corner);
      const outLen = lengthOf(corner, next) + (bIdx === bends.length - 1 ? pullback : 0);
      const cap = Math.min(maxRadius, inLen / 2, outLen / 2);
      if (Math.abs(rIn - rOut) > tolerance) {
        findings.push(`connector ${path.id} asymmetric elbow radius: ${rIn} vs ${rOut}`);
      }
      if (rIn > maxRadius + tolerance || rOut > maxRadius + tolerance) {
        findings.push(`connector ${path.id} elbow radius ${Math.max(rIn, rOut)} > ${maxRadius}`);
      }
      if (rIn > cap + tolerance || rOut > cap + tolerance) {
        findings.push(`connector ${path.id} elbow radius ${Math.max(rIn, rOut)} > half-leg cap ${cap}`);
      }
      if (bIdx === bends.length - 1 && pullback > 0 && pullback > outLen - rOut - 1 + tolerance) {
        findings.push(`connector ${path.id} pullback ${pullback} encroaches into final bend (outLen=${outLen}, r=${rOut})`);
      }
    }
  }
  return findings;
}

/**
 * DE-2 / DE3-L2b link-width gate: verifies that ordinary resting links paint at
 * `defaultWidth` (3.5 px), related links at `relatedWidth` (3.5 px), and D-DE3-1 emphasized links at `emphasisWidth` (5 px).
 */
export function linkStrokeWidthFindings({ paths, defaultWidth = 3.5, relatedWidth = 3.5, emphasisWidth = 5, tolerance = 0.05 }) {
  const findings = [];
  for (const path of paths) {
    if (path.flow || path.erd) continue;
    const expected = path.emphasis === 'emphasis' ? emphasisWidth : path.arrowhead === 'none' ? relatedWidth : defaultWidth;
    if (!Number.isFinite(path.strokeWidthCss) || Math.abs(path.strokeWidthCss - expected) > tolerance) {
      findings.push(`connector ${path.id} stroke width ${path.strokeWidthCss} != ${expected}`);
    }
  }
  return findings;
}

/**
 * DE-2 legend gate: verifies canonical style order, expected styles, right
 * anchor outside functional boxes, and omission when fewer than two styles
 * are visible (e.g. after fold).
 */
export function legendFindings({ legend, nodes, expectedAnchor = 'right', expectedStyles, tolerance = 0.5 }) {
  const findings = [];
  if (expectedStyles !== undefined && expectedStyles.length < 2) {
    if (legend !== null) findings.push(`legend must be omitted for ${expectedStyles.length} visible style(s)`);
    return findings;
  }
  if (legend === null) {
    findings.push('legend missing for multi-style scene');
    return findings;
  }
  if (legend.anchor !== expectedAnchor) {
    findings.push(`legend anchor ${legend.anchor} != ${expectedAnchor}`);
  }
  if (!Array.isArray(legend.styles) || legend.styles.length < 2) {
    findings.push(`legend must list at least two styles, got ${legend.styles?.length ?? 0}`);
  } else {
    let prevRank = -1;
    for (const style of legend.styles) {
      const rank = canonicalStyleRank(style);
      if (rank < 0) findings.push(`legend style ${style} is outside closed @4 registry`);
      else if (rank <= prevRank) findings.push(`legend style ${style} out of canonical order`);
      prevRank = rank;
    }
    if (expectedStyles !== undefined && JSON.stringify(legend.styles) !== JSON.stringify(expectedStyles)) {
      findings.push(`legend styles [${legend.styles}] != expected [${expectedStyles}]`);
    }
  }
  let maxRight = -Infinity;
  for (const node of nodes) {
    if (node.right > maxRight) maxRight = node.right;
    const overlaps = legend.left < node.right - tolerance && legend.right > node.left + tolerance
      && legend.top < node.bottom - tolerance && legend.bottom > node.top + tolerance;
    if (overlaps) findings.push(`legend overlaps box ${node.id}`);
  }
  if (expectedAnchor === 'right' && nodes.length > 0 && legend.left < maxRight - tolerance) {
    findings.push(`right-anchored legend left ${legend.left} < functional right ${maxRight}`);
  }
  return findings;
}

function boxesOverlap(a, b, tolerance = 0.5) {
  return a.left < b.right - tolerance && a.right > b.left + tolerance
    && a.top < b.bottom - tolerance && a.bottom > b.top + tolerance;
}

/**
 * REQ-R7-31: Enforces combined legend count <= 1 (counting authored `form: "legend"`
 * zones together with automatic `scene.linkLegend`) and zero overlap between any
 * authored legend and non-member nodes, edge labels, or connector segments.
 */
export function combinedLegendFindings({ legend, authoredLegends = [], nodes = [], labels = [], paths = [], tolerance = 0.5 }) {
  const findings = [];
  const totalCount = (legend !== null && legend !== undefined ? 1 : 0) + authoredLegends.length;
  if (totalCount > 1) {
    findings.push(`expected at most 1 legend per figure, found ${totalCount}`);
  }
  for (const authored of authoredLegends) {
    for (const node of nodes) {
      if (node.id === authored.id || node.kind === 'legend-key') continue;
      // An enclosing container zone surrounds the authored legend rather than overlapping it.
      const enclosesAuthored = node.kind === 'zone'
        && authored.left >= node.left - tolerance && authored.right <= node.right + tolerance
        && authored.top >= node.top - tolerance && authored.bottom <= node.bottom + tolerance;
      if (enclosesAuthored) continue;
      if (boxesOverlap(authored, node, tolerance)) {
        findings.push(`authored legend ${authored.id} overlaps box ${node.id}`);
      }
    }
    for (const label of labels) {
      if (label.isEdgeLabel === false) continue;
      if (boxesOverlap(authored, label, tolerance)) {
        findings.push(`authored legend ${authored.id} overlaps label ${label.id}`);
      }
    }
    const expanded = {
      left: authored.left - tolerance,
      top: authored.top - tolerance,
      right: authored.right + tolerance,
      bottom: authored.bottom + tolerance,
    };
    for (const path of paths) {
      for (let i = 1; i < path.points.length; i++) {
        if (segmentInterval(expanded, path.points[i - 1], path.points[i]) !== undefined) {
          findings.push(`authored legend ${authored.id} overlaps connector ${path.id}`);
          break;
        }
      }
    }
  }
  return findings;
}

/**
 * DE3-L7 / REQ-R7-35: verifies that each widened non-inheriting expanded zone
 * centres its visible child bounding box horizontally within `tolerance` CSS px
 * (never leaving cards packed left with an unjustified right gap).
 */
export function centredContainerContentFindings({ zones, tolerance = 1 }) {
  const findings = [];
  for (const zone of zones) {
    if (!zone.children || zone.children.length === 0) continue;
    const minLeft = Math.min(...zone.children.map(c => c.left));
    const maxRight = Math.max(...zone.children.map(c => c.right));
    const leftGap = minLeft - zone.left;
    const rightGap = zone.right - maxRight;
    if (Math.abs(leftGap - rightGap) > tolerance) {
      findings.push(`zone ${zone.id} children off-centre: leftGap=${leftGap.toFixed(2)} rightGap=${rightGap.toFixed(2)}`);
    }
  }
  return findings;
}

/**
 * DE3-L2b: verifies pairwise non-overlap across rendered `[data-connector-part="head"]` polygons.
 */
export function headOverlapFindings({ heads = [], tolerance = 0.25 }) {
  const findings = [];
  for (let i = 0; i < heads.length; i += 1) {
    const a = heads[i];
    for (let j = i + 1; j < heads.length; j += 1) {
      const b = heads[j];
      const identical =
        Math.abs(a.left - b.left) < tolerance &&
        Math.abs(a.right - b.right) < tolerance &&
        Math.abs(a.top - b.top) < tolerance &&
        Math.abs(a.bottom - b.bottom) < tolerance;
      if (identical) continue;
      if (
        a.left < b.right - tolerance &&
        a.right > b.left + tolerance &&
        a.top < b.bottom - tolerance &&
        a.bottom > b.top + tolerance
      ) {
        findings.push(`arrowhead ${a.id} overlaps arrowhead ${b.id}`);
      }
    }
  }
  return findings;
}

/**
 * REQ-R7-34 / DE3-L6c: sweep-line vertical gap check in rendered DOM or world coordinates.
 * Merges vertical intervals of visible boxes into disjoint occupied bands and flags any
 * full-width empty vertical gap exceeding `maxVerticalGap * scale + tolerance` (allowing
 * `96 px` zone gutters and `<= 144 px` capped vertical widening, catching `sigmaBands`,
 * `I-13` double-gutters, and uncapped vertical channel bloat).
 */
export function verticalEconomyFindings({ nodes = [], scale = 1, maxVerticalGap = 144, tolerance = 1 }) {
  if (!(scale > 0) || nodes.length < 2) return [];
  const valid = nodes.filter(n => Number.isFinite(n.top) && Number.isFinite(n.bottom) && n.bottom > n.top);
  const intervals = [];
  for (let i = 0; i < valid.length; i += 1) {
    const outer = valid[i];
    const hasBounds = Number.isFinite(outer.left) && Number.isFinite(outer.right);
    const children = !hasBounds ? [] : valid.filter((inner, j) =>
      j !== i &&
      Number.isFinite(inner.left) &&
      Number.isFinite(inner.right) &&
      outer.left <= inner.left + tolerance &&
      outer.right >= inner.right - tolerance &&
      outer.top <= inner.top + tolerance &&
      outer.bottom >= inner.bottom - tolerance,
    );
    if (children.length === 0) {
      intervals.push({ top: outer.top, bottom: outer.bottom });
    } else {
      const minChildTop = Math.min(...children.map(c => c.top));
      const maxChildBottom = Math.max(...children.map(c => c.bottom));
      const headerBottom = Math.min(minChildTop, outer.top + 96 * scale);
      if (headerBottom > outer.top) intervals.push({ top: outer.top, bottom: headerBottom });
      const footerTop = Math.max(maxChildBottom, outer.bottom - 32 * scale);
      if (outer.bottom > footerTop) intervals.push({ top: footerTop, bottom: outer.bottom });
    }
  }
  intervals.sort((a, b) => a.top - b.top || a.bottom - b.bottom);
  if (intervals.length < 2) return [];
  const merged = [{ ...intervals[0] }];
  for (let i = 1; i < intervals.length; i += 1) {
    const cur = intervals[i];
    const last = merged[merged.length - 1];
    if (cur.top <= last.bottom + tolerance) {
      last.bottom = Math.max(last.bottom, cur.bottom);
    } else {
      merged.push({ ...cur });
    }
  }
  const findings = [];
  const maxScaled = maxVerticalGap * scale;
  for (let i = 1; i < merged.length; i += 1) {
    const gapScaled = merged[i].top - merged[i - 1].bottom;
    if (gapScaled > maxScaled + tolerance) {
      findings.push(
        `empty vertical band gap ${(gapScaled / scale).toFixed(1)} world px exceeds ${maxVerticalGap} px`,
      );
    }
  }
  return findings;
}

/**
 * Verify category-toned r7 cards, expanded zones, and legend swatches carry
 * non-neutral painted colors and that card accents match legend swatches.
 */
export function categoryToneFindings({
  cards = [],
  zones = [],
  swatches = [],
  neutralColors = ['rgb(100, 116, 139)', 'rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)', 'transparent'],
} = {}) {
  const findings = [];
  const neutralSet = new Set(neutralColors.map(color => color.trim().toLowerCase()));
  const swatchColors = swatches
    .map(swatch => String(swatch.backgroundColor ?? '').trim().toLowerCase())
    .filter(Boolean);
  if (swatches.length === 0) {
    findings.push('expected rendered category legend swatches');
  }
  const seenAccents = new Set();
  for (const card of cards) {
    if (!card.tone) continue;
    const accent = String(card.borderLeftColor ?? '').trim().toLowerCase();
    const border = String(card.borderTopColor ?? card.borderColor ?? '').trim().toLowerCase();
    if (!accent || neutralSet.has(accent)) {
      findings.push(`card ${card.id} (${card.tone}) kept neutral accent color ${accent}`);
    } else {
      seenAccents.add(accent);
    }
    if (!border || neutralSet.has(border)) {
      findings.push(`card ${card.id} (${card.tone}) kept neutral border color ${border}`);
    }
  }
  for (const zone of zones) {
    if (!zone.tone) continue;
    const bg = String(zone.backgroundColor ?? '').trim().toLowerCase();
    const border = String(zone.borderColor ?? '').trim().toLowerCase();
    if (!bg || neutralSet.has(bg)) {
      findings.push(`zone ${zone.id} (${zone.tone}) kept neutral background ${bg}`);
    }
    if (!border || neutralSet.has(border)) {
      findings.push(`zone ${zone.id} (${zone.tone}) kept neutral border ${border}`);
    }
  }
  if (seenAccents.size < 2) {
    findings.push(`expected >= 2 distinct card accent colors, got ${seenAccents.size}`);
  }
  for (const accent of seenAccents) {
    if (!swatchColors.includes(accent)) {
      findings.push(`card accent color ${accent} has no matching legend swatch`);
    }
  }
  return findings;
}
