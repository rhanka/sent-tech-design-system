import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import LoginScreen from "./lib/LoginScreen.svelte";

describe("LoginScreen", () => {
  it("presents the identity actions in reading order and delegates each action", async () => {
    const props = { onPasskey: vi.fn(), onLostDevice: vi.fn(), onRegister: vi.fn(), onProvider: vi.fn() };
    const { container } = render(LoginScreen, { props });
    expect(screen.getAllByRole("heading")).toEqual([screen.getByRole("heading", { level: 1, name: "Connexion" })]);
    expect(screen.getByRole("separator").textContent).toContain("ou");
    expect(screen.queryByRole("textbox")).toBeNull();
    const actions = [
      screen.getByRole("button", { name: "Se connecter avec WebAuthn" }),
      screen.getByRole("link", { name: "J'ai perdu mon appareil" }),
      screen.getByRole("link", { name: "Pas encore de compte ? S'inscrire" }),
      screen.getByRole("button", { name: "Continuer avec Google" })
    ];
    expect([...container.querySelectorAll("button,a")]).toEqual(actions);
    for (const action of actions) await fireEvent.click(action);
    for (const callback of Object.values(props)) expect(callback).toHaveBeenCalledOnce();
    expect(props.onProvider).toHaveBeenCalledWith("google");
  });

  it("only cancels link navigation when the host supplies a callback", async () => {
    const recover = vi.fn();
    const { rerender } = render(LoginScreen, { props: { lostDeviceHref: "#recover" } });
    const link = screen.getByRole("link", { name: "J'ai perdu mon appareil" });
    expect(await fireEvent.click(link)).toBe(true);
    await rerender({ onLostDevice: recover });
    expect(await fireEvent.click(link)).toBe(false);
    expect(recover).toHaveBeenCalledOnce();
  });

  it("changes language, overrides labels and removes absent alternatives", async () => {
    const { rerender } = render(LoginScreen, { props: {
      locale: "en", labels: { title: "Welcome", provider: "Use {label}" },
      providers: [{ id: "acme", label: "Acme" }], registerHref: "/join"
    } });
    expect(screen.getByRole("heading").textContent).toBe("Welcome");
    expect(screen.getByRole("link", { name: /Sign up/ }).getAttribute("href")).toBe("/join");
    expect(screen.getByRole("button", { name: "Use Acme" })).toBeTruthy();
    await rerender({ providers: [] });
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it.each(["busy", "disabled"])("locks all actions when %s and announces errors", async state => {
    const action = vi.fn();
    const { container } = render(LoginScreen, { props: {
      [state]: true, error: "Réessayez", onPasskey: action, onRegister: action,
      onLostDevice: action, onProvider: action
    } });
    expect(screen.getByRole("alert").textContent).toBe("Réessayez");
    if (state === "busy") expect(screen.getByRole("button", { name: "Connexion…" })).toBeTruthy();
    for (const button of container.querySelectorAll("button")) {
      expect(button.disabled).toBe(state === "disabled");
      if (state === "busy") expect(button.getAttribute("aria-disabled")).toBe("true");
    }
    expect(container.querySelectorAll("a[aria-disabled=true]:not([href])")).toHaveLength(2);
    for (const el of container.querySelectorAll<HTMLElement>("a,button")) el.click();
    expect(action).not.toHaveBeenCalled();
  });

  it("preserves focus while announcing progress and clears blank errors", async () => {
    const { container, rerender } = render(LoginScreen);
    for (const control of container.querySelectorAll<HTMLElement>("button,a")) {
      control.focus();
      await rerender({ busy: true, error: "  Retry  " });
      expect(document.activeElement).toBe(control);
      expect(screen.getByRole("status").textContent).toBe("Connexion…");
      expect(screen.getByRole("alert").textContent).toBe("Retry");
      await rerender({ busy: false, error: "   " });
      expect(document.activeElement).toBe(control);
      expect(screen.getByRole("alert").textContent).toBe("");
    }
  });

  it("keeps only the first valid provider for each id", () => {
    render(LoginScreen, { props: { providers: [
      { id: "acme", label: "" }, { id: "acme", label: "First" }, { id: "acme", label: "Second" }
    ] } });
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Continuer avec First" })).toBeTruthy();
  });

  it("leaves transport and WebAuthn to the host", () => {
    for (const file of ["LoginScreen.svelte", "login-screen.ts"]) {
      const source = readFileSync("src/lib/" + file, "utf8");
      expect(source).not.toMatch(/\b(?:fetch|XMLHttpRequest|PublicKeyCredential|credentials)\b|(?:from|import)\s*\(?\s*["'][^"']*webauthn/i);
    }
  });

  it("accepts brand, glyph and email snippets", () => {
    const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
    render(LoginScreen, { props: {
      brand: snippet("<strong>Remote</strong>"), providerGlyph: snippet("<i>G</i>"),
      email: snippet('<input type="email" aria-label="Email">')
    } });
    expect(screen.getByText("Remote")).toBeTruthy();
    expect(screen.getByText("G").parentElement?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Email" })).toBeTruthy();
  });
});
