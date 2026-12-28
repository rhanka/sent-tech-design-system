import { NgTemplateOutlet } from "@angular/common";
import { IconButton } from "./IconButton.js";
import { Component, TemplateRef, ElementRef, ViewChild, EventEmitter, Input as NgInput, Output } from "@angular/core";

export interface NavRailItem {
  id: string;
  label: unknown;
  href?: string;
  active?: boolean;
  disabled?: boolean;
  badge?: unknown;
  icon?: string | TemplateRef<unknown>;
  indicator?: string | TemplateRef<unknown>;
  description?: string;
}

export type NavRailProps = {
  items?: NavRailItem[];
  iconOnly?: boolean;
  onItemSelect?: (id: string, event?: MouseEvent) => void;
  label?: string;
  activeItemId?: string;
  footer?: TemplateRef<unknown>;
  class?: string;
};

@Component({
  selector: "st-nav-rail",
  standalone: true,
  imports: [IconButton, NgTemplateOutlet],
  styles: [":host { display: contents; }"],
  template: `
    <nav #rail [attr.data-st-component]="componentName" [attr.aria-label]="label" [class]="hostClass">
      <div class="st-navRail__items">
        @for (item of items; track item.id) {
          @let name = itemName(item);
          @let descriptionId = item.description ? uid + '-state-' + item.id : null;
          @let current = isActive(item) ? 'page' : null;
          <ng-template #content>
            @if (item.icon) {
              <span class="st-navRail__icon">
                @if (typeof item.icon === "string") { {{ item.icon }} }
                @else { <ng-container [ngTemplateOutlet]="item.icon"></ng-container> }
              </span>
            }
            @if (!iconOnly) { <span class="st-navRail__label">{{ item.label }}</span> }
            @if (item.indicator != null) {
              <span class="st-navRail__indicator" aria-hidden="true">
                @if (typeof item.indicator === "string") { {{ item.indicator }} }
                @else { <ng-container [ngTemplateOutlet]="item.indicator"></ng-container> }
              </span>
            }
            @if (descriptionId) { <span hidden [id]="descriptionId">{{ item.description }}</span> }
            @if (item.badge != null) { <span class="st-navRail__badge">{{ item.badge }}</span> }
          </ng-template>
          @if (iconOnly) {
            <st-icon-button [class]="'st-navRail__item'" size="sm" variant="ghost"
              [href]="item.href" [disabled]="item.disabled" [title]="name" [aria-label]="name"
              [aria-current]="current" [aria-describedby]="descriptionId" (click)="selectItem(item, $event)">
              <ng-container [ngTemplateOutlet]="content"></ng-container>
            </st-icon-button>
          } @else if (item.href && !item.disabled) {
            <a [href]="item.href" class="st-navRail__item" [class.st-navRail__item--active]="isActive(item)"
              [attr.aria-current]="current" [attr.aria-describedby]="descriptionId"
              [attr.title]="name" (click)="selectItem(item)">
              <ng-container [ngTemplateOutlet]="content"></ng-container>
            </a>
          } @else {
            <button type="button" [disabled]="item.disabled || false"
              class="st-navRail__item" [class.st-navRail__item--active]="isActive(item)"
              [attr.aria-current]="current" [attr.aria-describedby]="descriptionId"
              [attr.title]="name" (click)="selectItem(item)">
              <ng-container [ngTemplateOutlet]="content"></ng-container>
            </button>
          }
        }
        <ng-content></ng-content>
      </div>
      @if (footer) {
        <footer class="st-navRail__footer"><ng-container [ngTemplateOutlet]="footer"></ng-container></footer>
      }
    </nav>
  `,
})
export class NavRail {
  static readonly stComponentName = "NavRail";
  readonly componentName = "NavRail";
  private static nextId = 0;
  readonly uid = "st-navRail-" + ++NavRail.nextId;
  @ViewChild("rail") private rail?: ElementRef<HTMLElement>;
  @NgInput() iconOnly = false;
  @NgInput() onItemSelect?: (id: string, event?: MouseEvent) => void;
  @NgInput() items: NavRailItem[] = [];
  @NgInput() label = "Primary navigation";
  @NgInput() activeItemId?: string;
  @NgInput() footer?: TemplateRef<unknown>;
  @NgInput("class") classInput?: string;

  @Output() readonly itemSelect = new EventEmitter<string>();

  get hostClass(): string {
    return ["st-navRail", this.iconOnly && "st-navRail--icons", this.classInput].filter(Boolean).join(" ");
  }

  isActive(item: NavRailItem): boolean {
    return item.active === true || item.id === this.activeItemId;
  }

  itemName(item: NavRailItem): string {
    return typeof item.label === "string" ? item.label : item.id;
  }

  focusItem(id: string): void {
    const index = this.items.findIndex(item => item.id === id);
    this.rail?.nativeElement.querySelectorAll<HTMLElement>("a.st-navRail__item, button.st-navRail__item")[index]?.focus();
  }

  selectItem(item: NavRailItem, event?: MouseEvent): void {
    if (item.disabled) return;
    if (event) this.onItemSelect?.(item.id, event);
    else this.onItemSelect?.(item.id);
    this.itemSelect.emit(item.id);
  }
}
