## Contexte

Lot **01a** du plan de `scratchpad/cited-viewer/DESIGN.md` (§1, §4) : migrer les modules purs du spectateur de sources citées dans le design system, sous le nom `@sentropic/design-system-citation-core` (`packages/citation-core`). Version `0.1.0`. **Aucune publication npm** n'est faite par ce lot.

Le code vient du paquet `@sentropic/cited-source-viewer` (`rhanka/sentropic`, `packages/cited-source-viewer` 0.2.0), au commit **`97fe9f53e8079694e35771227c11544ce8658316`**. Deux dépôts, deux histoires : la provenance est donc portée par des empreintes, pas par un lien git.

## Règle de transplantation (§4, question 3 acceptée pour le lot 01)

`packages/citation-core/TRANSPLANT.sha256` liste chaque fichier copié à l'identique avec son SHA-256, et `scripts/citation-core-transplant.test.mjs` recalcule l'empreinte des fichiers réellement commités : une retouche, même un reformatage, fait échouer la garde au lieu de transformer en silence une copie vérifiée en code non vérifié.

**Quatre fichiers sont à l'identique** (720 lignes brutes, comptées ici comme 4 lignes de manifeste) :

| Fichier | SHA-256 |
|---|---|
| `src/types.ts` | `b287b89e…90645d0` |
| `src/quoteMatch.ts` | `25f892cb…3203e84` |
| `src/markdownSource.ts` | `3a24957b…58d266` |
| `tests/quote-match.spec.ts` | `0be4b029…f769a6` |

**Deux écarts assumés, documentés ligne à ligne dans le manifeste** — le `purity.spec.ts` amont n'est pas copiable tel quel :

1. Son plancher « arbre source non trivial » attend 8 fichiers ; le paquet en a 4.
2. Il exige la surface de dépendances du **viewer** (`@sentropic/design-system-svelte`, `pdfjs-dist`, `svelte`) ; §1.1 place les composants et le moteur PDF dans `citation-svelte` (lot 01b). La version commitée resserre l'assertion (`toEqual([])`, ensemble vide exact) au lieu de la relâcher, et part en `tests/purity-core.spec.ts`.

Les deux specs passent : 13 tests.

## Ce que fait ce lot

- Scaffold `packages/citation-core` : manifeste (`0.1.0`, MIT, zéro dépendance runtime), `tsconfig`, `tsconfig.check`, `vitest.config`, `LICENSE` (notice MIT d'origine, copyright de l'auteur amont conservé), notices de tiers.
- Gardes dépôt : `smoke-pack.mjs` (tarball, deep import, consommateur propre), `ci-affected-workspaces.mjs`, `verify-workflow-invariants.test.mjs`, compteur du gate de licences (24 → 25).
- `generate-third-party-notices.mjs` : une copie intra-arbre vérifiée par empreinte n'est ni une dépendance du registre (§2) ni du code tiers (§1) ; elle obtient son propre paragraphe, avec le nombre de fichiers lu **dans le registre**, donc impossible à désynchroniser.
- `scripts/verify-citation-core-consumer.mjs` + `scripts/fixtures/citation-core-consumer/check.mjs` : le « consommateur propre » du *done when*, mesuré sur le **tarball installé** dans un projet sans workspace. Le fixture est copié dans ce projet avant exécution — lancé depuis son chemin dépôt il résoudrait `node_modules` en remontant dans le monorepo et vérifierait le workspace en croyant vérifier un consommateur.

## Critères du *done when*

- Empreintes conformes : oui (garde + test).
- Les deux specs passent : oui, 13/13.
- Consommateur propre sur le tarball : oui (`pack:smoke --workspaces=@sentropic/design-system-citation-core` → `OK … a clean consumer imports the packed tarball`).
- Graphe d'imports sans Svelte, PDF.js ni Engram : oui, `dist/` n'importe que trois spécificateurs relatifs internes ; les seules occurrences des mots interdits sont de la prose de commentaire. Tarball : 12 fichiers, dont `TRANSPLANT.sha256`.

## Points en suspens pour l'owner

1. **Budget de 300 lignes.** Compté selon la règle du §4 (lignes écrites + une ligne de manifeste par fichier transplanté) : **700**. Le brut `git diff --numstat` est de 1416 ; authored 696. Le lot 01a tel que défini dépasse donc le budget même en appliquant la règle de transplantation à la lettre — l'écart vient de l'outillage de garde, pas des machines transplantées.
2. Rien n'est publié : `private: true` n'est pas posé, mais aucune étape npm n'est lancée ici. Premier envoi = lot 02.

Détail complet : `scratchpad/cited-viewer/DESIGN.md`. Base : `origin/main` `eaac5c28b`.
