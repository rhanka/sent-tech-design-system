export const links = ["Overview", "Patterns", "Tokens", "Examples", "Accessibility", "Reference"];

export function start(mount, hostReady, duplicate = mount) {
  const params = new URLSearchParams(location.search);
  const initial = {
    id: "page-header",
    content: params.get("content") ?? "all",
    sticky: params.get("sticky") !== "false",
    hostMode: params.get("preserve") ? "preserve" : "auto",
  };

  async function load() {
    const target = document.querySelector("#header-mount");
    const live = mount(target, initial);
    let other;
    const extra = () => {
      const previous = document.querySelector("#second-mount");
      const target = document.createElement("div");
      target.id = "second-mount";
      if (previous) previous.replaceWith(target);
      else document.querySelector("main").before(target);
      other = (params.get("two") === "copies" ? duplicate : mount)(target, { ...initial, id: "other-header" });
    };
    if (params.has("two")) extra();
    window.demo = {
      update: (props) => live.update(props),
      remove: () => live.destroy(),
      extra,
      removeOther: () => other?.destroy(),
    };
    await new Promise(requestAnimationFrame);
    window.firstFrame = {
      height: document.querySelector("#page-header").getBoundingClientRect().height,
      buttons: document.querySelectorAll(".st-header__page-button").length,
    };
  }

  const ready = params.has("early") ? Promise.resolve() : hostReady();
  if (params.has("slow")) {
    const end = performance.now() + 300;
    while (performance.now() < end) { /* Simulate startup work. */ }
  }
  void ready.then(load);

  const dialog = document.querySelector("dialog");
  let opener;
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-dialog]")) {
      opener = event.target;
      dialog.showModal();
    } else if (event.target === dialog || event.target.closest("[data-close-dialog]")) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => opener?.focus({ preventScroll: true }));
}
