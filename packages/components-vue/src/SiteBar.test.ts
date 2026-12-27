import { afterEach, expect, it, vi } from "vitest";
import { enableAutoUnmount, mount } from "@vue/test-utils";
import { h, nextTick } from "vue";
import AppChrome from "./AppChrome.vue";
import IdentityMenu from "./IdentityMenu.vue";
import Drawer from "./Drawer.vue";
import OverflowMenu from "./OverflowMenu.vue";
import Modal from "./Modal.vue";
import NavRail from "./NavRail.vue";
import AgentRow from "./AgentRow.vue";
import ScopePanel from "./ScopePanel.vue";
import PanelStack from "./PanelStack.vue";
import PanelSection from "./PanelSection.vue";

enableAutoUnmount(afterEach);

it("keeps shortcuts outside the drawer and routes the service and account actions once", async () => {
  const action = vi.fn();
  const locale = vi.fn();
  const w = mount(AppChrome, {
    props: {
      services: [
        { label: "Comments", icon: "#", count: 3, mobileBar: true, description: "Unread", onClick: action },
        { label: "More", icon: "+", items: [{ label: "Share", onClick: action }] }
      ],
      mobileMenuOpen: true, colorMode: "auto", modeLabel: "Mode", locale: "en", onLocaleChange: locale,
      nav: [{ label: "Minutes", href: "/minutes", titleOnly: true }]
    },
    slots: { "mobile-identity": () => h(IdentityMenu, {
      user: { displayName: "Sam Fox" }, isAuthenticated: true, variant: "accordion", defaultOpen: true,
      actions: [{ label: "Stop", onClick: action }]
    }) }
  });
  const phone = w.get(".st-appChrome__phoneActions button");
  expect(phone.attributes("aria-label")).toBe("Comments (3)");
  expect(w.get(".st-appChrome__documentTitle").text()).toBe("Minutes");
  const drawer = w.get('[role="dialog"]');
  expect(drawer.text()).not.toContain("Comments");
  expect(drawer.findAll("a")).toHaveLength(1);
  await phone.trigger("click");
  await drawer.get("button.st-appChrome__drawerLink").trigger("click");
  for (const label of ["Français", "Stop"]) {
    await drawer.findAll("[role=menuitem]").find(el => el.text().includes(label))!.trigger("click");
  }
  expect(locale).toHaveBeenCalledWith("fr");
  expect(action).toHaveBeenCalledTimes(3);
});

it("keeps mounted sections when both collapse and accepts a new controlled selection", async () => {
  const w = mount(PanelStack, {
    props: { banded: true, shape: "independent", defaultOpenSections: ["a", "b"] },
    slots: { default: () => [h(PanelSection, { id: "a", label: "First", compact: true }, () => h("input")),
      h(PanelSection, { id: "b", label: "Second", basis: "30%" })] }
  });
  expect(w.findAll(".st-panelSection__header--banded .st-panelSection__disclosure")).toHaveLength(2);
  expect(w.find(".st-panelSection__icon").exists()).toBe(false);
  const input = w.get("input").element;
  expect(w.findAll(".st-panelSection--scrollOwner")).toHaveLength(2);
  for (const trigger of w.findAll("button")) await trigger.trigger("click");
  expect(w.emitted("update:openSections")).toEqual([[["b"]], [[]]]);
  expect(w.findAll(".st-panelSection--scrollOwner")).toHaveLength(0);
  await w.setProps({ openSections: ["b"] });
  expect(w.get(".st-panelSection--scrollOwner").attributes("data-panel-section-id")).toBe("b");
  expect(w.get("input").element).toBe(input);
});

it("labels the rail, compact agent activity and the scoped decision", async () => {
  const rail = mount(NavRail, { props: { iconOnly: true, items: [
    { id: "tasks", label: "Tasks", description: "Waiting", indicator: "*", icon: "T" },
    { id: "home", label: "Home", icon: "H", href: "#home" }
  ] } });
  expect(rail.get("button").attributes("aria-label")).toBe("Tasks");
  expect(rail.findAll(".st-iconButton--sm.st-iconButton--ghost")).toHaveLength(2);
  expect(rail.get("a").attributes("href")).toBe("#home");
  await rail.get("button").trigger("click");
  expect(rail.emitted("itemSelect")?.[0]).toEqual(["tasks", expect.objectContaining({ detail: 0 })]);
  expect(rail.get("[hidden]").text()).toBe("Waiting");
  expect(rail.find(".st-navRail__label").exists()).toBe(false);
  const row = mount(AgentRow, { props: { compact: true, activity: "loop", name: "Writer" }, slots: { tool: "Tool" } });
  expect(row.get(".st-agentRow__tool").text()).toBe("Tool");
  expect(row.get("[data-sign=loop]").attributes("aria-label")).toBe("Reprise automatique");
  const scope = mount(ScopePanel, { props: {
    scope: { kind: "agent", label: "Writer", id: "w" }, activeTab: "decisions",
    words: { answer: "Answer" }, decisions: [{ id: "d", title: "Save", context: "Draft", severity: "awaiting" }]
  } });
  expect(scope.get(".st-scopePanel__line small").text()).toBe("Draft");
  await scope.get(".st-scopePanel__line").trigger("click");
  expect(scope.emitted("answer")).toEqual([["d"]]);
});

it("keeps the top dialog active until unmounted, then restores both openers", async () => {
  const launch = document.body.appendChild(document.createElement("button"));
  launch.focus();
  const first = mount(Modal, { attachTo: document.body, props: { open: true, title: "First" } });
  await nextTick();
  const next = first.get("button").element;
  const second = mount(Modal, { attachTo: document.body, props: { open: true, title: "Second" } });
  await nextTick();
  expect(next.closest("[inert]")).toBeTruthy();
  await second.get("button").trigger("keydown", { key: "Escape" });
  expect(first.emitted("close")).toBeUndefined();
  expect(second.emitted("close")).toHaveLength(1);
  await second.setProps({ open: false });
  expect(document.activeElement).toBe(next);
  await first.setProps({ open: false });
  expect(document.activeElement).toBe(launch);
  expect(launch.hasAttribute("inert")).toBe(false);
  launch.remove();
});

it("returns drawer focus to its opener and supports a custom full-bleed heading", async () => {
  const launcher = document.body.appendChild(document.createElement("button"));
  launcher.focus();
  const wrapper = mount(Drawer, { attachTo: document.body, props: { open: true, fullBleed: true, title: "Work" },
    slots: { default: "<button>Return</button>" } });
  const panel = wrapper.get("aside");
  expect(document.activeElement).toBe(panel.element);
  expect(wrapper.find(".st-drawer__header").exists()).toBe(false);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
  expect(document.activeElement).toBe(wrapper.get("button").element);
  await wrapper.setProps({ open: false });
  expect(document.activeElement).toBe(launcher);
  launcher.remove();
});

it("retains the default Escape and scroll policies and opts into outside clicks", async () => {
  const modal = mount(Modal, { attachTo: document.body, props: { open: true } });
  const backdrop = modal.get(".st-modal__backdrop");
  await backdrop.trigger("click");
  expect(modal.emitted("close")).toBeUndefined();
  expect(document.body.style.overflow).toBe("hidden");
  await backdrop.trigger("keydown", { key: "Escape" });
  await modal.setProps({ closeOnOutsideClick: true, lockScroll: false });
  await backdrop.trigger("click");
  expect(document.body.style.overflow).toBe("");
  expect(modal.emitted("close")).toHaveLength(2);
  await modal.setProps({ preventDismiss: true });
  await backdrop.trigger("click");
  const escape = () => backdrop.element.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Escape", bubbles: true, cancelable: true,
  }));
  expect(escape()).toBe(true);
  expect(modal.find("button").exists()).toBe(false);
  await modal.setProps({ preventDismiss: false, dismissible: false });
  expect(escape()).toBe(true);
  expect(modal.emitted("close")).toHaveLength(2);
});

it("returns focus to the flat menu trigger without dismissing the drawer", async () => {
  const menu = mount(OverflowMenu, { attachTo: document.body, attrs: { "aria-modal": "true" },
    props: { label: "Options", items: [{ label: "Expand", value: "all" }] } });
  const trigger = menu.get("button");
  await trigger.trigger("click");
  const item = menu.get<HTMLElement>("[role=menuitem]");
  item.element.focus();
  const drawer = vi.fn();
  window.addEventListener("keydown", drawer);
  try {
    await item.trigger("keydown", { key: "Escape" });
  } finally {
    window.removeEventListener("keydown", drawer);
  }
  expect(drawer).not.toHaveBeenCalled();
  expect(menu.find("[role=menu]").exists()).toBe(false);
  expect(document.activeElement).toBe(trigger.element);
});
