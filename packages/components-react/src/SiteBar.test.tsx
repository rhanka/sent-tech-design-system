import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell.js";
import { AppChrome } from "./AppChrome.js";
import { IdentityMenu } from "./IdentityMenu.js";
import { OverflowMenu } from "./OverflowMenu.js";
import { Drawer } from "./Drawer.js";
import { Popover } from "./Popover.js";
import { Modal } from "./Modal.js";
import { NavRail } from "./NavRail.js";
import { PanelStack } from "./PanelStack.js";
import { PanelSection } from "./PanelSection.js";
import { Textarea } from "./Textarea.js";
import { NavShell } from "./NavShell.js";
import { CodeSnippet } from "./CodeSnippet.js";

afterEach(cleanup);

describe("Site bar and workspace", () => {
  it("routes phone actions once, exposes counts and keeps account actions in the drawer", () => {
    const onClick = vi.fn();
    const onLocaleChange = vi.fn();
    const { container } = render(<AppChrome mobileMenuOpen modeLabel="Mode" locale="en" colorMode="auto"
      onLocaleChange={onLocaleChange} closeLabel="Dismiss" nav={[{ label: "Minutes", href: "/minutes", titleOnly: true }]}
      services={[
        { label: "Comments", icon: "#", count: 3, mobileBar: true, description: "Unread", indicator: "!", opensDialog: true, onClick },
        { label: "More", icon: "+", items: [{ label: "Share", icon: ">", onClick }] }
      ]}
      mobileIdentity={<IdentityMenu defaultOpen accountLabel="Account" user={{ displayName: "Sam Fox" }}
        isAuthenticated variant="accordion" actions={[{ label: "Stop", onClick }]} />}
    />);
    const phone = container.querySelector(".st-appChrome__phoneActions")!;
    const trigger = phone.querySelector("button")!;
    expect(trigger.getAttribute("aria-label")).toBe("Comments (3)");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(document.getElementById(trigger.getAttribute("aria-describedby")!)?.textContent).toBe("Unread");
    expect(container.querySelector(".st-appChrome__documentTitle")?.textContent).toBe("Minutes");
    const drawer = screen.getByRole("dialog");
    expect(drawer.textContent).not.toContain("Comments");
    expect(drawer.querySelectorAll("a")).toHaveLength(1);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: /Share/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Français" }));
    expect(onLocaleChange).toHaveBeenCalledWith("fr");
    fireEvent.click(screen.getByRole("menuitem", { name: "Stop" }));
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("names the wide rail and keeps keyboard resizing available without automatic folding", () => {
    const { container } = render(<AppShell primaryRail="Tools" primaryRailLabel="Workspace" panelCollapse="none"
      panelResize panelResizeStep={8} navigationResizeLabel="Width" navigationPanel="Files" />);
    expect(container.querySelector('[data-panel-collapse="none"]')).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Workspace" })).toBeTruthy();
    const handle = screen.getByRole("separator", { name: "Width" });
    const width = Number(handle.getAttribute("aria-valuenow"));
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe(String(width + 8));
  });

  it("keeps independent bodies mounted, including when every section is closed", () => {
    const changed = vi.fn();
    const { container } = render(<PanelStack banded shape="independent" defaultOpenSections={["a", "b"]} onOpenSectionsChange={changed}>
      <PanelSection id="a" label="First" compact><input /></PanelSection>
      <PanelSection id="b" label="Second" basis="30%">Second body</PanelSection>
    </PanelStack>);
    expect(container.querySelectorAll(".st-panelSection__header--banded .st-panelSection__disclosure")).toHaveLength(2);
    expect(container.querySelector(".st-panelSection__icon")).toBeNull();
    const field = container.querySelector("input");
    expect(container.querySelectorAll(".st-panelSection--scrollOwner")).toHaveLength(2);
    const second = screen.getByRole("button", { name: "Second" });
    fireEvent.click(second);
    expect(changed).toHaveBeenLastCalledWith(["a"]);
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    expect(changed).toHaveBeenLastCalledWith([]);
    expect(container.querySelectorAll(".st-panelSection--scrollOwner")).toHaveLength(0);
    expect(container.querySelector("input")).toBe(field);
    fireEvent.click(second);
    expect(second.getAttribute("aria-expanded")).toBe("true");
  });

  it("names icon-only links and buttons and exposes compact input styles", () => {
    const select = vi.fn();
    const { container } = render(<NavShell flush>
      <NavRail iconOnly onItemSelect={select} items={[{ id: "a", label: "Inbox", icon: "I", href: "/" },
        { id: "b", label: "Tasks", description: "Waiting", indicator: "*", icon: "T" }]} />
      <Textarea bare /><CodeSnippet code="example" compact copyable={false} />
    </NavShell>);
    expect(screen.getByRole("link", { name: "Inbox" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tasks", description: "Waiting" })).toBeTruthy();
    expect(container.querySelector(".st-navRail__label")).toBeNull();
    expect(container.querySelectorAll(".st-iconButton--sm.st-iconButton--ghost")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Tasks" }), { detail: 0 });
    expect(select).toHaveBeenCalledWith("b", expect.objectContaining({ detail: 0 }));
    expect(container.querySelector(".st-navShell--flush .st-textarea--bare")).toBeTruthy();
    expect(container.querySelector(".st-codeSnippet.compact")).toBeTruthy();
  });

  it("keeps consumer handlers when a popover handles Escape inside a drawer", () => {
    const onClick = vi.fn(), onKeyDown = vi.fn(), onClose = vi.fn();
    render(<Drawer open fullBleed title="Tools" onKeyDown={onKeyDown} onClose={onClose}>
      <Popover trigger={<button>Details</button>} onClick={onClick}><button>More</button></Popover>
    </Drawer>);
    const trigger = screen.getByRole("button", { name: "Details" });
    fireEvent.click(trigger);
    expect(onClick).toHaveBeenCalledOnce();
    const item = screen.getByRole("button", { name: "More" });
    item.focus();
    fireEvent.keyDown(item, { key: "Escape" });
    expect(onKeyDown).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("dismisses the flat menu before the enclosing drawer", () => {
    render(<div aria-modal="true"><OverflowMenu label="Options" items={[{ label: "Expand", value: "all" }]} /></div>);
    const trigger = screen.getByRole("button", { name: "Options" });
    fireEvent.click(trigger);
    const item = screen.getByRole("menuitem", { name: "Expand" });
    item.focus();
    const drawer = vi.fn();
    window.addEventListener("keydown", drawer);
    try {
      fireEvent.keyDown(item, { key: "Escape" });
    } finally {
      window.removeEventListener("keydown", drawer);
    }
    expect(drawer).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps backdrop dismissal opt-in and supports a mandatory, unlocked dialog", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Modal open onClose={onClose} />);
    const backdrop = screen.getByRole("dialog").parentElement!;
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    rerender(<Modal open onClose={onClose} closeOnOutsideClick lockScroll={false} />);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(document.body.style.overflow).toBe("");
    rerender(<Modal open onClose={onClose} closeOnOutsideClick preventDismiss />);
    fireEvent.click(backdrop);
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(true);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<Modal open onClose={onClose} dismissible={false} />);
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("restores the opener across StrictMode replay and respects focus set in onClose", () => {
    const opener = document.body.appendChild(document.createElement("button"));
    const destination = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const first = render(<React.StrictMode><Modal open /></React.StrictMode>);
    first.unmount();
    expect(document.activeElement).toBe(opener);
    const second = render(<React.StrictMode><Modal open onClose={() => destination.focus()} /></React.StrictMode>);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    second.unmount();
    expect(document.activeElement).toBe(destination);
    destination.remove();
    opener.remove();
  });

  it("isolates two dialogs, closes only the top and restores the opener", () => {
    const closeA = vi.fn(), closeB = vi.fn();
    const view = (a: boolean, b: boolean) => <>
      <button type="button">Review</button>
      <Modal title="First" open={a} onClose={closeA}><button type="button">Continue</button></Modal>
      <Modal title="Second" open={b} onClose={closeB} zIndex={105} />
    </>;
    const { rerender } = render(view(false, false));
    const launch = screen.getByText("Review");
    launch.focus();
    rerender(view(true, false));
    const next = screen.getByText("Continue");
    expect(launch.hasAttribute("inert")).toBe(true);
    next.focus();
    rerender(view(true, true));
    expect(next.closest("[inert]")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(closeA).not.toHaveBeenCalled();
    rerender(view(true, false));
    expect(document.activeElement).toBe(next);
    rerender(view(false, false));
    expect(launch.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(launch);
  });
});
