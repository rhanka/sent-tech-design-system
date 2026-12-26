import { signal } from "@preact/signals";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { createRef } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button.js";

afterEach(cleanup);

describe("Button (Preact)", () => {
  it("renders the shared DS class contract with the default variant, size and type", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.className).toBe("st-button st-button--primary st-button--md");
    expect(button.getAttribute("type")).toBe("button");
  });

  it("applies variant, size, type and a consumer class", () => {
    render(
      <Button variant="danger" size="lg" type="submit" className="extra">
        Delete
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button.className).toBe("st-button st-button--danger st-button--lg extra");
    expect(button.getAttribute("type")).toBe("submit");
  });

  it("forwards its ref to the <button> element (object and callback refs)", () => {
    const objectRef = createRef<HTMLButtonElement>();
    const callbackRef = vi.fn();
    render(
      <>
        <Button ref={objectRef}>One</Button>
        <Button ref={callbackRef}>Two</Button>
      </>,
    );
    expect(objectRef.current).toBe(screen.getByRole("button", { name: "One" }));
    expect(callbackRef).toHaveBeenCalledWith(screen.getByRole("button", { name: "Two" }));
  });

  it("warns for updated labels and ignores decorative content", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { rerender } = render(
        <Button aria-label="Save your draft for later">
          <span aria-hidden="true">A long decorative caption</span>
          Save your draft
        </Button>
      );
      expect(warn).not.toHaveBeenCalled();
      const label = "Save your drafts";
      rerender(<Button><span>{label}</span></Button>);
      await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining(label)));
      expect(screen.getByRole("button").textContent).toBe(label);
    } finally {
      warn.mockRestore();
    }
  });

  it("passes native attributes and events through", () => {
    const onClick = vi.fn();
    render(
      <Button disabled={false} aria-pressed="true" data-testid="b" onClick={onClick}>
        Toggle
      </Button>,
    );
    const button = screen.getByTestId("b");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("binds a signal-valued attribute to the DOM without re-rendering the component", async () => {
    const disabled = signal(false);
    let renders = 0;
    function Host() {
      renders += 1;
      return <Button disabled={disabled}>Send</Button>;
    }
    render(<Host />);
    const button = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    disabled.value = true;
    // @preact/signals flushes DOM bindings asynchronously.
    await waitFor(() => expect(button.disabled).toBe(true));
    disabled.value = false;
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(renders).toBe(1);
  });

  it("follows a className signal mutated post-mount and detaches refs on swap and unmount", async () => {
    const extra = signal("btn-before");
    const refA = vi.fn();
    const refB = createRef<HTMLButtonElement>();
    const { rerender, unmount } = render(
      <Button ref={refA} className={extra}>
        Action
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Action" }) as HTMLButtonElement;
    expect(button.className).toBe("st-button st-button--primary st-button--md btn-before");
    expect(refA).toHaveBeenLastCalledWith(button);

    extra.value = "btn-after";
    await waitFor(() =>
      expect(button.className).toBe("st-button st-button--primary st-button--md btn-after"),
    );

    rerender(
      <Button ref={refB} className={extra}>
        Action
      </Button>,
    );
    expect(refA).toHaveBeenLastCalledWith(null);
    expect(refB.current).toBe(button);

    unmount();
    expect(refB.current).toBeNull();
  });

  it("renders a leading decorative icon (aria-hidden) before children when icon is provided", () => {
    render(
      <Button icon="upload">
        <span>Importer</span>
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Importer" });
    const svg = button.querySelector("svg.st-icon");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(button.firstElementChild).toBe(svg);

    const plain = render(<Button>Plain</Button>);
    expect(plain.container.querySelector("svg.st-icon")).toBeNull();
  });
});
