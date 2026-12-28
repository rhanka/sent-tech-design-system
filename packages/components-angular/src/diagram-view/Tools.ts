import { Component, Input } from "@angular/core";
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import { Input as TextInput } from "../Input.js";
import { Select } from "../Select.js";
import { Button } from "../Button.js";

@Component({
  standalone: true,
  imports: [TextInput, Select, Button],
  template: `
    <section class="st-diagramView-panel" [attr.aria-label]="panel.label" (keydown)="panel.key($event)">
      <div class="st-diagramView-tools">
        @for (b of panel.toolbar; track b.id) {
          <span [attr.data-action]="b.id">
            <st-button [variant]="b.variant" [disabled]="b.disabled" (click)="b.run()">{{b.label}}</st-button>
          </span>
        }
        <span role="status">{{panel.status}}</span>
      </div>
      @if (panel.refusal) { <div role="alert">{{panel.refusal}}</div> }
      <div class="st-diagramView-fields">
        @for (f of panel.fields; track f.id) {
          <div [attr.data-field]="f.id">
            @if (f.options; as options) {
              <st-select [label]="f.label" [modelValue]="f.value" [options]="options" (modelValueChange)="f.set($event)" />
            } @else {
              <st-input [label]="f.label" [modelValue]="f.value" (modelValueChange)="f.set($event)" />
            }
          </div>
        }
      </div>
      @if (panel.hint) { <div>{{panel.hint}}</div> }
      @if (panel.actions.length) {
        <div class="st-diagramView-tools">
          @for (b of panel.actions; track b.id) {
            <span [attr.data-action]="b.id">
              <st-button [variant]="b.variant" [disabled]="b.disabled" (click)="b.run()">{{b.label}}</st-button>
            </span>
          }
        </div>
      }
    </section>
  `,
})
export class Tools {
  @Input({ required: true }) panel!: ToolPanel;
}
