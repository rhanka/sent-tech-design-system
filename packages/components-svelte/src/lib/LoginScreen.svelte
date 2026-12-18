<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { LoginLabels, LoginLocale, LoginProvider } from "./login-screen.js";

  export interface LoginScreenProps {
    locale?: LoginLocale;
    labels?: Partial<LoginLabels>;
    /** Defaults to Google. Pass [] to omit federation. */
    providers?: readonly LoginProvider[];
    busy?: boolean;
    disabled?: boolean;
    error?: string;
    lostDeviceHref?: string;
    registerHref?: string;
    onPasskey?: () => void;
    onLostDevice?: () => void;
    onRegister?: () => void;
    onProvider?: (id: string) => void;
    brand?: Snippet | undefined;
    providerGlyph?: Snippet<[LoginProvider]>;
    /** Host-owned email or magic-link form, absent by default. */
    email?: Snippet;
  }
</script>

<script lang="ts">
  import Button from "./Button.svelte";
  import Link from "./Link.svelte";
  import Divider from "./Divider.svelte";
  import { defaultProviders, googleGlyph, loginLabels, loginProviders, providerText } from "./login-screen.js";
  import "./login-screen.css";

  let {
    locale = "fr", labels, providers = defaultProviders, busy = false, disabled = false,
    error = "", lostDeviceHref = "#lost-device", registerHref = "#register",
    onPasskey, onLostDevice, onRegister, onProvider, brand, providerGlyph, email
  }: LoginScreenProps = $props();

  const copy = $derived({ ...loginLabels[locale], ...labels });
  const actions = $derived(loginProviders(providers));
  const locked = $derived(busy || disabled);

  function follow(event: MouseEvent, callback?: () => void) {
    if (callback) {
      event.preventDefault();
      callback();
    }
  }
</script>

<div class="st-login" lang={locale}>
  <div class="st-login__status" role="status">{busy ? copy.busy : ""}</div>
  {@render brand?.()}
  <div class="st-login__panel" aria-busy={busy}>
    <div class="st-login__header">
      <h1>{copy.title}</h1>
      <p>{copy.subtitle}</p>
    </div>
    <div class="st-login__error" role="alert">{error.trim()}</div>
    <Button {disabled} aria-disabled={busy || undefined}
      onclick={() => { if (!locked) onPasskey?.(); }}>{busy ? copy.busy : copy.passkey}</Button>
    <Link variant="standalone" href={lostDeviceHref} disabled={locked}
      role={busy && !disabled ? "link" : undefined} tabindex={busy && !disabled ? 0 : undefined}
      onclick={(event) => follow(event, onLostDevice)}>{copy.lostDevice}</Link>
    <Link variant="standalone" href={registerHref} disabled={locked}
      role={busy && !disabled ? "link" : undefined} tabindex={busy && !disabled ? 0 : undefined}
      onclick={(event) => follow(event, onRegister)}>{copy.register}</Link>
    {#if actions.length || email}
      <Divider label={copy.divider} />
    {/if}
    {#each actions as provider (provider.id)}
      <Button variant="secondary" data-provider={provider.id} {disabled} aria-disabled={busy || undefined}
        onclick={() => { if (!locked) onProvider?.(provider.id); }}>
        <span class="st-login__glyph" aria-hidden="true">
          {#if providerGlyph}
            {@render providerGlyph(provider)}
          {:else if provider.id === "google"}
            <svg viewBox="0 0 18 18" width="18" height="18">
              {#each googleGlyph as path (path.fill)}
                <path fill={path.fill} d={path.d} />
              {/each}
            </svg>
          {:else}
            {provider.label.trim().charAt(0).toUpperCase()}
          {/if}
        </span>
        <span>{providerText(copy.provider, provider)}</span>
      </Button>
    {/each}
    {#if email}
      <div class="st-login__email" inert={locked}>{@render email()}</div>
    {/if}
  </div>
</div>
