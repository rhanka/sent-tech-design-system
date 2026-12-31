import { isPlatformBrowser, NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  afterEveryRender, afterNextRender, ChangeDetectorRef, Component, DestroyRef, ElementRef, inject,
  EventEmitter, Input, Output, PLATFORM_ID, ViewChild, ViewEncapsulation,
} from "@angular/core";
import { DiagramViewHost, type DiagramViewProps as SharedViewProps, type ViewFrame } from "@sentropic/diagram-canvas/views/host";
import { ViewAttributes } from "./diagram-view-attributes.js";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import { IconButton } from "./IconButton.js";
import { Tooltip } from "./Tooltip.js";
export type DiagramViewProps = SharedViewProps;

@Component({
  selector: "st-diagram-view",
  standalone: true,
  imports: [Button, Icon, IconButton, Tooltip, NgComponentOutlet, NgTemplateOutlet, ViewAttributes],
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
        @if (frame.edit; as editControl) {
          <strong class="st-diagramView-title">{{frame.title}}</strong>
          <div class="st-diagramView-camera">
            @for (control of editControl.camera; track control.action) {
              <st-tooltip [content]="control.label" placement="bottom">
                <st-icon-button variant="secondary" [aria-label]="control.label" (click)="host.command(stage, control.action)">
                  <st-icon [name]="control.icon" />
                </st-icon-button>
              </st-tooltip>
            }
          </div>
          <span class="st-diagramView-edit"><st-button (click)="edit()">{{editControl.label}}</st-button></span>
          @if (frame.panel; as panel) {
            <ng-container *ngComponentOutlet="tools; inputs: { panel: panel }" />
          }
        } @else {
          @for (control of frame.controls; track control.action) {
            <st-button variant="secondary" size="sm" [aria-label]="control.label"
              (click)="host.command(stage, control.action)">{{control.text}}</st-button>
          }
        }
      </div>
      @if (frame.notes; as notes) { <details><summary>{{notes.summary}}</summary><p>{{notes.text}}</p></details> }
      @if (frame.error) { <p role="alert">{{frame.error}}</p> }
      <div #stage class="st-diagramView-stage" role="region" tabindex="0" [attr.aria-label]="frame.title"
        [attr.data-editing]="frame.panel ? '' : null" (scroll)="host.scroll()"
        (click)="activate($event)" (keydown)="activate($event, $event.key)"
        (wheel)="host.wheel(stage, $event)"
        (pointerdown)="host.down(stage, $event)" (pointermove)="host.move(stage, $event)"
        (pointerup)="host.up($event)" (pointercancel)="host.cancel($event.pointerId)"
        (lostpointercapture)="host.lost(stage, $event.pointerId)">
        @if (frame.plan; as plan) {
          <svg [stViewAttrs]="plan.root.attrs">
            <ng-container *ngTemplateOutlet="nodes; context: { $implicit: plan.root.children }" />
          </svg>
        }
        @for (h of frame.panel?.handles; track h.id) {
          <button type="button" class="st-diagramView-handle" [attr.aria-label]="h.name"
            [title]="h.name" [attr.data-handle]="h.id" [attr.data-kind]="h.kind" [style.left.px]="h.left" [style.top.px]="h.top"
            [style.--st-link-handle-x]="h.dx ? h.dx + 'px' : null" [style.--st-link-handle-y]="h.dy ? h.dy + 'px' : null">
            @if (h.kind === "handle") { <st-icon name="move" /> }
          </button>
        }
        @if (frame.panel) {
          <div class="st-diagramView-reconnectNotice" role="alert"
            [style.left.px]="frame.panel.reconnectNotice?.left" [style.top.px]="frame.panel.reconnectNotice?.top">{{frame.panel.reconnectNotice?.message}}</div>
        }
      </div>
      @if (frame.plan?.legend; as legend) {
        @if (legend.typeKey) {
          <div class="st-diagramView-legend">
            <svg [stViewAttrs]="legend.root.attrs">
              <ng-container *ngTemplateOutlet="nodes; context: { $implicit: legend.root.children }" />
            </svg>
          </div>
        } @else {
          <details class="st-diagramView-legend" open>
            <summary>{{legend.title}}</summary>
            <svg [stViewAttrs]="legend.root.attrs">
              <ng-container *ngTemplateOutlet="nodes; context: { $implicit: legend.root.children }" />
            </svg>
          </details>
        }
      }
      @if (frame.notice) { <p role="status">{{frame.notice}}</p> }
    </figure>
    <ng-template #nodes let-children>
      @for (s of children; track $index) {
        @switch (s.tag) {
          @case ("svg") { <svg [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg> }
          @case ("g") { <svg:g [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:g> }
          @case ("defs") { <svg:defs [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:defs> }
          @case ("mask") { <svg:mask [stViewAttrs]="s.attrs"><ng-container *ngTemplateOutlet="nodes; context: { $implicit: s.children }" /></svg:mask> }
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
  @Input() typeKey?: boolean;
  @Input() bpmn?: DiagramViewProps["bpmn"];
  @Input() collapsed?: readonly string[];
  @Input() selected?: string | null;
  @Input() onSelect?: DiagramViewProps["onSelect"];
  @Input() onNavigate?: DiagramViewProps["onNavigate"];
  @Input() onCollapsedChange?: DiagramViewProps["onCollapsedChange"];
  @Input() editing?: DiagramViewProps["editing"];
  @Input() onSnapshot?: DiagramViewProps["onSnapshot"];
  @Input() onDone?: DiagramViewProps["onDone"];
  @Input() onEditorError?: DiagramViewProps["onEditorError"];
  // The public names support both callback inputs and Angular event bindings.
  @Output("onSelect") readonly selection = new EventEmitter<string>();
  @Output("onNavigate") readonly navigation = new EventEmitter<string>();
  @Output("onCollapsedChange") readonly folds = new EventEmitter<readonly string[]>();
  @Output("onSnapshot") readonly snapshots = new EventEmitter<Parameters<NonNullable<DiagramViewProps["onSnapshot"]>>[0]>();
  @Output("onDone") readonly exits = new EventEmitter<Parameters<NonNullable<DiagramViewProps["onDone"]>>[0]>();
  @Output("onEditorError") readonly errors = new EventEmitter<string>();
  @ViewChild("stage") private stage!: ElementRef<HTMLDivElement>;

  private readonly cd = inject(ChangeDetectorRef);
  readonly host = new DiagramViewHost(() => {
    this.update();
    this.cd.markForCheck();
  });
  frame!: ViewFrame;
  private committed?: ViewFrame;
  tools: typeof import("./diagram-view/Tools.js").Tools | null = null;

  edit() {
    return this.host.edit(this.stage.nativeElement, async () => { this.tools = (await import("./diagram-view/Tools.js")).Tools; }, (callback, delay) => {
      const timer = setTimeout(callback, delay);
      return () => clearTimeout(timer);
    });
  }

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
  // Emit the session exit before Angular disconnects output listeners.
  ngOnDestroy() { this.host.dispose(); }

  private update() {
    const { scene, prefix, title, notation, layout, label, locale, labels, bpmn, collapsed, selected, typeKey,
      onSelect, onNavigate, onCollapsedChange } = this;
    this.frame = this.host.render({ scene, prefix, title, notation, layout, label, locale, labels, bpmn, typeKey,
      collapsed, selected, editing: this.editing,
      onSnapshot: snapshot => { this.onSnapshot?.(snapshot); this.snapshots.emit(snapshot); },
      onDone: reason => { this.onDone?.(reason); this.exits.emit(reason); },
      onEditorError: message => { this.onEditorError?.(message); this.errors.emit(message); },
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
