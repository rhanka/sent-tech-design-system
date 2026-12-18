<script lang="ts">
  import { CodeSnippet, Link } from "@sentropic/design-system-svelte";
  import LoginDemo from "$lib/LoginDemo.svelte";
  import { locale } from "$lib/locale.svelte";

  const fr = $derived(locale.value === "fr");
  const vanilla = `import theme from "@sentropic/design-system-themes/css/sent-tech.css?raw";
import "@sentropic/design-system-elements/login";

const sheet = document.createElement("style");
sheet.textContent = theme;
document.head.append(sheet);
document.documentElement.dataset.stTheme = "sent-tech";
const login = document.createElement("st-login-screen");
login.locale = "fr";
login.lostDeviceHref = "/recover";
login.registerHref = "/register";
login.providers = [{ id: "google", label: "Google" }];
login.addEventListener("st-passkey", () => startPasskey());
login.addEventListener("st-provider", event => startProvider(event.detail.id));
document.querySelector("main").append(login);`;
  const svelte = `<script>
  import { LoginScreen } from "@sentropic/design-system-svelte";
  let { startPasskey, startProvider, recover, register } = $props();
<\/script>

<LoginScreen locale="fr" onPasskey={startPasskey}
  onProvider={startProvider} onLostDevice={recover} onRegister={register} />`;
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">LoginScreen</p>
    <p>{fr
      ? "L’application gère WebAuthn, la session et les redirections. Essayez les actions ci-dessous pour afficher leur nom sans lancer de connexion."
      : "The app handles WebAuthn, sessions and redirects. Try the actions below to see their names without starting a sign-in."}</p>
  </section>
  <LoginDemo />
  <section class="docs-section">
    <h2>Svelte</h2>
    <CodeSnippet code={svelte} language="svelte" />
    <h2>{fr ? "Élément personnalisé" : "Custom element"}</h2>
    <p>{fr
      ? "Exemple Vite. L’import enregistre <st-login-screen> dans le navigateur. Branchez vos fonctions startPasskey et startProvider. Pour gérer les liens côté application, interceptez st-lost-device et st-register avec preventDefault()."
      : "Vite example. The import registers <st-login-screen> in the browser. Supply your startPasskey and startProvider functions. To handle links in the app, call preventDefault() on st-lost-device and st-register."}</p>
    <CodeSnippet code={vanilla} language="js" />
    <h2>{fr ? "Options communes" : "Shared options"}</h2>
    <ul>
      <li><code>locale</code> · fr / en. <code>labels</code> · title, subtitle, passkey, busy, lostDevice, register, divider, provider (<code>{"{label}"}</code>).</li>
      <li><code>busy</code>, <code>disabled</code> · {fr ? "verrouillent les actions" : "lock the actions"}. <code>error</code> · {fr ? "message annoncé" : "announced message"}.</li>
      <li><code>providers</code> · {fr ? "Google par défaut, [] pour masquer la fédération. Les attributs providers et labels acceptent du JSON." : "Defaults to Google. Use [] to hide federation. The providers and labels attributes accept JSON."}</li>
      <li><code>brand</code>, <code>email</code> · {fr ? "emplacements facultatifs pour l’en-tête et le formulaire de lien magique" : "optional slots for a header and a magic-link form"}.</li>
      <li><code>providerGlyph(provider)</code> · {fr ? "snippet Svelte pour le logo. Dans l’élément, utilisez" : "Svelte logo snippet. In the element use"} <code>slot="glyph-google"</code>.</li>
    </ul>
    <Link href="/layouts/login">{fr ? "Gabarit complet" : "Full template"}</Link>
    · <Link href="/views/login">{fr ? "Variante avec mot de passe" : "Password variant"}</Link>
  </section>
</div>
