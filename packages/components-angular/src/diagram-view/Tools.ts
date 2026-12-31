import { NgTemplateOutlet } from "@angular/common";
import { Component, Input } from "@angular/core";
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import { Input as TextInput } from "../Input.js";
import { Select } from "../Select.js";
import { Button } from "../Button.js";
import { Icon } from "../Icon.js";
import { IconButton } from "../IconButton.js";
import { Tooltip } from "../Tooltip.js";
import { Modal } from "../Modal.js";

@Component({
  standalone: true,
  imports: [NgTemplateOutlet, TextInput, Select, Button, Icon, IconButton, Tooltip, Modal],
  styles: [":host { display: contents; }"],
  template: `
    <ng-template #action let-b>
      <span [attr.data-action]="b.id" [attr.data-variant]="b.variant">
        @if (b.icon) {
          <st-tooltip [content]="b.label">
            <st-icon-button [variant]="b.variant === 'danger' ? 'danger' : 'secondary'" [aria-label]="b.label"
              [aria-pressed]="b.pressed" [aria-expanded]="b.expanded" [disabled]="b.disabled" (click)="b.run()">
              <st-icon [name]="b.icon" />
            </st-icon-button>
          </st-tooltip>
        } @else {
          <st-button [variant]="b.variant" size="sm" [disabled]="b.disabled" (click)="b.run()">{{b.label}}</st-button>
        }
      </span>
    </ng-template>
    <section class="st-diagramView-panel" [attr.aria-label]="panel.label" (keydown)="panel.key($event)">
      @if (panel.deletion; as dialog) {
        <st-modal [open]="true" [title]="dialog.title" [preventDismiss]="true" size="sm">
          @if (dialog.choices.length) {
            <fieldset class="st-diagramView-deleteChoices" [attr.aria-label]="dialog.title">
              @for (choice of dialog.choices; track choice.value) {
                <label><input type="radio" [name]="dialog.group" [checked]="dialog.value === choice.value"
                  (change)="dialog.pick(choice.value)" />{{choice.label}}</label>
              }
            </fieldset>
          }
          @if (dialog.warnings.length) {
            <div role="note" aria-live="polite">
              @for (warning of dialog.warnings; track warning) { <p>{{warning}}</p> }
            </div>
          }
          <span slot="footer" data-action="validate-delete"><st-button variant="danger" [disabled]="dialog.disabled" (click)="dialog.apply()">{{dialog.accept}}</st-button></span>
          <span slot="footer" data-action="cancel-delete" data-modal-initial-focus><st-button variant="secondary" (click)="dialog.dismiss()">{{dialog.cancel}}</st-button></span>
        </st-modal>
      }
      <ng-container *ngTemplateOutlet="action; context: { $implicit: panel.save }" />
      <div class="st-diagramView-tools">
        <div>
          @for (b of panel.modes; track b.id) {
            <ng-container *ngTemplateOutlet="action; context: { $implicit: b }" />
          }
        </div>
        <div>
          @for (b of panel.history; track b.id) {
            <ng-container *ngTemplateOutlet="action; context: { $implicit: b }" />
          }
        </div>
      </div>
      <div class="st-diagramView-inspector" [attr.data-folded]="!panel.disclosure.expanded">
        <div class="st-diagramView-status">
          <span role="status">{{panel.status}}</span>
          @if (!panel.confirm) {
            <ng-container *ngTemplateOutlet="action; context: { $implicit: panel.disclosure }" />
          }
        </div>
        @if (panel.refusal) { <div class="st-diagramTools__refusal" role="alert">{{panel.refusal}}</div> }
        <div class="st-diagramView-fields" [attr.data-empty]="panel.empty">
          @for (f of panel.fields; track f.id) {
            <div [attr.data-field]="f.id">
              @if (f.options; as options) {
                <st-select [label]="f.label" [modelValue]="f.value" [options]="options" (modelValueChange)="f.set($event)" />
              } @else {
                <st-input [label]="f.label" [modelValue]="f.value" (modelValueChange)="f.set($event)" />
              }
              @if (f.action) { <ng-container *ngTemplateOutlet="action; context: { $implicit: f.action }" /> }
            </div>
          }
          @if (panel.hint) { <div class="st-diagramView-hint">{{panel.hint}}</div> }
          @if (panel.actions.length) {
            <div class="st-diagramView-actions">
              @for (b of panel.actions; track b.id) {
                <ng-container *ngTemplateOutlet="action; context: { $implicit: b }" />
              }
            </div>
          }
        </div>
      </div>
    </section>
  `,
})
export class Tools {
  @Input({ required: true }) panel!: ToolPanel;
}
