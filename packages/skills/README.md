# `@sentropic/design-system-skills`

Moteur maison Sent Tech de lint de design-system, versionnée comme workspace npm (`packages/skills`).
L’objectif est d’offrir une vérification déterministe des anti-patterns principaux d’`impeccable`,
avec des règles alignées tokens DS et des erreurs orientées action.

## Confirmation and dismissal

Put the positive action on the left and the negative action on the right. Use
ConfirmDialog for a confirmation. Its buttons read “Valider” and “Annuler” in
French, and “Confirm” and “Cancel” in English. The design system owns the order
and wording. Both labels are plain text, with one word per button and no icons.
Explain the consequence in the dialog body. A plain message uses a single
“Fermer” button (“Close” in English). This rule does not apply to Back and Next
in a wizard.

## Installation

```bash
npm install @sentropic/design-system-skills
```

## CLI

```bash
design audit <url | file.html | inline-html>
design check <url | file.html | inline-html> --tech
sentech-design audit <url | file.html | inline-html>
```

Options :
- `design audit <target>` est le contrat WP8 V1 pour les harness agents.
- `design` et `sentech-design` sont les binaires publiés par le package.
- `design check <target> --fail-under <score>` active un gate qualité 0-100. En mode technique, `<target>` peut être un fichier HTML, du HTML inline, une URL ou un dossier de build statique contenant des pages `.html`.
- `design check <target> --warn-only <rule-id[,rule-id…]>` passe ces règles en signalement : leurs findings sont rapportés sous la clé `warnings` du JSON (avec `warnOnly`), hors score et hors code retour. Sert à introduire une règle dans un gate existant sans le faire échouer d'emblée ; un identifiant inconnu retourne `2`.
- `design check <target> --human` retourne une revue heuristique déterministe (charge cognitive, structure, signaux a11y) ; ce n'est pas une simulation IA.
- `design init --extract` génère `DESIGN.md` à partir de tokens CSS réels.
- `design build <feature>` génère un squelette Svelte 5 réel ; `--propose`, `--promote` et `--global` sont explicitement expérimentaux et retournent `2`.
- `design polish --motion` et `--essence` sont déterministes ; les passes créatives `--bolder`, `--quieter`, `--spark`, `--charm`, `--lucid` sont agentiques et retournent `2` quand elles sont demandées seules.
- `stdin` non supporté ; passer une URL, un fichier existant ou un bloc HTML inline.
- Sortie JSON standard sur `stdout`.
- Résumé court sur `stderr` (counts + top findings).

Code retour :
- `0` quand aucun finding
- `1` quand findings trouvés
- avec `--fail-under`, `0` quand le score est supérieur ou égal au seuil, `1` sinon
- `2` en cas d’erreur d’exécution

## Block side bars on rounded surfaces before publishing

```bash
design check ./path/to/built-html --no-side-rails
```

Pass a local HTML file or a directory of built pages. The gate uses Chromium
via `playwright-core` and checks each page at 390 and 1440 CSS px in light and
dark mode. It emulates the color scheme, sets existing `data-theme` and
`data-color-mode` attributes, and toggles `dark` on the document root. It runs
scripts and includes open shadow roots. For a single file,
its containing directory is the web root. Pass the build directory when assets
are shared across pages. From a local build, run
`node packages/skills/dist/cli.js check ./path/to/built-html --no-side-rails`.

The gate flags a thick vertical side touching a rounded corner, including on
design system components. Alert, Quote and DiagramCard pass with their shipped
square corners. Use a Card or Alert without a side bar and show state with a
badge or an icon.

Exit 0 means all scheduled views completed without a finding. Exit 1 means
the completed check found side bars. Exit 2 means at least one scheduled view
or input could not be checked. The gate continues through the directory and
lists both findings and incomplete views, with findings first in the summary.
Findings name the file, rendered selector and source line where available.
Same-document hash and history changes are allowed. Resource and script errors
on a page that rendered are printed as warnings.

Install the optional peer and, if needed, its Chromium browser:

```bash
npm install --save-dev playwright-core@^1.60.0
npx playwright-core install chromium
```

The gate waits up to two seconds for the load event after the document commits,
then up to one second for fonts and two animation frames without DOM changes.
After the first inspection of each view, it watches the DOM for 1.5 seconds
and inspects once more if it observes changes. Views still changing near the
end of that window include a `Not checked` entry.
It checks one-sided borders and horizontal inset shadows, single horizontal
hard-stop gradient stripes, and full-height child or edge-positioned pseudo bars
in rounded containers that clip their contents. Child bars can sit inside
`display: contents` wrappers. For content hidden at first paint, it checks
computed borders and inset shadows, including those on pseudo-elements. On
pages with a URL fragment, the gate tries one Right Arrow advance and inspects
the resulting state if the URL changes within the same document.

### Not checked

- Content mounted or restyled after the 1.5-second observation window,
  including fetch- or timer-delayed updates. The observation detects DOM
  changes and stylesheet loads, so CSS-only changes without either signal
  may also be missed.

- Stripes inside deeper wrappers that create boxes, in rounded containers
  without clipping, or that cover only part of the side. Layered or explicitly
  sized background stripes, inset shadows with vertical offsets, border images,
  and bars drawn inside SVG or canvas are outside the detection rules.
- Geometry that requires a hidden element to be laid out and uninstantiated
  templates are listed under `Not checked` per view. Closed shadow roots,
  scroll-triggered content, other interaction states and widths between the
  two samples are outside the scheduled views.
- Directory scans list symlinked HTML files and directories as incomplete.
  Pass the resolved target directly to check it. Findings in script-capable
  documents, frames and shadow DOM use rendered selectors without source lines.

## Audit visuel headless (`audit:visual`)

`design audit` est **statique** (JSDOM, aucun layout calculé) : il ne voit pas les bugs **visuels**.
`design audit:visual` pilote un **Chromium headless réel** (Playwright) sur les pages docs rendues,
calcule les rects/styles in-page et détecte des bugs visuels, avec **screenshots** pour double-challenge.

```bash
# Build docs local (apps/docs/build), buildé automatiquement s'il manque
design audit:visual --pages button,calendar,copy-button --out ./visual-audit-out

# Dossier de build statique explicite, ou URL déjà servie (--pages requis en mode URL)
design audit:visual apps/docs/build --locale fr
design audit:visual https://docs.example.com --pages button --fail-under 80
```

Prérequis : `playwright-core` (dépendance pair optionnelle, chargée dynamiquement) **et** Chromium. Chromium installé par Playwright est utilisé en priorité, puis Chrome/Chromium système (`google-chrome`/`chromium`), auto-détecté :

```bash
# Chrome/Chromium déjà présent sur la plupart des postes et runners CI.
# Sinon : apt-get install -y chromium  (ou installer Google Chrome)
```

Options : `--out <dir>` (défaut `./visual-audit-out`), `--locale <fr|en>` (défaut `fr`),
`--pages <glob>` (slugs séparés par des virgules, ex. `button,chart-*`), `--headful` (debug),
`--fail-under <score>`. Headless par défaut.

Heuristiques (déterministes, exécutées in-page) :
- `visual-text-overlap` — paires de textes lisibles qui se chevauchent.
- `visual-i18n-leak` — chaîne d'UI anglaise visible sur une page FR (ex. `Submit`, `Copied`) ; le code
  documenté (`<code>`/API tables), le chrome docs et la prose longue sont exclus ; une passe
  d'interaction clique les boutons « copier » pour révéler le feedback (`copiedLabel`).
- `visual-control-incoherence` / `visual-control-misaligned` — hauteurs/baselines de contrôles incohérentes dans un groupe.
- `visual-grid-broken` — cellules de grille superposées (ex. Calendar).
- `visual-overflow` / `visual-clipping` — débordement de page ou contenu coupé (overflow caché).

La visibilité réelle est testée via `Element.checkVisibility()` (gère `content-visibility`, ancêtres
masqués comme un `<details>` replié), et l'audit est cadré au contenu composant (`.docs-page`) afin de
ne pas signaler le chrome docs (la sidebar liste légitimement des noms de composants anglais).

Sortie : un screenshot pleine page par page dans `--out`, un rapport `visual-audit-report.json`
(findings par page : `severity`, sélecteur, message FR), un résumé console (score, `--fail-under`).
Code retour comme les autres commandes (`0`/`1`, ou seuil `--fail-under`, `2` en cas d'erreur).

## API programmatique

```ts
import { audit, visualAudit } from "@sentropic/design-system-skills";

const report = await audit({
  kind: "file",
  value: "/abs/path/to/page.html"
});

// Audit visuel headless (nécessite playwright-core + un Chrome système)
const visual = await visualAudit({
  siteDir: "/abs/path/to/apps/docs/build",
  outDir: "./visual-audit-out",
  locale: "fr",
  pages: ["button", "calendar"],
  headful: false
});
```

Ou `kind: "url"` / `kind: "html"` pour un bloc HTML brut.

### Barre d'en-tête

`checkHeaderBar(document, attendu)` compare le balisage d'une barre avec les noms que le site déclare à la main (`HeaderBarExpectation`), et renvoie des `Finding[]`. Il lit la barre, ses racines `shadow` ouvertes et les panneaux nommés par `aria-controls` dans toute la page, ouverts ou fermés. Un panneau appartient à l'identité seulement si `aria-controls` ou la zone `st-appChrome__identity` le prouve. Un cadre, un élément personnalisé fermé qui n'est pas lui-même un contrôle, ou un menu ouvert introuvable donne un constat. C'est cette liste qui protège les données du compte : chaque site doit la déclarer.

Limites connues, laissées au contrôle dans un navigateur ou à la relecture : un bouton en élément personnalisé fermé n'est connu que par son nom ; un panneau hors de la barre qu'aucun `aria-controls` ne nomme n'est jamais lu, et ne donne un constat que si son bouton est ouvert et sans autre panneau ; le masquage par une classe ou par `opacity` n'est pas lu ; un nom donné par le `title` d'un SVG, ou par une image derrière `aria-labelledby`, est refusé ; une variante du texte de déconnexion (« Sign-out ») est, dans la barre, un contrôle non déclaré et non une fuite ; dans un panneau, ou sans liste déclarée, elle n'est pas vue.

`probeHeaderBar(page, attendu, { review, submissions })` vérifie une page Playwright ou Puppeteer déjà ouverte à la largeur voulue : ordre visible et ordre de Tab, 44 px, rien de coupé ni de couvert, menus, et première pression sur la sûreté. Les deux fonctions viennent du sous-chemin `@sentropic/design-system-skills/header-bar`. Une vérification impossible lève une erreur : règle inconnue, barre absente ou qui ne s'immobilise jamais. Déclarez tous les services de l'état : un service replié dans un menu des services ou de la navigation est accepté.

`probeHeaderBar` complète `checkHeaderBar` et ne le remplace pas : les données du compte, les copies dans un panneau et les cadres ne sont vus que par le second. Prouvé dans Chrome sur des barres d'exemple. Non vérifié : le défilement, les zones sûres, l'appui long, le zoom du navigateur, le nombre de services (HB-4) et la largeur, que l'appelant règle lui-même.

## Règles par défaut (actuelles)

- `no-bare-hex` — interdit les hexadécimales de couleur en source inline/style.
- `no-em-dash` — interdit les em dashes (`—`) / doubles tirets (`--`) dans la copy.
- `side-tab-on-rounded` — bloque `border-left` notable + radius non nul dans la même surface.
- `single-font` — alerte quand une seule famille typographique principale est utilisée.
- `line-length-cap` — signale les blocs de texte denses sans borne de largeur explicite.
- `touch-target-44` — cible minimale interactive `<44px` sur éléments interactifs en inline style.
- `heading-hierarchy` — signale les sauts de niveaux de titres qui cassent la structure de page.
- `underline-hardcoded-border` — signale les bordures inférieures hardcodées qui contournent les tokens.
- `cramped-padding` — signale les surfaces de contenu avec padding non tokenisé inférieur à 8px.
- `motion-subtle` — exige motion tokenisée et garde `prefers-reduced-motion`.
- `padding-scale-token` — signale `padding`/`margin`/`gap` hors grille 4px lorsqu'ils ne sont pas tokenisés.
- `rail-vs-radius-consistency` — évite de mélanger identité de rail latéral et surface arrondie.
- `grid-variance` — détecte les grilles de cartes répétitives sans variance ni token de layout.
- `contrast-token-pair` — calcule les paires texte/fond hex et signale les contrastes insuffisants.
- `typography-scale-token` — signale `font-size`/`line-height` hors échelle lorsqu'ils ne sont pas tokenisés.
- `no-pure-black-white` — signale `#000`/`#fff` et équivalents bruts sur les propriétés de couleur.
- `raw-color-value` — signale les fonctions couleur locales (`rgb`, `hsl`, `oklch`, etc.) hors tokens.
- `font-family-token` — exige que les familles typographiques produit passent par des tokens Sent Tech.
- `display-body-font-pair` — détecte la même famille pour les rôles display et body.
- `line-length-max-width` — signale les bornes de lecture trop larges même avec `max-width`.
- `h1-inline-badge` — signale les badges/tags placés dans un titre H1.
- `status-indicator-label` — signale les indicateurs de statut sans libellé explicite.
- `redundant-url-label` — signale les liens dont le texte répète l'URL brute.
- `auto-fit-card-grid` — détecte les grilles auto-fit de cartes répétitives hors token de layout.
- `focus-visible-ring` — signale la suppression d'outline sans focus-visible tokenisé.
- `viewport-zoom` — signale les métas viewport bloquant/réduisant excessivement le zoom page.
- `navsystem-one-primary-action` — signale plus d'une action primaire explicite dans une même surface NavSystem.
- `navsystem-no-interactive-in-option` — signale un contrôle interactif imbriqué dans une option/listbox.
- `navsystem-color-state-only` — signale un marqueur couleur/état sans libellé d'état explicite.
- `navsystem-depth-hierarchy` — signale une profondeur rail/drawer/panel/menu au-delà du contrat statique.
- `navsystem-search-fill-affordance` — signale une recherche de drawer/panel sans affordance de remplissage explicite.
- `header-bar-order` — signale un `AppChrome` dont les contrôles sortent de l'ordre de `docs/principles/header-bar.md`. Sans liste déclarée, la règle ne voit que l'ordre : elle ne peut pas reconnaître un e-mail, une organisation ou un bouton de déconnexion mal placé. Un `AppChrome` publié avant la correction du composant est signalé.
- `csp-no-style-attr` — signale tout attribut `style` littéral du balisage rendu (voir ci-dessous).

### `csp-no-style-attr` — attribut style sous CSP stricte

Le design system vise la CSP `default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'none'`.
Sous `style-src-attr 'none'`, le navigateur bloque tout attribut `style` présent dans le balisage et signale
une violation ; une écriture CSSOM (`el.style.setProperty(…)`) n'est pas concernée. Certains compilateurs
émettent l'un ou l'autre selon le contexte (la directive Svelte `style:` donne un attribut en rendu serveur et
un `setProperty` côté client) : la règle porte donc sur le balisage rendu, pas sur la source.

Règle de conception dont elle découle (texte repris du commit `a0f789e3`, branche non fusionnée
`feat/graph-dataviz-repatriation`, où il figure avec la mesure des chemins de remplacement) :

> Un composant destiné à tourner sous CSP stricte ne reçoit pas ses jetons par propriété CSS personnalisée
> passée en attribut. Il les reçoit par une variable posée sur un ancêtre, par une classe, ou par le CSSOM
> après montage.

- Sévérité `high` : la déclaration n'est pas appliquée (dans un `<template>`, la violation est levée même si
  le style s'applique ensuite sur une copie clonée). Un attribut vide ou blanc (`style=""`) sort en `low` :
  rien n'est perdu, mais la violation est quand même signalée.
- Chaque finding donne l'élément, son chemin, la valeur, la directive en cause et le remplacement de la règle de
  conception : une classe (variable définie en feuille de style) ou le CSSOM après montage. Une variable posée
  sur un ancêtre ne convient que si elle ne passe pas elle-même par un attribut `style`.
- Couvert : éléments HTML et SVG (l'attribut `style` d'un élément SVG est soumis à la même directive ; les
  attributs de présentation comme `fill` ne le sont pas), contenu des `<template>`, y compris imbriqués, et
  document `srcdoc` des `<iframe>`, récursivement (il hérite de la CSP du parent ; chemin préfixé `#srcdoc`).
- Pour un contenu de `<template>`, le message dit ce qui se passe réellement : la violation est levée dès
  l'analyse du balisage, puis le style s'applique sur une copie obtenue par `cloneNode` ou `importNode`, et
  reste bloqué si le contenu est réinjecté par `innerHTML`.
- Comportement mesuré (Chromium 153, CSP en en-tête) : attribut littéral, vide ou blanc, sur HTML ou SVG :
  une violation, style non appliqué. Contenu de `<template>` : une violation dès l'analyse, même sans
  instanciation ; instancié par `cloneNode` ou `importNode`, le style s'applique ; par `innerHTML`, il est
  bloqué. `srcdoc` : une violation par attribut, style non appliqué.
  `setProperty` : aucune violation, style appliqué. `setAttribute('style', …)` : bloqué.
- Limite : l'audit lit le HTML servi sans exécuter de script. Une écriture CSSOM faite au runtime n'y figure
  pas, donc n'est pas signalée. Mais un DOM vivant sérialisé après écriture CSSOM (`outerHTML` pris après
  hydratation) porte l'attribut et serait signalé : auditer le balisage servi, pas une capture du DOM
  hydraté. De même, un `setAttribute('style', …)` exécuté au runtime est bloqué par le navigateur mais
  invisible pour l'audit statique.
- Limite, gabarits client : un balisage injecté au runtime par `template.innerHTML` (ou `innerHTML`) n'est pas
  dans le HTML servi. Exemple : l'annonceur de route de SvelteKit (`#svelte-announcer`, attribut `style`
  littéral) lève une violation sur chaque page chargée avec JavaScript, soit au moins 272 violations au
  runtime sur la doc, qu'aucun audit statique ne voit.
- Limite, `<select>` personnalisable : parse5 (l'analyseur de JSDOM) supprime les éléments autres que
  `<option>`/`<optgroup>` placés dans un `<select>` ou une `<option>` (`<div>`, `<span>`, `<button>`),
  alors que Chromium les garde et bloque leur attribut `style` : faux négatif.
- Limite, `<noscript>` : l'audit analyse sans script, donc lit le contenu de `<noscript>` comme des éléments
  et le signale. Avec JavaScript actif, le navigateur le traite comme du texte : la violation ne concerne
  que les visiteurs sans JavaScript.
- Hors périmètre : les éléments `<style>` inline relèvent de `style-src-elem`, pas de cette règle.

## Architecture

- Exécution statique par défaut via `jsdom`.
- Règles en TypeScript, compilées en `dist/`.
- Sortie `AuditReport` JSON compatible intégration CI.

## Notes

- Cette version expose 34 règles déterministes, chacune reliée à un principe `design` et à un finding WP7/WP23 (ou, pour `csp-no-style-attr`, à la règle de conception citée dans sa section).
  L’enrichissement vers ~`30-35` règles reste géré via WP7/8.
