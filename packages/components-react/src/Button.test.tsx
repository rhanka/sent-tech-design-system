import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Button } from "./Button.js";

afterEach(cleanup);

it("warns for long child text and keeps the native button ref and label", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const ref = React.createRef<HTMLButtonElement>();
    const view = render(<Button ref={ref}>Save your draft</Button>);
    expect(warn).not.toHaveBeenCalled();
    const label = "Save your drafts";
    view.rerender(<Button ref={ref}><span>{label}</span></Button>);
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining(label)));
    expect(ref.current).toBe(screen.getByRole("button", { name: label }));
    view.unmount();
    expect(ref.current).toBeNull();
  } finally {
    warn.mockRestore();
  }
});
