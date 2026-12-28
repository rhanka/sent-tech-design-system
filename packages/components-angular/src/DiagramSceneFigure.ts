import { isPlatformBrowser } from "@angular/common";
import {
  Component, ElementRef, inject, Input, PLATFORM_ID, ViewChild,
  type AfterViewInit, type OnChanges, type OnDestroy, type SimpleChanges,
} from "@angular/core";
import { h, render } from "preact";
import {
  DiagramSceneFigure as Figure,
  type ResolvedSceneFigureProps,
} from "@sentropic/design-system-preact";
import { cardLineMeasurer } from "@sentropic/diagram-canvas/diagramCardModel";
import {
  collapsedOccurrencesOf, layoutScene, resolveScene, resolveSceneLabels,
  resolveSceneLocale, sceneLabelOptions, sceneTextRows,
} from "@sentropic/diagram-canvas/diagramSceneModel";

export type DiagramSceneFigureProps = ResolvedSceneFigureProps;

/** The server exposes the same text alternative as the interactive figure. */
export function diagramTextRows(props: DiagramSceneFigureProps) {
  const { document, labels, locale, hostLocale } = props;
  const input = {
    ...props,
    ...sceneLabelOptions(document.profileRefs, labels, locale, hostLocale),
    measureLines: props.measureLines ?? cardLineMeasurer(props.measure),
    collapsed: props.collapsed ?? props.defaultFolds ?? collapsedOccurrencesOf(props.view),
  };
  const layout = layoutScene(input);
  if (layout.status === "refused") {
    const language = resolveSceneLocale(document.profileRefs, locale, hostLocale);
    return [resolveSceneLabels(language, labels).unavailable(layout.refusals[0]?.code ?? "refused")];
  }
  return sceneTextRows(resolveScene(layout, input), document, labels);
}

/**
 * Angular owns the inputs and the host lifetime. The existing interactive
 * figure owns the drawing, language observer, camera, folds and worker.
 */
@Component({
  selector: "st-diagram-scene-figure",
  standalone: true,
  host: { ngSkipHydration: "true" },
  template: `
    @if (browser) {
      <div #mount></div>
    } @else {
      <figure [attr.data-st-component]="componentName" [attr.lang]="locale ?? hostLocale" [attr.aria-label]="label ?? title">
        @if (title) { <figcaption>{{ title }}</figcaption> }
        @for (row of rows; track $index) { <p>{{ row }}</p> }
      </figure>
    }
  `,
})
export class DiagramSceneFigure implements OnChanges, AfterViewInit, OnDestroy {
  static readonly stComponentName = "DiagramSceneFigure";
  readonly componentName = DiagramSceneFigure.stComponentName;

  @Input({ required: true }) document!: DiagramSceneFigureProps["document"];
  @Input({ required: true }) presentation!: DiagramSceneFigureProps["presentation"];
  @Input({ required: true }) registry!: DiagramSceneFigureProps["registry"];
  @Input() view?: DiagramSceneFigureProps["view"];
  @Input() bindings?: DiagramSceneFigureProps["bindings"];
  @Input() authoredGeometry?: DiagramSceneFigureProps["authoredGeometry"];
  @Input() linkBridges?: DiagramSceneFigureProps["linkBridges"];
  @Input() hints?: DiagramSceneFigureProps["hints"];
  @Input() metrics?: DiagramSceneFigureProps["metrics"];
  @Input() rowPack?: DiagramSceneFigureProps["rowPack"];
  @Input() targetWidth?: DiagramSceneFigureProps["targetWidth"];
  @Input() portrait?: DiagramSceneFigureProps["portrait"];
  @Input() measure?: DiagramSceneFigureProps["measure"];
  @Input() iconBindings?: DiagramSceneFigureProps["iconBindings"];
  @Input() strictIcons?: DiagramSceneFigureProps["strictIcons"];
  @Input() depthParityStart?: DiagramSceneFigureProps["depthParityStart"];
  @Input() legend?: DiagramSceneFigureProps["legend"];
  @Input() legendLabels?: DiagramSceneFigureProps["legendLabels"];
  @Input() palette?: DiagramSceneFigureProps["palette"];
  @Input() measureLines?: DiagramSceneFigureProps["measureLines"];
  @Input() collapsed?: DiagramSceneFigureProps["collapsed"];
  @Input() defaultFolds?: DiagramSceneFigureProps["defaultFolds"];
  @Input() title?: DiagramSceneFigureProps["title"];
  @Input() label?: DiagramSceneFigureProps["label"];
  @Input() compact?: DiagramSceneFigureProps["compact"];
  @Input() fitToWindow?: DiagramSceneFigureProps["fitToWindow"];
  @Input() locale?: DiagramSceneFigureProps["locale"];
  @Input() hostLocale?: DiagramSceneFigureProps["hostLocale"];
  @Input() labels?: DiagramSceneFigureProps["labels"];
  @Input() resolveGlyph?: DiagramSceneFigureProps["resolveGlyph"];
  @Input() onFoldChange?: DiagramSceneFigureProps["onFoldChange"];
  @Input() onSelect?: DiagramSceneFigureProps["onSelect"];
  @Input() onLayout?: DiagramSceneFigureProps["onLayout"];
  @Input() onCameraChange?: DiagramSceneFigureProps["onCameraChange"];
  @Input() layoutCache?: DiagramSceneFigureProps["layoutCache"];
  @Input() foldPresets?: DiagramSceneFigureProps["foldPresets"];
  @Input() cameraTransitionMs?: DiagramSceneFigureProps["cameraTransitionMs"];
  @Input() onSizeChange?: DiagramSceneFigureProps["onSizeChange"];
  @Input() onRouteLabels?: DiagramSceneFigureProps["onRouteLabels"];
  @Input() onPortraitChange?: DiagramSceneFigureProps["onPortraitChange"];

  protected readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected rows: readonly string[] = [];
  @ViewChild("mount") private mount?: ElementRef<HTMLDivElement>;
  private readonly inputs = {} as DiagramSceneFigureProps;

  ngOnChanges(changes: SimpleChanges) {
    for (const [name, change] of Object.entries(changes)) {
      Object.assign(this.inputs, { [name]: change.currentValue });
    }
    if (!this.browser) this.rows = diagramTextRows(this.inputs);
    else if (this.mount) this.draw();
  }

  ngAfterViewInit() {
    if (this.mount) this.draw();
  }

  private draw() {
    render(h(Figure, this.inputs), this.mount!.nativeElement);
  }

  ngOnDestroy() {
    if (this.mount) render(null, this.mount.nativeElement);
  }
}
