// @vitest-environment node
import React from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Modal } from "./Modal.js";

it("renders an open dialog on the server without layout-effect warnings", () => {
  const error = vi.spyOn(console, "error");
  try {
    expect(renderToString(<Modal open title="Review" />)).toContain('role="dialog"');
    expect(error).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});

it("centers a message only when requested", () => {
  expect(renderToString(<Modal open title="Message" alignment="center" />)).toContain('class="st-modal st-modal--center"');
  expect(renderToString(<Modal open title="Form"><input aria-label="Name" /></Modal>)).toContain('class="st-modal"');
});
