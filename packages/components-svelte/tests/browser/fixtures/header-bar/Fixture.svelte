<script>
  // Three hosts of AppChrome: Pages with its present slot, Remote, and Remote with every menu.
  import AppChrome from "../../../../src/lib/AppChrome.svelte";
  import Button from "../../../../src/lib/Button.svelte";
  import OverflowMenu from "../../../../src/lib/OverflowMenu.svelte";

  let { site, lang } = $props();
  let locale = $state(lang);
  let menuOpen = $state(false);
  let reviewing = $state(false);
  let theme = $state("one");
  const t = (fr, en) => (locale === "fr" ? fr : en);
  const pages = site === "pages";
  const full = site === "remote-full";
</script>

<AppChrome
  productName={pages ? "Pages" : "Remote"}
  brandLabel={t("Accueil", "Home")}
  nav={pages || full ? [{ label: "Documents", href: "#documents", active: true }, { label: t("Espaces", "Spaces"), href: "#spaces" }] : []}
  themes={full ? [{ id: "one", label: "One" }, { id: "two", label: "Two" }] : []}
  {theme}
  onThemeChange={(id) => (theme = id)}
  themeLabel={t("Thème", "Theme")}
  colorMode={full ? "auto" : undefined}
  colorModeLabels={{ light: t("Clair", "Light"), dark: t("Sombre", "Dark"), auto: "Auto" }}
  githubHref={full ? "https://example.org/source" : undefined}
  {locale}
  onLocaleChange={(next) => (locale = next)}
  localeLabel={t("Langue", "Language")}
  safety={pages ? undefined : {
    label: t("Arrêter tout", "Stop all"),
    name: t("Arrêter tout contrôle à distance", "Stop all remote control"),
    controls: "review",
    expanded: reviewing,
    onActivate: () => (reviewing = true)
  }}
  extraSelectors={pages ? services : undefined}
  mobileMenuOpen={menuOpen}
  onMobileMenuToggle={() => (menuOpen = !menuOpen)}
>
  {#snippet identity()}
    <button type="button" class="fixture-identity" aria-label={t("Compte de Person Example", "Account of Person Example")}>PE</button>
  {/snippet}
</AppChrome>

{#snippet services()}
  <Button variant="secondary" size="sm" aria-label={t("Commentaires, 3", "Comments, 3")}>{t("Commentaires", "Comments")} 3</Button>
  <OverflowMenu items={[{ value: "copy", label: t("Copier le lien", "Copy the link") }]} dense triggerLabel={t("Actions de la page", "Page actions")} />
{/snippet}

<main>
  <section id="review" hidden={!reviewing}>
    <button type="button" onclick={() => (window.submissions += 1)}>{t("Confirmer", "Confirm")}</button>
  </section>
</main>
