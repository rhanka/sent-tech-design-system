# Visibilité des liens d’un diagramme

Le design system garantit que **chaque trait de lien et chaque pointe de flèche d’un diagramme peint réellement des pixels** dans la page réelle, aux deux tailles d’écran de référence (1280×900 et 390×844), pour la forme vive (composant `DiagramSceneFigure`) comme pour la forme portable (`renderSceneSvg`).

La vérification vit dans Elements et remédie à deux défauts constatés dans une implémentation antérieure du dossier de banc d’engram (r6) :

1. **la peinture était mesurée sur l’image entière** — une animation sans rapport avec les connecteurs pouvait passer pour un trait. Le contrôle mesure désormais **uniquement à l’intérieur du masque de chaque trait**, animations gelées (`prefers-reduced-motion`, `animation-play-state: paused`, `pauseAnimations()` sur chaque SVG), en **soustrayant un rendu de référence sans ce trait** : seuls les pixels que le trait lui-même peint comptent.
2. **le SVG portable était monté hors de la page construite** — une règle CSS masquant les traits en largeur téléphone passait la vérification. Le contrôle s’exécute désormais **sur la page telle qu’elle est servie**, dans son vrai point de montage (`st-dossier__diagramDrawing`), si bien que la même règle CSS échoue à 390×844.

Chaque partie est mesurée là où un lecteur peut la faire défiler. La pointe d’une flèche `marker` est centrée dans la fenêtre et dans chaque ancêtre scrollable (le viewport du dossier quand le document déborde de la fenêtre) ; une partie plus grande que la fenêtre est mesurée **bande par bande** — la bande centrale d’abord, puis chaque bande qu’un lecteur peut atteindre — jusqu’à ce que l’une d’elles montre la peinture de la partie. Un trait qui passe sous des cartes pleine largeur sur la majeure partie de sa course reste visible dès qu’il peint dans une bande atteignable ; une partie qu’aucun défilement ne peut montrer échoue.

## L’API

```ts
import { assertDiagramLinksPaint } from "@sentropic/design-system-elements/diagram-visibility";

// Page servie (recommandé — c’est la page réelle, CSS et thème compris).
await assertDiagramLinksPaint({ url: "http://127.0.0.1:4173/dossier.html" });

// Document HTML complet, ou page Playwright déjà ouverte.
await assertDiagramLinksPaint({ html: servedHtml });
await assertDiagramLinksPaint({ page: playwrightPage });
```

Options :

| Option | Défaut | Rôle |
| --- | --- | --- |
| `viewports` | `[{1280,900},{390,844}]` | Tailles auxquelles chaque trait doit peindre. |
| `navigationTimeout` | `60000` | Délai de chargement de la page par taille d’écran, en ms — les scènes lourdes peignent pendant le chargement et un runner chargé est lent. |
| `executablePath` | résolution automatique | Chromium : `DS_DIAGRAM_VISIBILITY_CHROMIUM`, puis `CHROME_BIN`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `CHROMIUM_EXECUTABLE`, puis le Chromium Playwright installé. |
| `profileDir` | `DS_DIAGRAM_VISIBILITY_PROFILE`, sinon `<cwd>/tmp/diagram-visibility-profile` | Profil persistant du navigateur ; les racines temporaires de l’OS (`/tmp`, `/var/tmp`) sont refusées, tout doit rester dans le worktree. |
| `selectorRoot` | document entier | Limite la découverte, par exemple au montage `st-dossier__diagramDrawing` du dossier. |
| `expectedLinkIds` | — | Liste d’identifiants de liens attendus ; un lien absent échoue (utile quand une scène n’expose qu’un sous-ensemble visé). |
| `minPaintedPixels` | `1` | Nombre de pixels peints pour qu’un trait compte comme visible. |
| `headless`, `args` | `true`, `["--no-sandbox","--disable-dev-shm-usage"]` | Lancement du navigateur. |

En cas d’échec, `assertDiagramLinksPaint` lève une `DiagramLinkVisibilityError` qui liste chaque partie invisible, par taille d’écran :

```
Invisible diagram links at 390x844: relation:link.pilot (shaft), relation:link.pilot (head)
```

`measureDiagramLinkPaint(page, options)` renvoie plutôt un rapport détaillé (`{ viewport, parts, invisible }`) pour un rendu à la taille courante de la page — les consommateurs qui pilotent eux-mêmes le navigateur l’appellent directement.

## Consommateurs — banc d’engram

Le banc d’engram appelle le contrôle sur le dossier tel qu’il est servi, pour la forme vive et la forme portable, sans rien réimplémenter :

```ts
import { assertDiagramLinksPaint } from "@sentropic/design-system-elements/diagram-visibility";

// Le dossier servi par le banc (page construite, CSS et thème réels).
await assertDiagramLinksPaint({ url: servedDossierUrl }, { selectorRoot: ".st-dossier__diagramDrawing" });

// La figure portable servie (document renderSceneSvg).
await assertDiagramLinksPaint({ url: servedPortableUrl });

// Pour ne vérifier que les liens visés d’une figure donnée :
await assertDiagramLinksPaint(
  { url: servedDossierUrl },
  { expectedLinkIds: ["relation:link.r-solid", "relation:link.r-emph", "relation:link.r-dashed", "relation:link.r-dotted"] },
);
```

Prérequis côté consommateur : `npm i -D playwright-core` (importé dynamiquement par le module, jamais au chargement) et un Chromium résolu par l’un des chemins ci-dessus. Les profils et caches du navigateur restent sous le worktree du consommateur — jamais sous `/tmp`.

Anatomie découverte par défaut (exportée comme `DIAGRAM_VISIBILITY_PART_SELECTORS`) :

- traits : `[data-scene-edge]` et `g[data-relation-connector] path[data-connector-part="line"]` ;
- pointes : `[data-connector-part="head"]` (identité par `data-head-for`), `[data-flow-arrow]`, les pointes des groupes de connecteurs Focus, et la pointe `marker-end` d’un trait sans pointe séparée.

## Le témoin du design system

Le dépôt applique le contrôle en CI (job `elements browser suite`) sur la scène de gouvernance (fixture owner `readme-overview`) et la figure vive du dossier Focus (connecteurs r7), aux deux tailles, dans les deux formes, plus trois mutants :

- une règle CSS de page masquant les traits sous 480 px — le contrôle doit échouer **à 390×844 uniquement** ;
- une animation sans rapport (keyframes CSS + SMIL) — le contrôle doit **passer** ;
- cette même animation avec les traits masqués à toutes les tailles — le contrôle doit **échouer aux deux tailles**.

Pour l’exécuter localement :

```sh
node scripts/ensure-theme-dists.mjs --workspaces=@sentropic/design-system-elements
npm --workspace @sentropic/design-system-elements run build
CHROME_BIN=<chromium> node packages/elements/tests/browser/diagram-visibility.browser.test.mjs
```

Le contrat pur (tailles par défaut, sélecteurs, message d’erreur, refus des profils sous `/tmp`) est couvert par `packages/elements/tests/diagram-visibility.test.ts`.
