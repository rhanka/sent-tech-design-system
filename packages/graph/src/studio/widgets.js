// Declarative, text-only view models. Adapters supply DS controls and escaping.
export const block = (kind, ...children) => ({ kind, children: children.flat().filter(Boolean) });
export const text = (label, kind = "text") => ({ label, kind });
export const row = (...items) => block("row", ...items);
export const action = (label, run, pressed, title = label) => ({ kind: "button", label, run, pressed, title });
export const slider = (label, value, min, max, step, run, commit, disabled) =>
  ({ kind: "slider", label, value, min, max, step, run, commit, disabled });
export const field = (label, value, run, submit) => ({ kind: "search", label, value, run, submit });
export function section(ui, key, label, content, open = false) {
  const expanded = ui.sections[key] ?? open;
  return { kind: "section", key, label, expanded, run: () => {
    ui.sections[key] = !expanded;
    ui.refresh();
  }, children: expanded ? content().filter(Boolean) : [] };
}

export function translate(model) {
  return (en, fr = en) => model.labels?.[en] ?? (model.locale === "fr" ? fr : en);
}
