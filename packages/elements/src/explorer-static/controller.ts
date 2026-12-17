// The entire browser graph. No bundling, interpolation, or minification.
export const controller = `
(function () {
  "use strict";
  for (const root of document.querySelectorAll("main[data-revision]")) {
    if (root.dataset.bound) continue;
    root.dataset.bound = "true";
    const status = root.querySelector("[role=status]");
    const rail = root.querySelector(".rail");
    const choice = root.querySelector(".choice");
    const back = root.querySelector(".return");
    const buttons = root.querySelectorAll("button[data-key]");
    const panels = root.querySelectorAll("[data-record]");
    const records = new Map();
    try {
      const index = JSON.parse(root.querySelector("script[type='application/json']").textContent);
      if (index.version !== "1.0" || index.revision !== root.dataset.revision ||
          !Array.isArray(index.records) || index.records.length !== buttons.length ||
          panels.length !== buttons.length || !rail || !choice || !back) throw new Error("Index");
      for (const row of index.records) {
        if (typeof row.key !== "string" || typeof row.label !== "string" ||
            !row.label.trim() || records.has(row.key)) throw new Error("Record");
        records.set(row.key, { label: row.label });
      }
      for (const panel of panels) {
        const item = records.get(panel.dataset.record);
        if (!item || item.panel || item.label !== panel.querySelector("b").textContent) throw new Error("Panel");
        item.panel = panel;
      }
      for (const button of buttons) {
        const item = records.get(button.dataset.key);
        if (!item || item.button || !item.panel) throw new Error("Button");
        item.button = button;
      }
    } catch {
      status.textContent = "Static only. Check the data.";
      continue;
    }
    let count = 0;
    let origin;
    let active;
    let touch = false;
    let timer;
    function hide() {
      clearTimeout(timer);
      if (!active) return;
      active.tip.hidden = true;
      if (active.prior) active.button.setAttribute("aria-describedby", active.prior);
      else active.button.removeAttribute("aria-describedby");
      active = undefined;
    }
    function show(item) {
      if (touch || item.dismissed || !item.tip) return;
      hide();
      active = item;
      item.tip.hidden = false;
      item.button.setAttribute("aria-describedby", (item.prior ? item.prior + " " : "") + item.tip.id);
    }
    function leave(item) {
      if (active === item && !item.inside && document.activeElement !== item.button) {
        clearTimeout(timer);
        timer = setTimeout(hide, 150);
      }
    }
    root.addEventListener("keydown", function (event) {
      touch = false;
      if (event.key === "Escape" && active) {
        active.dismissed = true;
        hide();
      }
    });
    root.addEventListener("change", hide);
    root.addEventListener("click", function (event) {
      const target = event.target.closest("button[data-key],a[data-key]");
      if (!target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const current = records.get(target.dataset.key);
      if (!current) return;
      event.preventDefault();
      origin = target;
      hide();
      for (const panel of panels) panel.hidden = panel !== current.panel;
      rail.open = true;
      choice.textContent = current.label;
      back.hidden = false;
      count += 1;
      status.textContent = "JS active " + count + " / " + current.label;
      back.focus();
    });
    back.addEventListener("click", function () {
      origin.focus();
    });
    for (const button of buttons) {
      const item = records.get(button.dataset.key);
      button.hidden = false;
      const trigger = button.closest(".trigger");
      item.tip = trigger.querySelector("[role=tooltip]");
      if (!item.tip) continue;
      item.prior = button.getAttribute("aria-describedby");
      trigger.addEventListener("pointerenter", function (event) {
        touch = event.pointerType === "touch";
        item.inside = !touch;
        item.dismissed = false;
        show(item);
      });
      trigger.addEventListener("pointerleave", function () {
        item.inside = false;
        leave(item);
      });
      button.addEventListener("focus", function () {
        item.dismissed = false;
        show(item);
      });
      button.addEventListener("blur", function () {
        leave(item);
      });
    }
    status.textContent = "JS ready " + records.size;
  }
}());
`;
