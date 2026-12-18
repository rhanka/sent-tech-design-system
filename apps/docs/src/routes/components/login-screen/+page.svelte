<script lang="ts">
  import { CodeSnippet, Link } from "@sentropic/design-system-svelte";
  import LoginDemo from "$lib/LoginDemo.svelte";
  import { locale } from "$lib/locale.svelte";

  const fr = $derived(locale.value === "fr");
  const vanilla = `import themeUrl from "@sentropic/design-system-themes/css/sent-tech.css?url";
import loginUrl from "@sentropic/design-system-elements/login.css?url";
import "@sentropic/design-system-elements/login";

const sheet = document.createElement("link");
sheet.rel = "stylesheet";
sheet.href = themeUrl;
document.head.append(sheet);
document.documentElement.dataset.stTheme = "sent-tech";
const login = document.createElement("st-login-screen");
login.setAttribute("stylesheet-href", loginUrl);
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
      ? "L’application gère WebAuthn, la session et les redirections. Le bouton WebAuthn simule une connexion en cours puis une erreur. Aucun identifiant n’est demandé."
      : "The app handles WebAuthn, sessions and redirects. The passkey button simulates a pending sign-in followed by an error. No credentials are requested."}</p>
  </section>
  <LoginDemo />
  <section class="docs-section">
    <h2>Svelte</h2>
    <p>{fr
      ? "Les fonctions onLostDevice et onRegister remplacent la navigation. Sans elles, les liens suivent lostDeviceHref et registerHref."
      : "Supplying onLostDevice or onRegister intercepts that link. Otherwise the links follow lostDeviceHref and registerHref."}</p>
    <CodeSnippet code={svelte} language="svelte" />
    <h2>{fr ? "Élément personnalisé" : "Custom element"}</h2>
    <p>{fr
      ? "Exemple Vite. L’import enregistre <st-login-screen> dans le navigateur. Branchez vos fonctions startPasskey et startProvider. Pour gérer les liens côté application, interceptez st-lost-device et st-register avec preventDefault()."
      : "Vite example. The import registers <st-login-screen> in the browser. Supply your startPasskey and startProvider functions. To handle links in the app, call preventDefault() on st-lost-device and st-register."}</p>
    <p>{fr
      ? "Servez les deux fichiers CSS depuis la même origine que la page. Le thème fournit les variables CSS. Si adoptedStyleSheets est indisponible, l’élément charge la feuille indiquée par stylesheet-href (par défaut /login.css) dans son DOM fantôme."
      : "Serve both CSS files from the page’s origin. The theme supplies the CSS variables. If adoptedStyleSheets is unavailable, the element links the sheet specified by stylesheet-href (default /login.css) inside its shadow root."}</p>
    <p>{fr
      ? "Servez les feuilles de style avec le type text/css avant d’appliquer la règle de repli de la SPA. Si cette règle renvoie index.html pour la feuille de secours, le navigateur la refuse et l’écran de connexion s’affiche sans style."
      : "Serve the stylesheets as text/css before applying the SPA fallback. If that route returns index.html for the linked sheet, the browser rejects it and the login screen appears unstyled."}</p>
    <CodeSnippet code={vanilla} language="js" />
    <h2>{fr ? "Options communes" : "Shared options"}</h2>
    <ul>
      <li><code>locale</code> · fr / en. <code>labels</code> · title, subtitle, passkey, busy, lostDevice, register, divider, provider (<code>{"{label}"}</code>).</li>
      <li><code>busy</code>, <code>disabled</code> · {fr ? "verrouillent les actions" : "lock the actions"}. <code>error</code> · {fr ? "message annoncé" : "announced message"}.</li>
      <li><code>providers</code> · {fr ? "Google par défaut, [] pour masquer la fédération. Le premier fournisseur valide par identifiant est retenu. Un attribut providers au format JSON invalide équivaut à []." : "Defaults to Google. Use [] to hide federation. The first valid entry per ID wins. Invalid providers JSON is treated as []."}</li>
      <li><code>--st-login-background</code> · {fr ? "utilisez transparent pour conserver le fond de la page" : "set to transparent to show the host background"}.</li>
      <li><code>brand</code>, <code>email</code> · {fr ? "emplacements facultatifs pour l’en-tête et le formulaire de lien magique" : "optional slots for a header and a magic-link form"}.</li>
      <li><code>providerGlyph(provider)</code> · {fr ? "snippet Svelte pour le logo. Dans l’élément, utilisez" : "Svelte logo snippet. In the element use"} <code>slot="glyph-google"</code>.</li>
    </ul>
    <Link href="/layouts/login">{fr ? "Gabarit complet" : "Full template"}</Link>
    · <Link href="/views/login">{fr ? "Variante avec mot de passe" : "Password variant"}</Link>
  </section>
</div>
