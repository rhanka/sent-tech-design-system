// @vitest-environment jsdom
import "@angular/compiler";
import { NgComponentOutlet } from "@angular/common";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from "@angular/platform-browser-dynamic/testing";
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import { it } from "vitest";
import { assertDeletionDialog } from "../../../../scripts/diagram-view/deletion-dialog-contract.mjs";
import { Tools } from "../../dist/diagram-view/Tools.js";

TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());

class OutletConsumer {
  readonly tools = Tools;
  panel: ToolPanel | undefined = undefined;
}
Component({
  standalone: true,
  imports: [NgComponentOutlet],
  template: `
    @if (panel; as active) {
      <ng-container *ngComponentOutlet="tools; inputs: { panel: active }" />
    }
  `,
})(OutletConsumer);

it("uses ConfirmDialog for diagram editor deletion questions", async () => {
  const view = TestBed.createComponent(OutletConsumer);
  try {
    await assertDeletionDialog(panel => {
      view.componentInstance.panel = panel;
      view.changeDetectorRef.markForCheck();
      view.detectChanges();
    }, "angular");
  } finally {
    view.destroy();
    TestBed.resetTestingModule();
  }
});
