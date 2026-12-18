import {
  defaultProviders, googleGlyph, loginLabels, loginProviders, providerText,
  type LoginLabels, type LoginLocale, type LoginProvider
} from "../../../../components-svelte/src/lib/login-screen.js";

export type { LoginLabels, LoginLocale, LoginProvider };
declare const LOGIN_CSS: string;
let loginSheet: CSSStyleSheet | undefined;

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

// Shared imports also run in SSR, where DOM constructors are unavailable.
const Base = typeof HTMLElement === "undefined" ? class {} as typeof HTMLElement : HTMLElement;

export class StLoginScreen extends Base {
  static observedAttributes = [
    "locale", "busy", "disabled", "error", "providers", "labels", "lost-device-href", "register-href",
    "stylesheet-href"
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
    const value = this.getAttribute("providers");
    return loginProviders(value === null ? defaultProviders : json(value));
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
      <div class="st-login">
        <div class="st-login__status" role="status"></div>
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
    this.root.querySelector("button")!.onclick = () => this.emit("st-passkey");
    this.root.querySelectorAll("a").forEach((link, index) => {
      link.onclick = event => {
        if (!this.emit(index ? "st-register" : "st-lost-device")) event.preventDefault();
      };
    });
    this.root.querySelector('slot[name="email"]')!.addEventListener("slotchange", () => this.update());
  }

  private applyStyles() {
    if ("adoptedStyleSheets" in this.root && typeof CSSStyleSheet !== "undefined"
      && typeof CSSStyleSheet.prototype.replaceSync === "function") {
      try {
        if (!loginSheet) {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(LOGIN_CSS);
          loginSheet = sheet;
        }
        this.root.adoptedStyleSheets = [loginSheet];
        return;
      } catch {
        // Partial implementations may expose the API but refuse construction.
      }
    }

    // about:srcdoc inherits the host origin but its location is not a URL base.
    let url: URL;
    try {
      url = new URL("/login.css", window.origin);
    } catch {
      // An opaque origin has no same-origin stylesheet. Keep rendering.
      return;
    }
    const href = this.getAttribute("stylesheet-href");
    if (href) {
      try {
        const candidate = new URL(href, this.baseURI);
        if (candidate.origin === url.origin && candidate.protocol === url.protocol) url = candidate;
      } catch {
        // Keep the same-origin default for malformed URLs.
      }
    }
    const link = this.root.querySelector("link") ?? document.createElement("link");
    link.rel = "stylesheet";
    link.href = url.href;
    this.root.prepend(link);
  }

  connectedCallback() {
    this.applyStyles();
    // Replay assignments made before customElements.define through the accessors.
    for (const key of [
      "locale", "busy", "disabled", "error", "providers", "labels", "lostDeviceHref", "registerHref"
    ] as const) {
      if (Object.hasOwn(this, key)) {
        const value = this[key];
        Reflect.deleteProperty(this, key);
        Reflect.set(this, key, value);
      }
    }
    this.update();
  }
  attributeChangedCallback(name: string) {
    if (!this.isConnected) return;
    if (name === "stylesheet-href") this.applyStyles();
    else this.update();
  }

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
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 18 18");
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      for (const { fill, d } of googleGlyph) {
        const path = document.createElementNS(svg.namespaceURI, "path");
        path.setAttribute("fill", fill);
        path.setAttribute("d", d);
        svg.append(path);
      }
      slot.append(svg);
    }
    glyph.append(slot);
    button.append(glyph, document.createElement("span"));
    return button;
  }

  private updateButton(button: HTMLButtonElement) {
    button.disabled = this.disabled;
    if (this.busy) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  private update() {
    const copy = { ...loginLabels[this.locale], ...this.labels };
    const locked = this.busy || this.disabled;
    const screen = this.root.querySelector<HTMLElement>(".st-login")!;
    screen.lang = this.locale;
    screen.querySelector(".st-login__panel")!.setAttribute("aria-busy", String(this.busy));
    const status = screen.querySelector('[role="status"]')!;
    const progress = this.busy ? copy.busy : "";
    if (status.textContent !== progress) status.textContent = progress;
    screen.querySelector("h1")!.textContent = copy.title;
    screen.querySelector("p")!.textContent = copy.subtitle;
    const alert = screen.querySelector('[role="alert"]')!;
    const error = this.error.trim();
    if (alert.textContent !== error) alert.textContent = error;
    const passkey = screen.querySelector("button")!;
    this.updateButton(passkey);
    passkey.textContent = this.busy ? copy.busy : copy.passkey;
    screen.querySelectorAll("a").forEach((link, index) => {
      link.textContent = index ? copy.register : copy.lostDevice;
      link.classList.toggle("st-link--disabled", locked);
      if (this.busy && !this.disabled) {
        link.tabIndex = 0;
        link.setAttribute("role", "link");
      } else {
        link.removeAttribute("tabindex");
        link.removeAttribute("role");
      }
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
      this.updateButton(button);
      button.lastElementChild!.textContent = providerText(copy.provider, provider);
    });
    for (const extra of Array.from(buttons).slice(providers.length)) extra.remove();
  }
}

if (typeof customElements !== "undefined" && typeof HTMLElement !== "undefined"
  && !customElements.get("st-login-screen")) {
  customElements.define("st-login-screen", StLoginScreen);
}
