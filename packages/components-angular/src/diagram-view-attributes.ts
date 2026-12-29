import { Directive, ElementRef, inject, Input, Renderer2 } from "@angular/core";
import type { Shape } from "@sentropic/diagram-canvas/views/host";

// Only engine shapes reach this directive. Angular owns the element, text
// and child order, including on the server and during hydration.
@Directive({ selector: "[stViewAttrs]", standalone: true })
export class ViewAttributes {
  private readonly element = inject(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private previous: Shape["attrs"] = {};

  @Input() set stViewAttrs(attrs: Shape["attrs"]) {
    for (const key of Object.keys(this.previous)) {
      if (attrs[key] === undefined) this.renderer.removeAttribute(this.element, key);
    }
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== undefined && value !== this.previous[key]) this.renderer.setAttribute(this.element, key, String(value));
    }
    this.previous = attrs;
  }
}
