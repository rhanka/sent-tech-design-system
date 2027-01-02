import {
  afterEveryRender, ChangeDetectorRef, Component, ElementRef, EventEmitter,
  inject, Input, Output, TemplateRef, ViewChild,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import {
  carouselInitialIndex, carouselItemLabel, carouselLabels, carouselWaitingKey, mountCarousel,
} from "@sentropic/design-system-carousel-core";
import type {
  CarouselController, CarouselLabels, CarouselPresentationOptions, CarouselPreview, CarouselSlide, CarouselStage, CarouselWaiting,
} from "@sentropic/design-system-carousel-core";

export interface CarouselItem extends CarouselSlide {
  content?: string | TemplateRef<{ $implicit: CarouselItem; index: number }>;
}

export interface CarouselProps extends CarouselPresentationOptions {
  label: string;
  items: readonly CarouselItem[];
  background?: TemplateRef<unknown>;
  details?: TemplateRef<unknown>;
  control?: { current: CarouselController | null };
}

@Component({
  selector: "st-carousel",
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <div class="st-carousel" role="group" [attr.aria-roledescription]="text.carousel" [attr.aria-label]="label">
      <div class="st-carousel__stage" [attr.data-stage]="staged ? '3d' : '2d'">
        @if (staged) {
          <div class="st-carousel__background" aria-hidden="true">
            <ng-container [ngTemplateOutlet]="background ?? null" />
          </div>
        }
        <div class="st-carousel__track" #track tabindex="0" role="group" [attr.aria-label]="label">
          @for (item of items; track item.id; let index = $index) {
            <div class="st-carousel__item" [attr.data-carousel-id]="item.id" role="group" [attr.aria-roledescription]="text.item"
              [attr.aria-label]="name(index)" [attr.aria-hidden]="index !== active ? 'true' : null"
              [attr.aria-disabled]="isDisabled(index) ? 'true' : null">
              @if (!staged && item.image; as image) {
                <img class="st-carousel__image" [src]="image.src" [alt]="image.alt" />
              }
              @if (template(item); as itemTemplate) {
                <ng-container [ngTemplateOutlet]="itemTemplate" [ngTemplateOutletContext]="{ $implicit: item, index }" />
              } @else {
                {{ item.content }}
              }
              @if (item.lockedReason) { <p>{{ item.lockedReason }}</p> }
            </div>
          }
        </div>
      </div>
      <ng-container [ngTemplateOutlet]="details ?? null" />
      @if (items.length > 1) {
        <div class="st-carousel__controls">
          <button type="button" [attr.aria-label]="text.previous" [disabled]="!wraps && active <= 0"
            (click)="controller?.previous()"><span aria-hidden="true">←</span></button>
          @if (dots !== false) {
            <div class="st-carousel__dots">
              @for (item of items; track item.id; let index = $index) {
                <button type="button" [attr.aria-label]="name(index)" [attr.aria-current]="index === active ? 'true' : null"
                  (click)="controller?.go(index)"></button>
              }
            </div>
          } @else {
            <span aria-hidden="true">{{ active + 1 }} / {{ items.length }}</span>
          }
          <button type="button" [attr.aria-label]="text.next" [disabled]="!wraps && active >= items.length - 1"
            (click)="controller?.next()"><span aria-hidden="true">→</span></button>
        </div>
      }
      <div class="st-carousel__announcement" aria-live="polite" aria-atomic="true">
        {{ items[active] ? name(active) : "" }}
      </div>
    </div>
  `,
})
export class Carousel implements CarouselProps {
  static readonly stComponentName = "Carousel";

  @Input({ required: true }) label!: string;
  @Input({ required: true }) items!: readonly CarouselItem[];
  @Input() labels?: CarouselLabels;
  @Input() background?: TemplateRef<unknown>;
  @Input() details?: TemplateRef<unknown>;
  @Input() control?: { current: CarouselController | null };
  @Input() stageAvailable?: boolean;
  @Input() dots?: boolean;
  @Input() index?: number;
  @Input() listKey?: string;
  @Input() loop?: boolean;
  @Input() instant?: boolean;
  @Input() disabled?: (index: number) => boolean;
  @Input() onPosition?: (position: number, wrapped?: number) => void;
  @Input() onPreview?: (preview: CarouselPreview) => void;
  @Input() waiting?: CarouselWaiting;
  @Input() holdDelay?: number;
  @Input() onLoadOrder?: (indices: readonly number[]) => void;
  @Input() onStage?: (stage: CarouselStage) => void;
  @Output() readonly settle = new EventEmitter<number>();

  @ViewChild("track", { static: true }) private track!: ElementRef<HTMLDivElement>;
  private readonly changeDetector = inject(ChangeDetectorRef);
  private mounted?: ReturnType<typeof mountCarousel>;
  private settled?: number;
  private assignedControl?: { current: CarouselController | null };
  private previousLayout = "";
  private previousList?: string;
  private previousCalm = false;
  private previousWaiting = "";

  constructor() {
    afterEveryRender({ mixedReadWrite: () => this.updateCarousel() });
  }

  get controller() { return this.mounted?.controller ?? null; }
  get active() { return this.settled ?? carouselInitialIndex(this.items.length, this.index); }
  get staged() { return Boolean(this.background && this.stageAvailable !== false); }
  get wraps() { return this.loop && this.items.length > 1; }
  private get calm() { return Boolean(this.instant || this.stageAvailable === false); }

  get text() { return this.labels ?? carouselLabels; }
  name(index: number) { return carouselItemLabel(this.items, index, this.text); }
  template(item: CarouselItem) { return typeof item.content === "string" ? undefined : item.content; }
  isDisabled(index: number) { return Boolean(this.items[index]?.lockedReason || this.disabled?.(index)); }

  private updateCarousel() {
    const layout = JSON.stringify(this.items.map(item => item.id));
    const waitingKey = carouselWaitingKey(this.items, this.staged, this.waiting, this.holdDelay);
    if (!this.mounted) {
      this.previousLayout = layout;
      this.previousList = this.listKey;
      this.previousCalm = this.calm;
      this.previousWaiting = waitingKey;
      this.mounted = mountCarousel(this.track.nativeElement, () => ({
        index: this.index,
        items: this.items,
        staged: this.staged,
        waiting: this.waiting,
        holdDelay: this.holdDelay,
        onLoadOrder: order => this.onLoadOrder?.(order),
        onStage: stage => this.onStage?.(stage),
        loop: this.loop,
        instant: this.calm,
        disabled: index => this.isDisabled(index),
        onPosition: (position, wrapped) => this.onPosition?.(position, wrapped),
        onPreview: preview => this.onPreview?.(preview),
        onSettle: index => {
          this.settled = index;
          this.changeDetector.markForCheck();
          this.settle.emit(index);
        },
      }));
    }
    if (this.control !== this.assignedControl) {
      if (this.assignedControl?.current === this.controller) this.assignedControl.current = null;
      this.assignedControl = this.control;
      if (this.control) this.control.current = this.controller;
    }
    if (layout !== this.previousLayout) {
      this.previousLayout = layout;
      this.mounted.refresh();
    }
    if (this.listKey !== this.previousList) {
      this.previousList = this.listKey;
      this.mounted.controller.reset(carouselInitialIndex(this.items.length, this.index));
    }
    if (this.calm !== this.previousCalm || waitingKey !== this.previousWaiting) {
      this.previousWaiting = waitingKey;
      this.previousCalm = this.calm;
      this.mounted.controller.syncMotion();
    }
  }

  ngOnDestroy() {
    if (this.assignedControl?.current === this.controller) this.assignedControl.current = null;
    this.mounted?.destroy();
  }
}
