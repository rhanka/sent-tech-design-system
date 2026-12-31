import type { OccurrenceRef, Point } from "@sentropic/diagram-core";
import type { PointerSample, Target } from "../views/host.js";
import type { ViewSource } from "../views/index.js";
import type { ViewController } from "./controller.js";
import type { EditorDecision } from "./core/contracts.js";
import type { EditorSurface } from "./tools.js";
import type { ViewPart } from "./scene/view-parts.js";

interface Callbacks {
  parts(): ViewPart[];
  tap(target: Target): void;
  zoom(factor: number): void;
  connect(): string;
  preview(scene?: ViewSource): void;
  result(result: EditorDecision): void;
}
type Drag = { pointerId: number; start: Point; from: OccurrenceRef; type: string; started: boolean };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Keep capture on the stable scroll surface, including when a preview
 * replaces the group under the pointer. A tap never creates a transaction. */
export class PointerInput {
  private touches = new Map<number, Point>();
  private drag: Drag | undefined;
  private suppress = false;

  constructor(private stage: EditorSurface, private editor: ViewController, private ui: Callbacks) {}

  private point(e: PointerSample) {
    const box = this.stage.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  private hit(at: Point) {
    const parts = this.ui.parts();
    const port = parts.find(({ kind, css }) => kind === "port" &&
      Math.abs(at.x - css.x - css.width / 2) <= 22 && Math.abs(at.y - css.y - css.height / 2) <= 22);
    if (port) return port.occurrence;
    return parts.filter(({ kind, css: r }) => kind === "body" && at.x >= r.x && at.y >= r.y &&
      at.x <= r.x + r.width && at.y <= r.y + r.height)
      .sort((a, b) => a.css.width * a.css.height - b.css.width * b.css.height)[0]?.occurrence;
  }

  consumeClick() {
    const suppress = this.suppress;
    this.suppress = false;
    return suppress;
  }

  get pinching() { return this.touches.size > 1; }

  down(e: PointerSample & { button: number; preventDefault?(): void }, handle = false) {
    if (e.button !== 0) return false;
    this.suppress = false;
    const start = this.point(e), pointerId = e.pointerId;
    if (e.pointerType === "touch") {
      // A tap can replace a port with a move handle under the finger. Block
      // the synthetic mouse press so it cannot steal the restored card focus.
      e.preventDefault?.();
      this.touches.set(pointerId, start);
      if (this.pinching) {
        this.abort();
        this.suppress = true;
        return true;
      }
    }
    if (handle) return true;
    const target = e.target as Target;
    const part = target.closest("[data-handle]")?.getAttribute("data-handle");
    const card = target.closest("[data-card]")?.getAttribute("data-card");
    const type = this.ui.connect();
    if (target.closest("[data-toggle]") || (!type && !part && (e.pointerType === "touch" || !card))) return false;
    const from = this.ui.parts().find(p => part ? p.id === part : p.kind === "body" && p.occurrence === card)?.occurrence;
    if (!from || (!type && !this.editor.can("move"))) return false;
    this.drag = { start, pointerId, from, type, started: false };
    return true;
  }

  trackHandle(e: PointerSample) {
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, this.point(e));
  }

  move(e: PointerSample) {
    const at = this.point(e), previous = this.touches.get(e.pointerId);
    if (previous) {
      this.touches.set(e.pointerId, at);
      const other = [...this.touches].find(([key]) => e.pointerId !== key)?.[1];
      if (other) {
        const before = distance(previous, other), after = distance(at, other);
        if (before > 4 && after > 4) this.ui.zoom(after / before);
        this.stage.scrollLeft += (previous.x - at.x) / 2;
        this.stage.scrollTop += (previous.y - at.y) / 2;
        return true;
      }
      if (!this.drag) {
        if (distance(at, previous) > 1) this.suppress = true;
        this.stage.scrollLeft += previous.x - at.x;
        this.stage.scrollTop += previous.y - at.y;
        return true;
      }
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return false;
    if (!d.started) {
      if (distance(d.start, at) < 4) return true;
      this.suppress = true;
      const result = d.type ? this.editor.beginConnection(d.type, d.from, d.pointerId)
        : this.editor.beginMove([d.from], d.pointerId, d.start);
      if (result.status !== "started") {
        this.drag = undefined;
        this.ui.result(result);
        return true;
      }
      d.started = true;
      this.stage.setPointerCapture(e.pointerId);
    }
    if (!d.type) {
      const preview = this.editor.previewMove(e.pointerId, at);
      if (preview.status === "preview") this.ui.preview(preview.scene);
    }
    return true;
  }

  up(e: PointerSample) {
    const touch = this.touches.delete(e.pointerId);
    const d = this.drag;
    // Browsers can omit the compatibility click immediately after a drag.
    // Pick on touch release and consume the click if the browser sends one.
    if (touch && !this.suppress && !d?.started && e.target) {
      this.drag = undefined;
      this.ui.tap(e.target as Target);
      this.suppress = true;
      return;
    }
    if (!d || d.pointerId !== e.pointerId) return;
    this.drag = undefined;
    if (!d.started) return;
    this.release(d.pointerId);
    const at = this.point(e);
    if (d.type) {
      const to = this.hit(at);
      if (!to) return this.editor.cancelGesture();
      this.ui.result(this.editor.finishConnection(to, d.pointerId));
    } else {
      this.ui.preview();
      this.ui.result(this.editor.finishMove(d.pointerId, at));
    }
  }

  private release(id: number) {
    if (this.stage.hasPointerCapture(id)) this.stage.releasePointerCapture(id);
  }

  private abort() {
    const drag = this.drag;
    this.drag = undefined;
    this.editor.cancelGesture();
    if (drag?.started) {
      this.release(drag.pointerId);
      if (!drag.type) this.ui.preview();
    }
  }

  cancel(id: number) {
    this.touches.delete(id);
    if (this.drag?.pointerId === id) this.abort();
  }

  reset() {
    this.touches.clear();
    this.abort();
  }
}
