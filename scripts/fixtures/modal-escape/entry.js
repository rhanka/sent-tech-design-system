import { controls as angularControls, show as showAngular } from "./angular.js";
import { mount } from "svelte";
import { createApp } from "vue";
import React from "react";
import { createRoot } from "react-dom/client";
import { h, render } from "preact";
import * as hooks from "preact/hooks";
import SvelteDialog from "./Dialog.svelte";
import VueDialog from "./Dialog.vue";
import SvelteControls from "./Controls.svelte";
import VueControls from "./Controls.vue";
import * as react from "../../../packages/components-react/dist/catalog.js";
import { AppHeader } from "../../../packages/components-preact/dist/AppHeader.js";
import { IdentityMenu } from "../../../packages/components-preact/dist/IdentityMenu.js";
import { Drawer } from "../../../packages/components-preact/dist/Drawer.js";
import { Modal } from "../../../packages/components-preact/dist/Modal.js";
import { OverflowMenu } from "../../../packages/components-preact/dist/OverflowMenu.js";
import { MenuPopover } from "../../../packages/components-preact/dist/MenuPopover.js";
import { Popover } from "../../../packages/components-preact/dist/Popover.js";
import { IconButton } from "../../../packages/components-preact/dist/IconButton.js";

function controlsFixture(create, { useState }, components) {
  function Controls() {
    const [menuOpen, setMenu] = useState(false);
    const [open, setOpen] = useState(false);
    const account = { isAuthenticated: true, user: { displayName: "Sam" }, variant: "accordion" };
    return create("div", null,
      create(components.AppHeader, { compact: true, menuOpen, onMenuToggle: () => setMenu(!menuOpen),
        nav: "Desktop nav", actions: "Desktop actions", drawer: "Pages" }),
      create(components.IdentityMenu, account),
      create(components.IdentityMenu, { ...account, siteBar: true }),
      create(components.IconButton, { href: "#file", "aria-label": "Save", id: "save", target: "_blank",
        rel: "noreferrer", download: "file.txt" }, "Y"),
      create("button", { id: "open", onClick: () => setOpen(true) }, "Tools"),
      create(components.Drawer, { open, title: "Tools" }));
  }
  return create(Controls);
}

export function controls(framework) {
  const target = document.querySelector("main");
  if (framework === "Angular") return angularControls(target);
  if (framework === "Svelte") mount(SvelteControls, { target });
  if (framework === "Vue") createApp(VueControls).mount(target);
  if (framework === "React") createRoot(target).render(controlsFixture(React.createElement, React, react));
  if (framework === "Preact") render(controlsFixture(h, hooks, { AppHeader, IdentityMenu, IconButton, Drawer }), target);
}

function fixture(create, { useState, useRef }, components, drawer) {
  function Panel() {
    const [open, setOpen] = useState(true);
    const [menu, setMenu] = useState(false);
    const [details, setDetails] = useState(false);
    const anchor = useRef(null);
    return create(drawer ? components.Drawer : components.Modal, { open, title: "Review", onClose: () => setOpen(false) },
      create(components.IconButton, { "aria-label": "Disabled", href: "#wrong", disabled: true }, "X"),
      create(components.IconButton, { "aria-label": "Enabled", href: "#right", disabled: false }, "Y"),
      create(components.OverflowMenu, { items: [{ value: "edit", label: "Edit" }] }),
      create("button", { id: "options", ref: anchor, onClick: () => setMenu(true) }, "Options"),
      create(components.MenuPopover, { open: menu, onOpenChange: setMenu, trigger: anchor.current, label: "Options" },
        create("button", null, "Option")),
      create(components.Popover, { label: "Details", open: details, onOpenChange: setDetails,
        trigger: create("button", { id: "details" }, "Details") },
        create("button", null, "Action")));
  }
  return create(Panel);
}

export function show(framework, drawer) {
  const target = document.querySelector("main");
  if (framework === "Angular") return showAngular(target, drawer);
  if (framework === "Svelte") mount(SvelteDialog, { target, props: { drawer } });
  if (framework === "Vue") createApp(VueDialog, { drawer }).mount(target);
  if (framework === "React") createRoot(target).render(fixture(React.createElement, React, react, drawer));
  if (framework === "Preact") render(fixture(h, hooks, { Drawer, Modal, OverflowMenu, MenuPopover, Popover, IconButton }, drawer), target);
}
