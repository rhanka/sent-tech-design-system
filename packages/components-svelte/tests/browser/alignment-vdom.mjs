// Components receive their normal JSX children or Vue slots through the adapter.
export function alignmentTree({ h, component, ds, active, show, messages, updateSession }) {
  const { Alert, Badge, Button, ChatThread, ConfirmDialog, EmptyState, Modal } = ds;
  const button = (label, props = {}) => component(Button, props, { default: label });
  const close = () => show("");
  const domain = h("form", { id: "domain" }, [
    h("label", { htmlFor: "domain-name", for: "domain-name" }, "Domain name"),
    h("input", { id: "domain-name", defaultValue: "example.ca" }),
  ]);
  return h("div", { id: "alignment-layout" }, [
    h("nav", { "aria-label": "Alignment examples" }, [
      button("Open message", { onClick: () => show("message") }),
      button("Open confirmation", { onClick: () => show("confirmation") }),
      button("Open form", { onClick: () => show("form") }),
    ]),
    component(EmptyState, { title: "No pages yet", message: "Your published pages will appear here." },
      { action: button("Create a page") }),
    component(Alert, { tone: "error", title: "Page refused", message: "This page requires a password." },
      { actions: [button("Review page settings"), button("Go back", { variant: "secondary" })] }),
    h("div", {}, [
      button("Update session", { "data-case": "session-update", onClick: updateSession }),
      component(ChatThread, { label: "Conversation", messages, tabindex: 0, tabIndex: 0 }),
      button("Reply", { "data-case": "reply" }),
    ]),
    h("div", { role: "group", "aria-label": "Badge tones" }, ["neutral", "success", "warning", "error", "info", "brand"].map(tone =>
      component(Badge, { tone }, { default: tone }))),
    component(Modal, {
      open: active === "message",
      alignment: "center",
      title: "Page is private",
      description: "Only you can open this page.",
      onClose: close,
    }, { footer: button("Make it public") }),
    component(ConfirmDialog, {
      open: active === "confirmation",
      title: "Archive the page?",
      icon: "file-check",
      locale: "en-CA",
      onConfirm: close,
      onCancel: close,
    }, { default: "The page will move to your archive." }),
    component(Modal, {
      open: active === "form",
      alignment: "start",
      title: "Your domain",
      description: "For this page only.",
      onClose: close,
    }, { default: domain, footer: button("Continue", { type: "submit", form: "domain" }) }),
  ]);
}

export function mountJsxAlignment(target, { h, useState, flush, render, ds }) {
  const component = (type, props, { default: children, ...slots } = {}) => h(type, { ...props, ...slots }, children);
  function Alignment() {
    const [active, show] = useState("");
    const [messages, setMessages] = useState([{ id: "1", content: "The session is ready." }]);
    function updateSession() {
      flush(() => setMessages(previous => [
        ...previous, { id: String(previous.length + 1), content: "The session was updated." },
      ]));
      ds.focusChatThread(target.querySelector('[role="log"]'));
    }
    return alignmentTree({
      h: (type, { for: _for, ...props } = {}, children) => h(type, props, children),
      component: (type, { tabindex, ...props }, slots) => component(type, props, slots),
      ds, active, show, messages, updateSession,
    });
  }
  render(h(Alignment, null));
}
