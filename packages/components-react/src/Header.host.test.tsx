import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Header } from "./Header.js";
import { HOST_NS, type HostView } from "./host-bridge.js";

const slot = Symbol.for(HOST_NS);
const trigger = () => document.querySelector<HTMLButtonElement>(".st-header__page-button");

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, slot);
  document.documentElement.removeAttribute("style");
  vi.restoreAllMocks();
});

it("folds one persistent Header and recalculates the button from supplied props", () => {
  let view: HostView = "pending";
  let notify: ((next: HostView, late: boolean) => void) | undefined;
  const unsubscribe = vi.fn();
  const release = vi.fn();
  Object.assign(window, { [slot]: {
    view: () => view,
    answered: () => view !== "pending",
    claim: () => true,
    release,
    subscribe(fn: typeof notify) { notify = fn; return unsubscribe; },
  } });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{ width: 44, height: 44 }] as unknown as DOMRectList);
  const tree = render(<Header id="guide" title="Guide" navigation={[]} />);
  const header = tree.container.querySelector("header")!;
  expect(header.dataset.stHeaderView).toBe("pending");
  view = "collapsed";
  notify?.(view, false);
  expect(header.dataset.stHeaderView).toBe("collapsed");
  expect(trigger()).toBeNull();

  tree.rerender(<Header id="guide" title="Guide" actions={false} />);
  expect(trigger()?.getAttribute("aria-controls")).toBe("guide");
  tree.rerender(<Header id="guide" title="Guide"><input aria-label="Search guide" /></Header>);
  const field = tree.getByLabelText("Search guide") as HTMLInputElement;
  trigger()!.click();
  expect(document.activeElement).toBe(field);
  field.value = "saved";
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.activeElement).toBe(trigger());
  trigger()!.click();
  expect(field.value).toBe("saved");
  view = "full";
  notify?.(view, false);
  expect(trigger()).toBeNull();
  expect(header.dataset.stHeaderView).toBeUndefined();

  tree.rerender(<Header id="guide" title="Guide" hostMode="preserve"><input aria-label="Search guide" /></Header>);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(header.classList.contains("st-header--preserve")).toBe(true);
  view = "collapsed";
  tree.rerender(<Header id="guide" title="Guide"><input aria-label="Search guide" /></Header>);
  expect(trigger()).not.toBeNull();
  tree.unmount();
  expect(trigger()).toBeNull();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});

it("lets a mounted Header claim the bridge on update after the first unmounts", () => {
  let claimed = false;
  Object.assign(window, { [slot]: {
    view: () => "collapsed",
    claim() {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    release() { claimed = false; },
    subscribe: () => () => {},
  } });
  const first = render(<Header id="first" actions={<button>First action</button>} />);
  const second = render(<Header id="second" actions={<button>Second action</button>} />);
  const header = second.container.querySelector("header")!;
  expect(trigger()?.getAttribute("aria-controls")).toBe("first");
  expect(header.dataset.stHeaderView).toBeUndefined();

  first.unmount();
  second.rerender(<Header id="second" actions={<button>Second action</button>} />);
  expect(header.dataset.stHeaderView).toBe("collapsed");
  expect(trigger()?.getAttribute("aria-controls")).toBe("second");
});
