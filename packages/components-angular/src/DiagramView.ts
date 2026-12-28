import { isPlatformBrowser, NgTemplateOutlet } from "@angular/common";
import {
  afterEveryRender, afterNextRender, ChangeDetectorRef, Component, DestroyRef, ElementRef, inject,
  EventEmitter, Input, Output, PLATFORM_ID, ViewChild, ViewEncapsulation,
} from "@angular/core";
import { DiagramViewHost, type DiagramViewProps as SharedViewProps, type ViewFrame } from "@sentropic/diagram-canvas/views/host";
import { ViewAttributes } from "./diagram-view-attributes.js";
import { Button } from "./Button.js";
export type DiagramViewProps = SharedViewProps;

@Component({
  selector: "st-diagram-view",
  standalone: true,
  imports: [Button, NgTemplateOutlet, ViewAttributes],
  encapsulation: ViewEncapsulation.None,
  template: `
    <figure class="st-diagramView" [attr.aria-label]="frame.title">
      <div class="st-diagramView-controls">
        @if (frame.chooser; as chooser) {
          <select #diagram [attr.aria-label]="chooser.label" (change)="host.chooseDiagram(diagram.selectedIndex)">
            @for (name of chooser.names; track $index) {
              <option [selected]="$index === chooser.index" [value]="$index">{{name}}</option>
            }
          </select>
        }
        @for (control of frame.controls; track control.action) {
          <st-button variant="secondary" size="sm" [aria-label]="control.label"
            (click)="host.command(stage, control.action)">{{control.text}}</st-button>
        }
      </div>
      @if (frame.notes; as notes) { <details><summary>{{notes.summary}}</summary><p>{{notes.text}}</p></details> }
      @if (frame.error) { <p role="alert">{{frame.error}}</p> }
      <div #stage class="st-diagramView-stage" role="region" tabindex="0" [attr.aria-label]="frame.title"
        (click)="activate($event)" (keydown)="activate($event, $event.key)"
        (wheel)="host.wheel(stage, $event)"
        (pointerdown)="host.down(stage, $event)" (pointermove)="host.move(stage, $event)"
        (pointerup)="host.up()" (pointercancel)="host.up()">
        @if (frame.plan; as plan) {
          <svg [stViewAttrs]="plan.root.attrs">
            <ng-container *ngTemplateOutlet="nodes; context: { $implicit: plan.root.children }" />
          </svg>
        }
      </div>
    </figure>
    <ng-template #nodes let-children>
      @for (s of children; track $index) {
        @switch (s.tag) {
          @case ("svg") { <svg [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg> }
          @case ("g") { <svg:g [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:g> }
          @case ("defs") { <svg:defs [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:defs> }
          @case ("linearGradient") { <svg:linearGradient [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:linearGradient> }
          @case ("title") { <svg:title [stViewAttrs]="s.attrs">{{s.content}}</svg:title> }
          @case ("text") { <svg:text [stViewAttrs]="s.attrs">{{s.content}}</svg:text> }
          @case ("stop") { <svg:stop [stViewAttrs]="s.attrs" /> }
          @case ("rect") { <svg:rect [stViewAttrs]="s.attrs" /> }
          @case ("path") { <svg:path [stViewAttrs]="s.attrs" /> }
          @case ("circle") { <svg:circle [stViewAttrs]="s.attrs" /> }
          @case ("ellipse") { <svg:ellipse [stViewAttrs]="s.attrs" /> }
          @case ("polygon") { <svg:polygon [stViewAttrs]="s.attrs" /> }
          @case ("polyline") { <svg:polyline [stViewAttrs]="s.attrs" /> }
          @case ("line") { <svg:line [stViewAttrs]="s.attrs" /> }
        }
      }
    </ng-template>
  `,
})
export class DiagramView implements DiagramViewProps {
  static readonly stComponentName = "DiagramView";
  @Input({ required: true }) scene!: DiagramViewProps["scene"];
  @Input({ required: true }) prefix!: string;
  @Input() title?: string;
  @Input() notation?: DiagramViewProps["notation"];
  @Input() layout?: DiagramViewProps["layout"];
  @Input() label?: number;
  @Input() locale?: string;
  @Input() labels?: DiagramViewProps["labels"];
  @Input() bpmn?: DiagramViewProps["bpmn"];
  @Input() collapsed?: readonly string[];
  @Input() selected?: string | null;
  @Input() onSelect?: DiagramViewProps["onSelect"];
  @Input() onNavigate?: DiagramViewProps["onNavigate"];
  @Input() onCollapsedChange?: DiagramViewProps["onCollapsedChange"];
  // The public names support both callback inputs and Angular event bindings.
  @Output("onSelect") readonly selection = new EventEmitter<string>();
  @Output("onNavigate") readonly navigation = new EventEmitter<string>();
  @Output("onCollapsedChange") readonly folds = new EventEmitter<readonly string[]>();
  @ViewChild("stage") private stage!: ElementRef<HTMLDivElement>;

  private readonly cd = inject(ChangeDetectorRef);
  readonly host = new DiagramViewHost(() => {
    this.update();
    this.cd.markForCheck();
  });
  frame!: ViewFrame;
  private committed?: ViewFrame;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const destroy = inject(DestroyRef);
    afterEveryRender(() => this.commit());
    afterNextRender(() => {
      const stage = this.stage.nativeElement;
      const observer = new ResizeObserver(() => this.host.resize(stage));
      observer.observe(stage);
      destroy.onDestroy(() => observer.disconnect());
    });
  }

  ngOnChanges() { this.update(); }

  private update() {
    const { scene, prefix, title, notation, layout, label, locale, labels, bpmn, collapsed, selected,
      onSelect, onNavigate, onCollapsedChange } = this;
    this.frame = this.host.render({ scene, prefix, title, notation, layout, label, locale, labels, bpmn,
      collapsed, selected,
      onSelect: id => { onSelect?.(id); this.selection.emit(id); },
      onNavigate: id => { onNavigate?.(id); this.navigation.emit(id); },
      onCollapsedChange: ids => { onCollapsedChange?.(ids); this.folds.emit(ids); },
    });
  }

  private commit() {
    if (this.committed === this.frame) return;
    this.committed = this.frame;
    const stage = this.stage.nativeElement;
    this.host.commit(this.frame, stage, id =>
      stage.querySelector<SVGElement>(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus());
  }

  activate(event: MouseEvent | KeyboardEvent, key?: string) {
    this.host.activate(this.stage.nativeElement, event.target as Element, event, key);
  }
}
