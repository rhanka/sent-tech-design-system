// Fixed browser graph, emitted verbatim as a classic script or module.
// No generated selectors, dynamic styles, SVG edits or runtime imports.
export const compact:string = String.raw`
(function () {
  "use strict";
  for (const root of document.querySelectorAll("section.oe[data-revision]")) {
    if (root.dataset.bound) continue;
    const status = root.querySelector("[role=status]");
    if (!status) continue;
    root.dataset.bound = "pending";
    const french = root.lang === "fr";
    const records = new Map();
    const buttons = root.querySelectorAll("button[data-key]");
    const triggers = root.querySelectorAll(".inspect");
    const panels = root.querySelectorAll("[data-panel]");
    const hits = root.querySelectorAll(".hits button");
    const cards = root.querySelectorAll("g[data-key]");
    const left = root.querySelector(".left");
    const right = root.querySelector(".right");
    const back = right && right.querySelector(".return");
    const initial = right && right.querySelector("aside:not([data-panel])");
    const all = root.querySelector("input[type=radio]");
    const tools = root.querySelector(".tools");
    const search = root.querySelector("input[type=search]");
    const total = root.querySelector(".total");
    const list = root.querySelector(".hits");
    const zoom = root.querySelector(".zoom");
    const less = root.querySelector(".out");
    const more = root.querySelector(".in");
    const value = root.querySelector(".zoom b");
    const fit = root.querySelector(".scale input:first-of-type");
    const read = root.querySelector(".scale input:nth-of-type(2)");
    const plus = root.querySelector(".scale input:last-of-type");
    const port = root.querySelector(".port");
    let ready = false;
    try {
      const index = JSON.parse(root.querySelector("script[type='application/json']").textContent);
      if (index.version !== "1.0" || index.scope !== root.id || index.revision !== root.dataset.revision ||
          !Array.isArray(index.records) || !triggers.length || index.records.length !== triggers.length ||
          hits.length !== triggers.length || panels.length !== triggers.length || !left || !right || !initial ||
          !back || !all || !tools || !search || !total || !list || !zoom || !less || !more ||
          !value || !fit || !read || !plus || !port) throw new Error("Bindings");
      for (const row of index.records) {
        if (typeof row.key !== "string" || typeof row.label !== "string" || !row.label.trim() ||
            typeof row.haystack !== "string" || records.has(row.key)) throw new Error("Record");
        row.card = null;
        row.alternate = null;
        row.trigger = null;
        row.panel = null;
        row.heading = null;
        row.hit = null;
        records.set(row.key,row);
      }
      for (const heading of root.querySelectorAll(".records article h3")) {
        const row = records.get(heading.id.slice(root.id.length + 1));
        if (!row || row.heading || heading.id !== root.id + "-" + row.key || heading.textContent !== row.label)
          throw new Error("Heading");
        row.heading = heading;
      }
      for (const panel of panels) {
        const row = records.get(panel.dataset.panel);
        if (!row || row.panel || panel.querySelector("h3").textContent !== row.label || !panel.querySelector(".full"))
          throw new Error("Panel");
        row.panel = panel;
      }
      for (const hit of hits) {
        const row = records.get(hit.dataset.key);
        if (!row || row.hit || hit.textContent !== row.label) throw new Error("Hit");
        row.hit = hit;
      }
      for (const button of buttons) if (!records.has(button.dataset.key)) throw new Error("Button");
      for (const card of cards) {
        const row = records.get(card.dataset.key);
        if (!row || card.getAttribute("aria-label") !== row.label) throw new Error("Card");
        if (card.closest(".extra")) {
          if (row.alternate) throw new Error("Duplicate");
          row.alternate = card;
        } else {
          if (row.card) throw new Error("Duplicate");
          row.card = card;
        }
      }
      for (const trigger of triggers) {
        const row = records.get(trigger.dataset.key);
        if (row.trigger || !row.heading || !row.panel || !row.hit || trigger.textContent !== row.label)
          throw new Error("Trigger");
        row.trigger = trigger;
        const tip = trigger.parentElement.querySelector(".tip");
        if (!!tip !== row.tip || !!row.card !== row.base || !!row.alternate !== row.extra)
          throw new Error("Occurrence");
        row.tip = tip;
        if (row.tip && row.tip.id !== root.id + "-tip-" + row.key) throw new Error("Tooltip");
      }

      let active;
      let dismissed;
      let prior;
      let timer;
      let touch = false;
      let over;
      let current;
      let origin;
      let count = 0;
      const saved = new Map();
      function hide() {
        clearTimeout(timer);
        if (!active) return;
        const tip = active.tip;
        if (tip.hidePopover && tip.matches(":popover-open")) tip.hidePopover();
        tip.removeAttribute("popover");
        tip.removeAttribute("role");
        tip.classList.remove("above");
        tip.hidden = true;
        active.trigger.classList.remove("anchor");
        if (prior === null) active.trigger.removeAttribute("aria-describedby");
        else active.trigger.setAttribute("aria-describedby",prior);
        active = undefined;
      }
      function place(row) {
        const tip = row.tip;
        const button = row.trigger;
        if (!tip.showPopover || !button.offsetWidth) return;
        button.classList.add("anchor");
        tip.setAttribute("popover","manual");
        tip.showPopover();
        const bounds = document.documentElement;
        const anchor = button.getBoundingClientRect();
        if (tip.getBoundingClientRect().bottom > bounds.clientHeight - 8) tip.classList.add("above");
        const box = tip.getBoundingClientRect();
        if (box.top < 8 || box.bottom > bounds.clientHeight - 8 || box.left < 8 || box.right > bounds.clientWidth - 8 ||
            box.top < anchor.bottom && box.bottom > anchor.top) {
          tip.hidePopover();
          tip.removeAttribute("popover");
        }
      }
      function show(button) {
        const row = records.get(button.dataset.key);
        if (touch || !row.tip || dismissed === row) return;
        clearTimeout(timer);
        if (row === active) return;
        hide();
        active = row;
        prior = button.getAttribute("aria-describedby");
        row.tip.hidden = false;
        row.tip.setAttribute("role","tooltip");
        place(row);
        button.setAttribute("aria-describedby",(prior ? prior + " " : "") + row.tip.id);
      }
      function leave() {
        if (!active || over || active.trigger === document.activeElement) return;
        clearTimeout(timer);
        timer = setTimeout(hide,150);
      }
      function pointer(event) {
        if (!ready) return;
        touch = event.pointerType === "touch";
        const entry = event.target.closest(".entry");
        if (touch) {
          over = undefined;
          hide();
        }
        if (!entry || touch || entry.contains(event.relatedTarget)) return;
        const button = entry.querySelector(".inspect");
        if (event.type === "pointerover") {
          over = entry;
          dismissed = undefined;
          show(button);
        } else {
          over = undefined;
          leave();
        }
      }
      function focus(event) {
        if (!ready || !event.target.matches(".inspect")) return;
        if (event.type === "focusin") {
          dismissed = undefined;
          show(event.target);
        } else leave();
      }
      function filter() {
        if (!ready) return;
        const needle = search.value.trim().normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
        let n = 0;
        let shown = 0;
        for (const hit of hits) {
          const row = records.get(hit.dataset.key);
          const match = needle && row.haystack.includes(needle);
          if (match) n += 1;
          hit.hidden = !match || n > 50;
          if (!hit.hidden) shown += 1;
        }
        list.classList.toggle("live",shown > 0);
        total.textContent = needle ? shown + " / " + n : "";
        status.textContent = needle ? (french ? "Résultats " : "Results ") + total.textContent : "JS ready " + records.size;
      }
      function select(target) {
        hide();
        if (!current || !target.closest("[data-panel]")) origin = target;
        current = records.get(target.dataset.key);
        initial.hidden = true;
        for (const panel of panels) panel.hidden = panel !== current.panel;
        for (const button of buttons) button.classList.toggle("current",button.dataset.key === current.key);
        right.open = true;
        const card = current.alternate && current.alternate.getClientRects().length ? current.alternate : current.card;
        if (card && card.getClientRects().length) {
          const rect = card.getBoundingClientRect();
          const frame = port.getBoundingClientRect();
          port.scrollLeft = port.scrollLeft + rect.left - frame.left - 12;
          port.scrollTop = port.scrollTop + rect.top - frame.top - 12;
        }
        back.hidden = false;
        count += 1;
        status.textContent = "JS active " + count + " / " + current.label;
        back.focus();
      }
      function restore() {
        if (!origin) return;
        if (origin.closest(".index") && !origin.getClientRects().length) all.checked = true;
        if (origin.getClientRects().length) origin.focus();
        else search.focus();
      }
      function pane(rail) {
        const summary = rail.querySelector("summary");
        const child = document.activeElement;
        if (rail.open) {
          if (rail.contains(child) && child !== summary) saved.set(rail,child);
          summary.focus();
          rail.open = false;
        } else {
          rail.open = true;
          const previous = saved.get(rail);
          if (previous && previous.getClientRects().length) previous.focus();
          else summary.focus();
        }
      }
      function readout() {
        value.textContent = fit.checked ? (french ? "Ajusté" : "Fit") : read.checked ? "100%" : "120%";
        less.disabled = fit.checked;
        more.disabled = plus.checked;
      }
      function step(up) {
        const width = port.scrollWidth;
        const height = port.scrollHeight;
        const x = port.scrollLeft + port.clientWidth / 2;
        const y = port.scrollTop + port.clientHeight / 2;
        if (up && read.checked) plus.checked = true;
        else if (!up && read.checked) fit.checked = true;
        else read.checked = true;
        port.scrollLeft = fit.checked ? 0 : x * port.scrollWidth / width - port.clientWidth / 2;
        port.scrollTop = fit.checked ? 0 : y * port.scrollHeight / height - port.clientHeight / 2;
        readout();
      }
      function change() {
        if (!ready) return;
        hide();
        readout();
      }
      function click(event) {
        if (!ready) return;
        const target = event.target;
        const item = target.closest("button[data-key],g[data-key]");
        if (item) select(item);
        else if (target === back) restore();
        else if (target === less || target === more) step(target === more);
        else if (target.matches(".full") && current) current.heading.focus();
        else if (target.matches(".cite") && current) {
          const source = current.heading.parentElement.querySelector(".citations details");
          if (source) {
            source.open = true;
            source.querySelector("summary").focus();
          } else current.heading.focus();
        } else if (target.matches(".resume")) {
          right.open = true;
          if (current) back.focus();
          else right.querySelector("summary").focus();
        }
      }
      function navigate(event) {
        const group = event.target.closest(".tools,.index,.left");
        if (!group) return false;
        const key = event.key;
        let first;
        let last;
        let previous;
        let next;
        for (const button of group.querySelectorAll("button[data-key]")) {
          if (!button.getClientRects().length) continue;
          if (!first) first = button;
          if (button === event.target) previous = last;
          if (last === event.target) next = button;
          last = button;
        }
        if (!first) return false;
        if (key === "ArrowDown" || key === "Home") (key === "Home" ? first : next || first).focus();
        else if (key === "ArrowUp" || key === "End") (key === "End" ? last : previous || last).focus();
        else if (event.target === search && key === "Enter") select(first);
        else return false;
        return true;
      }
      function keyboard(event) {
        if (!ready || event.isComposing || event.altKey || event.defaultPrevented) return;
        if (!root.contains(event.target) && (event.target !== document.body || root !== document.querySelector("section.oe[data-revision]"))) return;
        touch = false;
        const target = event.target;
        if (target.isContentEditable || target.matches("textarea,input[type=text]")) return;
        const key = event.key;
        if (event.ctrlKey || event.metaKey) {
          if (key !== "k" && key !== "K") return;
          hide();
          search.focus();
        } else if (key === "Escape") {
          if (active) {
            dismissed = active;
            hide();
          } else if (current) {
            current.panel.hidden = true;
            current = undefined;
            for (const button of buttons) button.classList.remove("current");
            initial.hidden = false;
            back.hidden = true;
            status.textContent = "JS ready " + records.size;
            restore();
          } else if (search.value) {
            search.value = "";
            filter();
            search.focus();
          } else return;
        } else if (target === search) {
          if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Enter" || !navigate(event)) return;
        } else if (key === "[" || key === "]") pane(key === "[" ? left : right);
        else if ((key === "Enter" || key === " ") && target.matches("g[data-key]")) select(target);
        else if (!target.matches("button[data-key]") || !navigate(event)) return;
        event.preventDefault();
      }
      document.addEventListener("keydown",keyboard);
      root.addEventListener("change",change);
      root.addEventListener("click",click);
      root.addEventListener("pointerover",pointer);
      root.addEventListener("pointerout",pointer);
      root.addEventListener("focusin",focus);
      root.addEventListener("focusout",focus);
      search.addEventListener("input",filter);
      readout();
      for (const button of buttons) if (!button.closest(".hits")) button.hidden = false;
      for (const resume of root.querySelectorAll(".resume")) resume.hidden = false;
      tools.hidden = false;
      zoom.hidden = false;
      root.dataset.bound = "true";
      ready = true;
      filter();
    } catch {
      status.textContent = french ? "Lecture seule. Vérifier les données." : "Static only. Check the data.";
    }
  }
}());
`;
