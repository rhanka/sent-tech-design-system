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
