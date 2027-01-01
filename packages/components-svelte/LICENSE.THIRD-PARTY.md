<!-- GÉNÉRÉ par scripts/generate-third-party-notices.mjs — ne pas éditer à la main. -->
<!-- Régénérer : `npm run notices:generate`. La dérive fait échouer `npm run licensing:check`. -->

# Notices de tiers — `@sentropic/design-system-svelte`

Licence de ce paquet : **MIT** — voir `LICENSE`.
Ce fichier couvre le code **tiers**, et lui seul.

Périmètre, littéralement : le code tiers recopié dans ce paquet (§1) et la
fermeture transitive de ses dépendances d'exécution (§2). Hors périmètre, et
c'est délibéré : les `peerDependencies`, fournies par le consommateur, et les
`devDependencies`, qui n'entrent dans aucun tarball.

## 1. Code tiers recopié dans ce paquet

Le code ci-dessous n'est pas une dépendance : il est **copié dans nos sources**
et compilé dans le `dist/` publié. Nous en distribuons donc une copie, et la
notice de copyright comme la notice de permission doivent l'accompagner. Elles
sont reproduites intégralement, sans abréviation.

L'inventaire ci-dessous est **mesuré** à la génération, en comparant nos
sources à l'amont installé : il ne peut pas se désynchroniser en silence.

### lucide — mesuré contre `lucide-react` 0.562.0 — ISC AND MIT

**Ce qui est copié.** Des chaînes de tracé SVG (attribut `d`) identiques octet pour octet aux données d'icônes lucide, écrites directement dans nos fichiers source et compilées dans le `dist/` publié.

**Étendue mesurée.** 297 chaîne(s) de tracé distincte(s),
352 occurrence(s), dans 128 fichier(s) source de ce paquet :

| Fichier source | Occurrences |
|---|---|
| `src/lib/cellDecoration.ts` | 21 |
| `src/lib/flow-fixtures/before.html` | 11 |
| `src/lib/lucide/arrow-down.svelte` | 2 |
| `src/lib/lucide/arrow-left.svelte` | 2 |
| `src/lib/lucide/arrow-right.svelte` | 2 |
| `src/lib/lucide/arrow-up-right.svelte` | 2 |
| `src/lib/lucide/arrow-up.svelte` | 2 |
| `src/lib/lucide/award.svelte` | 1 |
| `src/lib/lucide/book-open.svelte` | 2 |
| `src/lib/lucide/bot.svelte` | 3 |
| `src/lib/lucide/boxes.svelte` | 12 |
| `src/lib/lucide/brain-circuit.svelte` | 8 |
| `src/lib/lucide/briefcase.svelte` | 1 |
| `src/lib/lucide/building-2.svelte` | 4 |
| `src/lib/lucide/calculator.svelte` | 7 |
| `src/lib/lucide/calendar.svelte` | 1 |
| `src/lib/lucide/camera.svelte` | 1 |
| `src/lib/lucide/car.svelte` | 1 |
| `src/lib/lucide/check-check.svelte` | 2 |
| `src/lib/lucide/check.svelte` | 1 |
| `src/lib/lucide/chevron-down.svelte` | 1 |
| `src/lib/lucide/chevron-left.svelte` | 1 |
| `src/lib/lucide/chevron-right.svelte` | 1 |
| `src/lib/lucide/chevron-up.svelte` | 1 |
| `src/lib/lucide/circle-check.svelte` | 1 |
| `src/lib/lucide/circle-chevron-down.svelte` | 1 |
| `src/lib/lucide/circle-dashed.svelte` | 8 |
| `src/lib/lucide/clock.svelte` | 1 |
| `src/lib/lucide/cloud.svelte` | 1 |
| `src/lib/lucide/code.svelte` | 2 |
| `src/lib/lucide/cog.svelte` | 10 |
| `src/lib/lucide/compass.svelte` | 1 |
| `src/lib/lucide/copy.svelte` | 1 |
| `src/lib/lucide/cpu.svelte` | 4 |
| `src/lib/lucide/dollar-sign.svelte` | 1 |
| `src/lib/lucide/external-link.svelte` | 3 |
| `src/lib/lucide/eye-off.svelte` | 4 |
| `src/lib/lucide/eye.svelte` | 1 |
| `src/lib/lucide/factory.svelte` | 4 |
| `src/lib/lucide/file-check.svelte` | 3 |
| `src/lib/lucide/file-text.svelte` | 4 |
| `src/lib/lucide/file-user.svelte` | 3 |
| `src/lib/lucide/file.svelte` | 2 |
| `src/lib/lucide/flask-conical.svelte` | 3 |
| `src/lib/lucide/fold-vertical.svelte` | 6 |
| `src/lib/lucide/github.svelte` | 2 |
| `src/lib/lucide/globe.svelte` | 2 |
| `src/lib/lucide/graduation-cap.svelte` | 3 |
| `src/lib/lucide/handshake.svelte` | 4 |
| `src/lib/lucide/heart.svelte` | 1 |
| `src/lib/lucide/highlighter.svelte` | 2 |
| `src/lib/lucide/history.svelte` | 3 |
| `src/lib/lucide/landmark.svelte` | 6 |
| `src/lib/lucide/lasso.svelte` | 2 |
| `src/lib/lucide/layers.svelte` | 3 |
| `src/lib/lucide/lightbulb.svelte` | 2 |
| `src/lib/lucide/link-2.svelte` | 2 |
| `src/lib/lucide/link.svelte` | 2 |
| `src/lib/lucide/linkedin.svelte` | 1 |
| `src/lib/lucide/list-checks.svelte` | 4 |
| `src/lib/lucide/list.svelte` | 5 |
| `src/lib/lucide/loader-circle.svelte` | 1 |
| `src/lib/lucide/lock-open.svelte` | 1 |
| `src/lib/lucide/lock.svelte` | 1 |
| `src/lib/lucide/log-in.svelte` | 3 |
| `src/lib/lucide/log-out.svelte` | 3 |
| `src/lib/lucide/mail.svelte` | 1 |
| `src/lib/lucide/map-pin.svelte` | 1 |
| `src/lib/lucide/map.svelte` | 3 |
| `src/lib/lucide/maximize-2.svelte` | 4 |
| `src/lib/lucide/menu.svelte` | 2 |
| `src/lib/lucide/message-square-plus.svelte` | 1 |
| `src/lib/lucide/message-square.svelte` | 1 |
| `src/lib/lucide/minimize-2.svelte` | 4 |
| `src/lib/lucide/minus.svelte` | 1 |
| `src/lib/lucide/moon.svelte` | 1 |
| `src/lib/lucide/mouse-pointer-2.svelte` | 1 |
| `src/lib/lucide/move.svelte` | 6 |
| `src/lib/lucide/network.svelte` | 2 |
| `src/lib/lucide/newspaper.svelte` | 3 |
| `src/lib/lucide/package.svelte` | 3 |
| `src/lib/lucide/palette.svelte` | 1 |
| `src/lib/lucide/panel-right.svelte` | 1 |
| `src/lib/lucide/pencil.svelte` | 2 |
| `src/lib/lucide/phone.svelte` | 1 |
| `src/lib/lucide/pin.svelte` | 2 |
| `src/lib/lucide/play.svelte` | 1 |
| `src/lib/lucide/plus.svelte` | 2 |
| `src/lib/lucide/power.svelte` | 2 |
| `src/lib/lucide/receipt.svelte` | 3 |
| `src/lib/lucide/redo-2.svelte` | 2 |
| `src/lib/lucide/rocket.svelte` | 4 |
| `src/lib/lucide/rotate-ccw.svelte` | 2 |
| `src/lib/lucide/save.svelte` | 3 |
| `src/lib/lucide/scale.svelte` | 5 |
| `src/lib/lucide/scan-search.svelte` | 5 |
| `src/lib/lucide/scan.svelte` | 4 |
| `src/lib/lucide/search.svelte` | 1 |
| `src/lib/lucide/send.svelte` | 2 |
| `src/lib/lucide/settings.svelte` | 1 |
| `src/lib/lucide/shapes.svelte` | 1 |
| `src/lib/lucide/shield-check.svelte` | 2 |
| `src/lib/lucide/shield.svelte` | 1 |
| `src/lib/lucide/ship.svelte` | 4 |
| `src/lib/lucide/siren.svelte` | 6 |
| `src/lib/lucide/smartphone.svelte` | 1 |
| `src/lib/lucide/sparkles.svelte` | 2 |
| `src/lib/lucide/square-dashed.svelte` | 6 |
| `src/lib/lucide/star-half.svelte` | 1 |
| `src/lib/lucide/star.svelte` | 1 |
| `src/lib/lucide/sun.svelte` | 6 |
| `src/lib/lucide/terminal.svelte` | 2 |
| `src/lib/lucide/trash-2.svelte` | 4 |
| `src/lib/lucide/trash.svelte` | 2 |
| `src/lib/lucide/trending-up.svelte` | 2 |
| `src/lib/lucide/triangle-alert.svelte` | 2 |
| `src/lib/lucide/undo-2.svelte` | 2 |
| `src/lib/lucide/unfold-vertical.svelte` | 6 |
| `src/lib/lucide/unlink.svelte` | 2 |
| `src/lib/lucide/upload.svelte` | 3 |
| `src/lib/lucide/user-plus.svelte` | 1 |
| `src/lib/lucide/user-round.svelte` | 1 |
| `src/lib/lucide/user.svelte` | 1 |
| `src/lib/lucide/users.svelte` | 3 |
| `src/lib/lucide/workflow.svelte` | 1 |
| `src/lib/lucide/wrench.svelte` | 1 |
| `src/lib/lucide/x.svelte` | 2 |
| `src/lib/lucide/zap.svelte` | 1 |

Glyphes amont concernés (une chaîne partagée par plusieurs glyphes les nomme tous) :
`alarm-clock-off`, `align-center-horizontal`, `align-center-vertical`, `align-horizontal-justify-center`, `align-vertical-justify-center`, `archive`, `arrow-down`, `arrow-left`, `arrow-right`, `arrow-up`, `arrow-up-right`, `arrow-up-to-line`, `award`, `badge-check`, `badge-dollar-sign`, `badge-percent`, `barcode`, `bath`, `beer-off`, `bell-off`, `bluetooth-off`, `book-open`, `book-open-text`, `book-up-2`, `bot`, `bot-message-square`, `bot-off`, `box`, `boxes`, `brain-circuit`, `briefcase`, `bug-off`, `building`, `building-2`, `calculator`, `calendar`, `calendar-1`, `calendar-arrow-down`, `calendar-arrow-up`, `calendar-check`, `calendar-check-2`, `calendar-cog`, `calendar-days`, `calendar-fold`, `calendar-heart`, `calendar-minus`, `calendar-minus-2`, `calendar-off`, `calendar-plus`, `calendar-plus-2`, `calendar-range`, `calendar-search`, `calendar-x`, `calendar-x-2`, `camera`, `camera-off`, `candy-off`, `cannabis-off`, `captions-off`, `car`, `chart-no-axes-gantt`, `check`, `check-check`, `chevron-down`, `chevron-left`, `chevron-right`, `chevron-up`, `church`, `cigarette-off`, `circle-check`, `circle-check-big`, `circle-chevron-down`, `circle-dashed`, `circle-dollar-sign`, `circle-off`, `circle-parking-off`, `circle-percent`, `circle-question-mark`, `circle-x`, `clipboard-list`, `clock`, `clock-4`, `clock-alert`, `clock-check`, `clock-fading`, `cloud`, `cloud-off`, `cloud-snow`, `cloud-sun`, `cloud-sun-rain`, `code`, `cog`, `columns-2`, `columns-3`, `columns-4`, `compass`, `cooking-pot`, `copy`, `copy-check`, `copy-minus`, `copy-plus`, `copy-slash`, `copy-x`, `corner-up-left`, `corner-up-right`, `cpu`, `dice-3`, `dice-4`, `dice-5`, `dice-6`, `dna-off`, `dollar-sign`, `download`, `droplet-off`, `egg-off`, `external-link`, `eye`, `eye-off`, `factory`, `file`, `file-archive`, `file-axis-3d`, `file-badge`, `file-box`, `file-braces`, `file-braces-corner`, `file-chart-column`, `file-chart-column-increasing`, `file-chart-line`, `file-chart-pie`, `file-check`, `file-check-corner`, `file-clock`, `file-code`, `file-code-corner`, `file-cog`, `file-diff`, `file-digit`, `file-down`, `file-exclamation-point`, `file-headphone`, `file-heart`, `file-image`, `file-input`, `file-key`, `file-lock`, `file-minus`, `file-minus-corner`, `file-music`, `file-output`, `file-pen`, `file-play`, `file-plus`, `file-plus-corner`, `file-question-mark`, `file-scan`, `file-search`, `file-search-corner`, `file-signal`, `file-sliders`, `file-spreadsheet`, `file-symlink`, `file-terminal`, `file-text`, `file-type`, `file-type-corner`, `file-up`, `file-user`, `file-video-camera`, `file-volume`, `file-x`, `file-x-corner`, `flag-off`, `flame`, `flashlight-off`, `flask-conical`, `flask-conical-off`, `flask-round`, `flip-horizontal`, `flip-horizontal-2`, `flip-vertical`, `flip-vertical-2`, `focus`, `fold-horizontal`, `fold-vertical`, `fullscreen`, `gallery-thumbnails`, `gallery-vertical`, `git-graph`, `github`, `globe`, `graduation-cap`, `grid-2x2`, `grid-3x2`, `grid-3x3`, `handshake`, `headphone-off`, `heart`, `heart-off`, `heart-pulse`, `highlighter`, `history`, `hop-off`, `hospital`, `house-wifi`, `import`, `info`, `keyboard-music`, `keyboard-off`, `lamp`, `landmark`, `lasso`, `layers`, `lightbulb`, `lightbulb-off`, `link`, `link-2`, `linkedin`, `list`, `list-checks`, `list-todo`, `list-tree`, `loader-circle`, `locate-off`, `lock`, `lock-open`, `log-in`, `log-out`, `logs`, `mail`, `map`, `map-minus`, `map-pin`, `map-pin-check-inside`, `map-pin-minus-inside`, `map-pin-off`, `map-pin-plus-inside`, `map-pin-x-inside`, `map-plus`, `maximize-2`, `megaphone-off`, `menu`, `message-circle-dashed`, `message-circle-off`, `message-circle-question-mark`, `message-circle-warning`, `message-circle-x`, `message-square`, `message-square-code`, `message-square-diff`, `message-square-heart`, `message-square-more`, `message-square-off`, `message-square-plus`, `message-square-quote`, `message-square-reply`, `message-square-text`, `message-square-warning`, `message-square-x`, `mic-off`, `microchip`, `microscope`, `minimize-2`, `minus`, `monitor-off`, `moon`, `moon-star`, `mouse-pointer-2`, `move`, `move-horizontal`, `move-vertical`, `network`, `newspaper`, `non-binary`, `octagon-alert`, `octagon-x`, `package`, `package-check`, `package-minus`, `package-plus`, `package-search`, `package-x`, `palette`, `panel-right`, `panel-right-close`, `panel-right-open`, `panels-right-bottom`, `pen`, `pen-line`, `pen-off`, `pencil`, `pencil-line`, `pencil-off`, `pencil-ruler`, `phone`, `phone-call`, `phone-forwarded`, `phone-incoming`, `phone-missed`, `phone-outgoing`, `piggy-bank`, `pin`, `pin-off`, `play`, `plug-2`, `plus`, `pointer-off`, `power`, `power-off`, `pyramid`, `qr-code`, `radar`, `receipt`, `receipt-cent`, `receipt-euro`, `receipt-indian-rupee`, `receipt-japanese-yen`, `receipt-pound-sterling`, `receipt-russian-ruble`, `receipt-swiss-franc`, `redo-2`, `refresh-ccw`, `refresh-ccw-dot`, `rocket`, `rotate-ccw`, `rotate-ccw-key`, `route-off`, `salad`, `save`, `save-off`, `scale`, `scan`, `scan-barcode`, `scan-eye`, `scan-face`, `scan-heart`, `scan-line`, `scan-qr-code`, `scan-search`, `scan-text`, `school`, `scissors-line-dashed`, `search`, `send`, `separator-vertical`, `server-off`, `settings`, `shapes`, `shield`, `shield-alert`, `shield-ban`, `shield-check`, `shield-ellipsis`, `shield-half`, `shield-minus`, `shield-off`, `shield-plus`, `shield-question-mark`, `shield-user`, `shield-x`, `ship`, `shredder`, `siren`, `smartphone`, `soup`, `sparkle`, `sparkles`, `speaker`, `square-arrow-out-down-left`, `square-arrow-out-up-right`, `square-check`, `square-check-big`, `square-chevron-down`, `square-dashed`, `square-dashed-bottom`, `square-dashed-bottom-code`, `square-dashed-kanban`, `square-dashed-mouse-pointer`, `square-dashed-top-solid`, `square-parking-off`, `square-percent`, `square-x`, `star`, `star-half`, `sun`, `sun-moon`, `table`, `table-properties`, `tablet-smartphone`, `terminal`, `test-tube`, `text-align-end`, `text-align-start`, `text-select`, `thermometer-sun`, `ticket-check`, `ticket-percent`, `timer-off`, `touchpad-off`, `trash`, `trash-2`, `trending-down`, `trending-up`, `triangle-alert`, `tv-minimal`, `tv-minimal-play`, `umbrella-off`, `undo-2`, `unfold-horizontal`, `unfold-vertical`, `university`, `unlink`, `upload`, `user`, `user-check`, `user-minus`, `user-plus`, `user-round`, `user-x`, `users`, `utility-pole`, `video-off`, `volume-off`, `vote`, `webhook-off`, `wifi-off`, `workflow`, `wrench`, `x`, `zap`, `zap-off`.

**Pourquoi c'est une redistribution.** Le jeu d'icônes du design system est lucide : `packages/components-angular/src/Icon.ts` le dit explicitement (« the same lucide (stroke-24) path data the other frameworks wrap — the single visual source of truth »). Inliner les données plutôt que dépendre du paquet ne supprime pas l'obligation : cela la déplace du `node_modules` du consommateur vers notre propre tarball. Le port Angular ne déclare aucune dépendance lucide et n'embarque que des copies ; les ports React, Vue et Svelte dépendent du paquet lucide ET en recopient une partie.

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

Le contenu ci-dessous n'est pas une dépendance : il est **groupé dans le
`dist/` publié** (binaires et données embarqués par le build navigateur).
Nous en distribuons donc une copie, et les notices qui l'accompagnent
doivent voyager avec elle. La présence est déclarée dans
`scripts/third-party-sources.json` (ce générateur tourne aussi sur arbre
non construit) ; la garde du tarball publié vérifie que chaque famille
présente dans `dist/browser` est nommée ici.

### Svelte — groupé depuis `svelte` 5.55.7 — MIT

**Ce qui est groupé.** Le moteur de rendu de Svelte utilisé par la fenêtre modale autonome.

**Présence déclarée.** Préfixes `dist/browser/` couverts : `modal-dom.js`.

**Pourquoi c'est une redistribution.** Le module navigateur de la fenêtre modale inclut ce code pour fonctionner sans compilateur ni dépendance externe.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Svelte Contributors.

**Notice intégrale**, telle que publiée par l'amont dans `node_modules/svelte/LICENSE.md` :

> Copyright (c) 2016-2025 [Svelte Contributors](https://github.com/sveltejs/svelte/graphs/contributors)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### clsx — groupé depuis `clsx` 2.1.1 — MIT

**Ce qui est groupé.** Le traitement des classes CSS utilisé par Svelte dans la fenêtre modale autonome.

**Présence déclarée.** Préfixes `dist/browser/` couverts : `modal-dom.js`.

**Pourquoi c'est une redistribution.** Le module navigateur de la fenêtre modale inclut ce code pour fonctionner sans compilateur ni dépendance externe.

**Obligation.** La licence MIT exige la conservation de la notice de droit d’auteur et de la permission ci-dessous.

**Titulaires.** Luke Edwards.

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

## 2. Dépendances installées avec ce paquet

Aucune. Ce paquet ne déclare aucune dépendance tierce : installer ce paquet
n'installe aucun code tiers de notre fait.
