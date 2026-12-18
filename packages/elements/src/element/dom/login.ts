import {
  defaultProviders, googlePath, loginLabels, providerText,
  type LoginLabels, type LoginLocale, type LoginProvider
} from "../../../../components-svelte/src/lib/login-screen.js";

export type { LoginLabels, LoginLocale, LoginProvider };
declare const LOGIN_CSS: string;

declare global {
  interface HTMLElementEventMap {
    "st-passkey": CustomEvent<void>;
    "st-lost-device": CustomEvent<void>;
    "st-register": CustomEvent<void>;
    "st-provider": CustomEvent<{ id: string }>;
  }
  interface HTMLElementTagNameMap {
    "st-login-screen": StLoginScreen;
  }
}

function json(value: string | null): unknown {
  if (!value) return undefined;
  try { return JSON.parse(value); } catch { return undefined; }
}

export class StLoginScreen extends HTMLElement {
  static observedAttributes = [
    "locale", "busy", "disabled", "error", "providers", "labels", "lost-device-href", "register-href"
  ];

  get locale(): LoginLocale { return this.getAttribute("locale") === "en" ? "en" : "fr"; }
  set locale(value: LoginLocale) { this.setAttribute("locale", value); }
  get busy() { return this.hasAttribute("busy"); }
  set busy(value: boolean) { this.toggleAttribute("busy", value); }
  get disabled() { return this.hasAttribute("disabled"); }
  set disabled(value: boolean) { this.toggleAttribute("disabled", value); }
  get error() { return this.getAttribute("error") ?? ""; }
  set error(value: string) { this.setAttribute("error", value); }
  get lostDeviceHref() { return this.getAttribute("lost-device-href") ?? "#lost-device"; }
  set lostDeviceHref(value: string) { this.setAttribute("lost-device-href", value); }
  get registerHref() { return this.getAttribute("register-href") ?? "#register"; }
  set registerHref(value: string) { this.setAttribute("register-href", value); }

  get providers(): readonly LoginProvider[] {
    const list = json(this.getAttribute("providers"));
    return Array.isArray(list)
      ? list.filter(item => typeof item?.id === "string" && typeof item.label === "string")
      : defaultProviders;
  }
  set providers(value: readonly LoginProvider[]) { this.setAttribute("providers", JSON.stringify(value)); }

  get labels(): Partial<LoginLabels> {
    const labels = json(this.getAttribute("labels"));
    return labels && typeof labels === "object"
      ? Object.fromEntries(Object.entries(labels).filter(([, value]) => typeof value === "string"))
      : {};
  }
  set labels(value: Partial<LoginLabels>) { this.setAttribute("labels", JSON.stringify(value)); }

  private root = this.attachShadow({ mode: "open" });

  constructor() {
    super();
    // Static template only. Labels, errors and provider data are always text.
    this.root.innerHTML = `
      <style></style>
      <div class="st-login">
        <slot name="brand"></slot>
        <div class="st-login__panel">
          <div class="st-login__header"><h1></h1><p></p></div>
          <div class="st-login__error" role="alert"></div>
          <button type="button" class="st-button st-button--primary st-button--md"></button>
          <a class="st-link st-link--standalone"></a>
          <a class="st-link st-link--standalone"></a>
          <div class="st-divider st-divider--horizontal st-divider--solid st-divider--labeled"
            role="separator" aria-orientation="horizontal">
            <span class="st-divider__line" aria-hidden="true"></span>
            <span class="st-divider__label"></span>
            <span class="st-divider__line" aria-hidden="true"></span>
          </div>
          <div class="st-login__email"><slot name="email"></slot></div>
        </div>
      </div>`;
    this.root.querySelector("style")!.textContent =
      ":host { display: block } [hidden] { display: none !important }" +
      (typeof LOGIN_CSS === "string" ? LOGIN_CSS : "");
    this.root.querySelector("button")!.onclick = () => this.emit("st-passkey");
    this.root.querySelectorAll("a").forEach((link, index) => {
      link.onclick = event => {
        if (!this.emit(index ? "st-register" : "st-lost-device")) event.preventDefault();
      };
    });
    this.root.querySelector('slot[name="email"]')!.addEventListener("slotchange", () => this.update());
  }

  connectedCallback() { this.update(); }
  attributeChangedCallback() { if (this.isConnected) this.update(); }

  private emit(name: string, detail?: { id: string }) {
    return !this.busy && !this.disabled && this.dispatchEvent(new CustomEvent(name, {
      detail, bubbles: true, composed: true, cancelable: true
    }));
  }

  private providerButton(provider: LoginProvider) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "st-button st-button--secondary st-button--md";
    button.dataset.provider = provider.id;
    button.onclick = () => this.emit("st-provider", { id: provider.id });
    const glyph = document.createElement("span");
    glyph.className = "st-login__glyph";
    glyph.setAttribute("aria-hidden", "true");
    const slot = document.createElement("slot");
    slot.name = "glyph-" + provider.id;
    if (provider.id === "google") {
      slot.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path/></svg>';
      slot.querySelector("path")!.setAttribute("d", googlePath);
    }
    glyph.append(slot);
    button.append(glyph, document.createElement("span"));
    return button;
  }

  private update() {
    const copy = { ...loginLabels[this.locale], ...this.labels };
    const locked = this.busy || this.disabled;
    const screen = this.root.querySelector<HTMLElement>(".st-login")!;
    screen.lang = this.locale;
    screen.setAttribute("aria-busy", String(this.busy));
    screen.querySelector("h1")!.textContent = copy.title;
    screen.querySelector("p")!.textContent = copy.subtitle;
    const alert = screen.querySelector('[role="alert"]')!;
    if (alert.textContent !== this.error) alert.textContent = this.error;
    const passkey = screen.querySelector("button")!;
    passkey.disabled = locked;
    passkey.textContent = this.busy ? copy.busy : copy.passkey;
    screen.querySelectorAll("a").forEach((link, index) => {
      link.textContent = index ? copy.register : copy.lostDevice;
      link.classList.toggle("st-link--disabled", locked);
      if (locked) {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
      } else {
        link.removeAttribute("aria-disabled");
        link.href = index ? this.registerHref : this.lostDeviceHref;
      }
    });

    const email = screen.querySelector<HTMLElement>(".st-login__email")!;
    email.hidden = !email.querySelector("slot")!.assignedElements().length;
    email.inert = locked;
    const providers = this.providers;
    const divider = screen.querySelector<HTMLElement>(".st-divider")!;
    divider.hidden = !providers.length && email.hidden;
    divider.querySelector(".st-divider__label")!.textContent = copy.divider;

    const buttons = screen.querySelectorAll<HTMLButtonElement>("[data-provider]");
    providers.forEach((provider, index) => {
      let button = buttons[index];
      if (!button || button.dataset.provider !== provider.id) {
        const next = this.providerButton(provider);
        if (button) button.replaceWith(next);
        else email.before(next);
        button = next;
      }
      if (provider.id !== "google") {
        button.querySelector("slot")!.textContent = provider.label.trim().charAt(0).toUpperCase();
      }
      button.disabled = locked;
      button.lastElementChild!.textContent = providerText(copy.provider, provider);
    });
    for (const extra of Array.from(buttons).slice(providers.length)) extra.remove();
  }
}

if (!customElements.get("st-login-screen")) customElements.define("st-login-screen", StLoginScreen);
