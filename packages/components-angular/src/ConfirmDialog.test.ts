// @vitest-environment jsdom
import "@angular/compiler";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from "@angular/platform-browser-dynamic/testing";
import { it } from "vitest";
import { assertConfirmDialog } from "../../../scripts/confirm-dialog-contract.mjs";
import { ConfirmDialog, type ConfirmDialogProps } from "../dist/ConfirmDialog.js";

TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());

class Consumer {
  state: ConfirmDialogProps = { title: "Archive contact", open: false };
  onConfirm: () => void = () => {};
  onCancel: () => void = () => {};
}
Component({
  standalone: true,
  imports: [ConfirmDialog],
  template: `
    <st-confirm-dialog [open]="state.open" [title]="state.title" [tone]="state.tone ?? 'default'"
      [locale]="state.locale" [busy]="state.busy ?? false" [error]="state.error"
      (confirm)="onConfirm()" (cancel)="onCancel()">
      The contact moves to the archive.
    </st-confirm-dialog>
  `,
})(Consumer);

it("implements the controlled confirmation contract", async () => {
  const view = TestBed.createComponent(Consumer);
  try {
    await assertConfirmDialog(({ onConfirm, onCancel, ...state }) => {
      Object.assign(view.componentInstance, { state, onConfirm, onCancel });
      view.changeDetectorRef.markForCheck();
      view.detectChanges();
    }, "angular");
  } finally {
    view.destroy();
    TestBed.resetTestingModule();
  }
});
