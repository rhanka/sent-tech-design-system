<!-- GÉNÉRÉ par scripts/generate-third-party-notices.mjs — ne pas éditer à la main. -->
<!-- Régénérer : `npm run notices:generate`. La dérive fait échouer `npm run licensing:check`. -->

# Notices de tiers — `@sentropic/decision-dossier`

Licence de ce paquet : **Apache-2.0** — voir `LICENSE`.
Ce fichier couvre le code **tiers**, et lui seul.

Périmètre : le code tiers recopié ou groupé dans ce paquet (§1) et la
fermeture transitive de ses dépendances d'exécution (§2). Les outils de
build sont couverts pour les parties qui figurent dans les fichiers publiés.

## 1. Code tiers recopié dans ce paquet

**Rien de mesuré.** Ce qui a été cherché, littéralement : les données de
tracé publiées par `lucide`, comparées octet pour octet aux sources de ce
paquet. Aucune n'y figure.

Ce qui n'a **pas** été cherché : tout amont non déclaré dans
`scripts/third-party-sources.json`. L'absence ci-dessus est donc l'absence
de ces données-là, et non un constat d'absence générale de code tiers dans
ce paquet.

### Svelte — groupé depuis `svelte` 5.55.7 — MIT

**Ce qui est groupé.** Le runtime navigateur et le runtime de rendu serveur de Svelte, avec le code émis par le compilateur Svelte.

**Présence déclarée.** Fichiers publiés : `dist/renderer.json.gz`, `dist/static.mjs`.

**Pourquoi c'est une redistribution.** Le build intègre ce code dans les sorties publiées et le consommateur reçoit une copie sans installer le paquet amont.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Svelte contributors.
**Amont.** https://github.com/sveltejs/svelte

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/svelte/LICENSE.md` :

> Copyright (c) 2016-2025 [Svelte Contributors](https://github.com/sveltejs/svelte/graphs/contributors)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### clsx — groupé depuis `clsx` 2.1.1 — MIT

**Ce qui est groupé.** La construction de noms de classes utilisée par le runtime Svelte.

**Présence déclarée.** Fichiers publiés : `dist/renderer.json.gz`, `dist/static.mjs`.

**Pourquoi c'est une redistribution.** Le build intègre ce code dans les sorties publiées et le consommateur reçoit une copie sans installer le paquet amont.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Luke Edwards.
**Amont.** https://github.com/lukeed/clsx

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/clsx/license` :

> MIT License
>
> Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### devalue — groupé depuis `devalue` 5.9.4 — MIT

**Ce qui est groupé.** La sérialisation intégrée au runtime de rendu serveur de Svelte.

**Présence déclarée.** Fichiers publiés : `dist/static.mjs`.

**Pourquoi c'est une redistribution.** Le build intègre ce code dans les sorties publiées et le consommateur reçoit une copie sans installer le paquet amont.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Les contributeurs de devalue.
**Amont.** https://github.com/sveltejs/devalue

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/devalue/LICENSE` :

> Copyright (c) 2018-19 [these people](https://github.com/rich-harris/devalue/graphs/contributors)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### Ajv — groupé depuis `ajv` 8.20.0 — MIT

**Ce qui est groupé.** Le validateur autonome émis par Ajv et sa fonction ucs2length incorporée dans le résultat.

**Présence déclarée.** Fichiers publiés : `dist/renderer.json.gz`, `dist/structure.mjs`.

**Pourquoi c'est une redistribution.** Le build intègre ce code dans les sorties publiées et le consommateur reçoit une copie sans installer le paquet amont.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Evgeny Poberezkin.
**Amont.** https://github.com/ajv-validator/ajv

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/ajv/LICENSE` :

> The MIT License (MIT)
>
> Copyright (c) 2015-2021 Evgeny Poberezkin
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Lucide — groupé depuis `lucide-react` 0.562.0 — ISC AND MIT

**Ce qui est groupé.** Les tracés et primitives SVG de Lucide copiés dans les composants Svelte du design system.

**Présence déclarée.** Fichiers publiés : `dist/renderer.json.gz`, `dist/static.mjs`.

**Pourquoi c'est une redistribution.** Le build intègre ce code dans les sorties publiées et le consommateur reçoit une copie sans installer le paquet amont.

**Obligation.** ISC comme MIT exigent que la notice de copyright et la notice de permission figurent dans toute copie. Elles sont reproduites intégralement ci-dessous. Un identifiant SPDX seul ne satisfait ni l'une ni l'autre.

**Titulaires.** Lucide Contributors 2025 (ISC) ; Cole Bemis 2013-2023, pour les portions dérivées de Feather (MIT).
**Amont.** https://github.com/lucide-icons/lucide

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/lucide-react/LICENSE` :

> ISC License
>
> Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2023 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2025.
>
> Permission to use, copy, modify, and/or distribute this software for any
> purpose with or without fee is hereby granted, provided that the above
> copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
> WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
> MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
> ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
> WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
> ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
> OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
>
> ---
>
> The MIT License (MIT) (for portions derived from Feather)
>
> Copyright (c) 2013-2023 Cole Bemis
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### bpmn-moddle — groupé depuis `bpmn-moddle` 10.3.1 — MIT

**Ce qui est groupé.** Le profil bpmn@2 généré par tools/diagram-profile-gen/bpmn.mjs à partir du descripteur BPMN.

**Présence déclarée.** Fichiers publiés : `dist/renderer.json.gz`, `dist/static.mjs`, `dist/validation.mjs`.

**Pourquoi c'est une redistribution.** Le paquet publie les données dérivées du descripteur sans installer bpmn-moddle chez le consommateur.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** camunda Services GmbH.
**Amont.** https://github.com/bpmn-io/bpmn-moddle

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/bpmn-moddle/LICENSE` :

> The MIT License (MIT)
>
> Copyright (c) 2014 camunda Services GmbH
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
> THE SOFTWARE.

## 2. Dépendances installées avec ce paquet

Aucune dépendance d'exécution tierce à installer. Les copies intégrées
aux fichiers publiés sont décrites dans la section précédente.
