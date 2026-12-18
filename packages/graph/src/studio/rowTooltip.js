// MIT · Studio port faea9376c


const TITLE_SELECTOR =
  ":scope > .st-collapsible > .st-collapsible__trigger .st-collapsible__title";
export function collapsibleTitleTooltip(node, text) {
  const apply = (value) => {
    const target = node.querySelector(TITLE_SELECTOR);
    if (!target) return;
    if (value) target.setAttribute("title", value);
    else target.removeAttribute("title");
  };
  apply(text);
  return {
    update: apply,
    destroy() {
      const target = node.querySelector(TITLE_SELECTOR);
      target?.removeAttribute("title");
    },
  };
}
