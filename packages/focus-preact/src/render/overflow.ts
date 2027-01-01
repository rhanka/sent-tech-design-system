/**
 * The horizontal-overflow oracle.
 *
 * WHAT IT REPLACES
 * `document.documentElement.scrollWidth <= window.innerWidth` is vacuously
 * true on a page that renders in a viewport carrying a classic scrollbar: the
 * scroll width is measured on the scrollport (viewport minus the scrollbar),
 * innerWidth includes the bar. Every element laid out up to the scrollport edge
 * therefore passes, and the strip behind the bar — or any strip a capture drops
 * — is never seen. The oracle below compares each element's own right edge to
 * the width the reader actually has, and refuses to call an element a defect
 * when an ancestor is supposed to scroll it (a wide table inside its own
 * scroller never moves the page).
 *
 * It also carries the capture rule: a picture narrower than the layout it was
 * taken from is a cropped picture — the page did not overflow, the image lied.
 * That distinction is the whole point: on the F1 lot the document was fine and
 * the screenshots were cropped by 15 CSS pixels, which read as "the title is
 * clipped, every card lost its right border".
 *
 * PURE, so the decision can be unit-tested without a browser; the browser check
 * collects `getBoundingClientRect()` values and calls in here.
 */

/** One measured element, in CSS pixels relative to the viewport. */
export interface OverflowProbe {
  /** Human-readable path, used verbatim in the failure message. */
  readonly path: string;
  readonly left: number;
  readonly right: number;
  /**
   * True when an ancestor scrolls or clips the inline axis: whatever this
   * element does out there is contained by design.
   */
  readonly contained: boolean;
}

export interface OverflowReport {
  /** Reader-visible width (`documentElement.clientWidth`), in CSS pixels. */
  readonly viewport: number;
  readonly violations: readonly string[];
  /** Rightmost edge seen outside a scroller, for the log line. */
  readonly widest: number;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Every element whose box leaves the viewport without an ancestor to contain
 * it. `epsilon` absorbs sub-pixel rounding: a box flush with the edge is not a
 * defect.
 */
export function overflowViolations(
  probes: readonly OverflowProbe[],
  viewport: number,
  epsilon = 0.5,
): OverflowReport {
  const violations: string[] = [];
  let widest = 0;
  for (const probe of probes) {
    if (probe.contained) continue;
    widest = Math.max(widest, probe.right);
    if (probe.right > viewport + epsilon) {
      violations.push(`${probe.path} ends at ${round(probe.right)}px, past the ${round(viewport)}px viewport`);
    }
    if (probe.left < -epsilon) {
      violations.push(`${probe.path} starts at ${round(probe.left)}px, left of the viewport`);
    }
  }
  return { viewport, violations, widest: round(widest) };
}

/** What a capture claims, in CSS pixels. */
export interface CaptureProbe {
  /** Width asked of the browser (`page.setViewport`). */
  readonly requested: number;
  /** Layout width at capture time (`documentElement.clientWidth`). */
  readonly layout: number;
  /** Picture width divided by the device scale factor. */
  readonly picture: number;
}

/**
 * A picture must cover the layout it was taken from, and that layout must be
 * the width that was asked for. Both mismatches were live defects: the layout
 * of the picture was 15px wider than the picture.
 */
export function captureViolations(probe: CaptureProbe, epsilon = 0.5): string[] {
  const violations: string[] = [];
  if (Math.abs(probe.layout - probe.requested) > epsilon) {
    violations.push(`the page was laid out at ${round(probe.layout)}px for a ${round(probe.requested)}px request`);
  }
  if (probe.picture + epsilon < probe.layout) {
    violations.push(
      `the picture is ${round(probe.picture)}px wide for a ${round(probe.layout)}px layout: the right ${round(probe.layout - probe.picture)}px are cropped`,
    );
  }
  return violations;
}
