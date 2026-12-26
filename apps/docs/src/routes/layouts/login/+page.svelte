<script lang="ts">
  import LoginDemo from "$lib/LoginDemo.svelte";
  import {
    LanguageToggle,
    Card,
    Form,
    Input,
    PasswordInput,
    Button,
    Link
  } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";

  const fr = $derived(locale.value === "fr");

  let passwordVariant = $state(false);
  let email = $state("");
  let password = $state("");
  let submitting = $state(false);

  async function handleSubmit() {
    submitting = true;
    // Démo : on simule un appel réseau puis on relâche l'état.
    await new Promise((r) => setTimeout(r, 600));
    submitting = false;
  }
</script>

<div class="login-screen">
  {#if passwordVariant}
    <div class="login-shell">
      <Card class="login-card">
        <header class="login-head">
          <h1 class="login-title">{fr ? "Connexion" : "Sign in"}</h1>
          <p class="login-sub">
            {fr
              ? "Accédez à votre espace de travail."
              : "Access your workspace."}
          </p>
        </header>

        <Form onsubmit={handleSubmit} {submitting}>
          <div class="login-fields">
            <Input
              type="email"
              name="email"
              label={fr ? "Adresse courriel" : "Email address"}
              placeholder="nom@exemple.com"
              autocomplete="email"
              required
              bind:value={email}
            />
            <PasswordInput
              name="password"
              label={fr ? "Mot de passe" : "Password"}
              autocomplete="current-password"
              required
              bind:value={password}
            />
            <div class="login-forgot">
              <Link href="#">{fr ? "Mot de passe oublié ?" : "Forgot password?"}</Link>
            </div>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting
                ? fr
                  ? "Connexion…"
                  : "Signing in…"
                : fr
                  ? "Se connecter"
                  : "Sign in"}
            </Button>
          </div>
        </Form>
      </Card>

      <p class="login-foot">
        {fr ? "Pas encore de compte ?" : "No account yet?"}
        <Link href="#">{fr ? "Créer un compte" : "Create one"}</Link>
      </p>
    </div>
  {:else}
    <LoginDemo>
      {#snippet brand()}
        <header class="login-brand">
          <div class="login-wordmark">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
              {#each [0, 12, 24] as x}
                {#each [0, 12, 24] as y}
                  {@const dot = (x + y) % 24 !== 0}
                  <rect {x} {y} width="8" height="8" rx={dot ? 4 : 1} opacity={dot ? 0.6 : 1} />
                {/each}
              {/each}
            </svg>
            <span>SENT<small>Sent Tech</small></span>
          </div>
          <LanguageToggle locale={locale.value} label={fr ? "Langue" : "Language"}
            onLocaleChange={(value) => locale.value = value} />
        </header>
      {/snippet}
    </LoginDemo>
  {/if}
  <footer>
    <span id="login-alternative">{passwordVariant
      ? fr ? "Clé d’accès" : "Passkey"
      : fr ? "Mot de passe" : "Password"}</span>
    <Button variant="ghost" aria-describedby="login-alternative" onclick={() => passwordVariant = !passwordVariant}>
      {fr ? "Changer de mode" : "Switch method"}
    </Button>
  </footer>
</div>

<style>
  .login-screen {
    display: flex;
    flex-direction: column;
    min-height: 100svh;
    background: var(--st-semantic-surface-subtle);
  }

  footer {
    margin-top: auto;
    padding: var(--st-spacing-4);
    text-align: center;
  }

  .login-shell {
    margin: auto;
    padding: var(--st-spacing-4);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
    width: 100%;
    max-width: 380px;
  }

  .login-brand {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 5rem;
    padding-inline: var(--st-spacing-6);
    background: var(--st-semantic-surface-default);
    border-bottom: 1px solid var(--st-semantic-border-subtle);
  }

  .login-brand :global(select), footer :global(button) {
    min-height: 44px;
  }

  .login-wordmark {
    display: flex;
    align-items: center;
    gap: var(--st-spacing-3);
    font-weight: 700;
    line-height: 1.1;
  }

  .login-wordmark small {
    display: block;
    font-size: 0.75rem;
    color: var(--st-semantic-text-secondary);
  }

  :global(.login-card) {
    width: 100%;
    padding: 1.75rem;
  }

  .login-head {
    margin-bottom: 1.25rem;
    text-align: center;
  }

  .login-title {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--st-semantic-text-primary);
  }

  .login-sub {
    margin: 0.35rem 0 0;
    font-size: 0.9rem;
    color: var(--st-semantic-text-secondary);
  }

  .login-fields {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .login-forgot {
    display: flex;
    justify-content: flex-end;
    font-size: 0.85rem;
    margin-top: -0.25rem;
  }

  .login-foot {
    margin: 0;
    font-size: 0.875rem;
    color: var(--st-semantic-text-secondary);
  }
</style>
