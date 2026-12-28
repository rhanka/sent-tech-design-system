<!-- GÉNÉRÉ par scripts/generate-third-party-notices.mjs — ne pas éditer à la main. -->
<!-- Régénérer : `npm run notices:generate`. La dérive fait échouer `npm run licensing:check`. -->

# Notices de tiers — `@sentropic/scene`

Licence de ce paquet : **Apache-2.0** — voir `LICENSE`.
Ce fichier couvre le code **tiers**, et lui seul.

Périmètre, littéralement : le code tiers recopié dans ce paquet (§1) et la
fermeture transitive de ses dépendances d'exécution (§2). Hors périmètre, et
c'est délibéré : les `peerDependencies`, fournies par le consommateur, et les
`devDependencies`, qui n'entrent dans aucun tarball.

## 1. Code tiers recopié dans ce paquet

**Rien de mesuré.** Ce qui a été cherché, littéralement : les données de
tracé publiées par `lucide`, comparées octet pour octet aux sources de ce
paquet. Aucune n'y figure.

Ce qui n'a **pas** été cherché : tout amont non déclaré dans
`scripts/third-party-sources.json`. L'absence ci-dessus est donc l'absence
de ces données-là, et non un constat d'absence générale de code tiers dans
ce paquet.

Ce paquet porte par ailleurs une section « Points ouverts », plus bas :
elle nomme ce que cette mesure ne couvre pas.

## 2. Dépendances installées avec ce paquet

Aucune. Ce paquet ne déclare aucune dépendance tierce : installer ce paquet
n'installe aucun code tiers de notre fait.

## Points ouverts

| Files | Source | Licence |
| --- | --- | --- |
| `src/shaders.ts`, `src/moods.ts` | PBR Neutral tone mapping, Copyright 2024 The Khronos Group, Inc. The curve is rewritten with scene-specific exposure and saturation handling. <https://github.com/KhronosGroup/ToneMapping> | [Apache-2.0](LICENSE) |
| `src/random.ts` (`createRandom`) | Mulberry32, Tommy Ettinger, 2017, <https://gist.github.com/tommyettinger/46a874533244883189143505d203312c> | [CC0-1.0](LICENSE.CC0-1.0) |

The renderer update in `src/atlas.ts` and `src/canvas.ts` comes from stp-games 0.2.180. See [per-file provenance](PROVENANCE.md) and the [original stp-games notice](LICENSE.STP-GAMES-MIT).
