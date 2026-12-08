# Missing targets — content specification (lot RD-03, spec part)

Status: PROPOSED, 07/12/2026. Revised 08/12/2026 (F-15, F-16, §12). Not validated by the owner. Applies `../REFERENTIEL.md` v1 (§3, §4, §6).
Companions: `../recipe/RECIPE.md` (how a plate is drawn), `DT-questions.md` (owner decision dossier content).

Scope: T-M1, T-M2, T-M3, T-M4, T-M8, T-M9, T-M10, then T-M5, T-M6. Not in this lot: T-M7 (not planned), T-M11 (see §13).

## 1. Plate inventory

19 plates. Files are written to `missing-targets/plates/` and stay there until the owner validates them. After validation they are copied byte-identical to `targets/` and added to `targets.manifest.json`.

| Target | Family | File (`.png`) | Painted size | Theme | Class, scale |
|---|---|---|---|---|---|
| T-M1 | A-01 | `a01-large-statuts` | 1440×810 | light | r7, 0.62 |
| T-M1 | A-01 | `a01-large-statuts-sombre` | 1440×810 | dark | r7, 0.62 |
| T-M2 | M-08 | `archimate-couches` | 1440×810 | light | r7, 0.62 |
| T-M2 | M-08 | `archimate-couches-sombre` | 1440×810 | dark | r7, 0.62 |
| T-M2 | M-08 | `archimate-couches-etroit` | 372×860 | light | r7, 0.315 |
| T-M3 | M-09 | `archimate-exposition` | 1440×810 | light | r7, 0.62 |
| T-M3 | M-09 | `archimate-exposition-sombre` | 1440×810 | dark | r7, 0.62 |
| T-M3 | M-09 | `archimate-exposition-etroit` | 372×598 | light | r7, 0.315 |
| T-M4 | M-10 | `archimate-trajectoire` | 1440×810 | light | r7, 0.50 |
| T-M4 | M-10 | `archimate-trajectoire-sombre` | 1440×810 | dark | r7, 0.50 |
| T-M4 | M-10 | `archimate-trajectoire-etroit` | 372×875 | light | r7, 0.315 |
| T-M8 | M-11 | `archimate-relations` | 720×1156 | light | specimen, 1 |
| T-M8 | M-11 | `archimate-relations-sombre` | 720×1156 | dark | specimen, 1 |
| T-M9 | M-12 | `archimate-imbrication` | 720×1286 | light | r7, 0.62 |
| T-M9 | M-12 | `archimate-imbrication-sombre` | 720×1286 | dark | r7, 0.62 |
| T-M10 | B-07 | `bpmn-complet` | 720×492 | light | compact, 1 |
| T-M10 | B-07 | `bpmn-complet-sombre` | 720×492 | dark | compact, 1 |
| T-M5 | C-04 | `cascade-valeurs` | 720×380 | light | chart, 1 |
| T-M6 | C-05 | `sankey` | 720×380 | light | chart, 1 |

Narrow dark plates and chart dark plates are not required: the existing targets have none, and X-T1 is checked on the live render.

## 2. Rules common to every plate

- **Content.** Only the neutral « atelier de prêt » model below. French labels. No client name, no real repository, no person name. All names in this file are invented.
- **Units.** r7 plates are specified in world units; the plate applies one transform `translate(tx ty) scale(s)`. World origin = top-left of the content box. `x [a,b]` means from a to b. A card position is its top-left corner. Other plates are specified in painted px.
- **Strokes (S-1), r7.** Border 2, link 3.5, in world units. No emphasis link on any plate.
- **Links.** Orthogonal, elbow radius 16, track gap ≥ 24. A link is given as `source.side → target.side` (`N S E W` = middle of that side; `@d` = offset d along the side) plus optional via-tracks. The recipe derives the polyline; nothing else is free.
- **Labels (L-1…L-6), r7.** Pill centred on its own path, text 18, height 30. Pill position = middle of the named segment unless a centre is given. ≥ 4 painted px to any node, pill, foreign edge and head base. Every pill in this file was checked against those four clearances with the recipe's width estimator.
- **Text.** Line breaks are authored here (`/` marks a break). The builder never wraps, shortens or rewords (D-6, X-T2). A text that leaves its slot is a stop condition, not something to fix by hand.
- **Colour.** Token roles only (RECIPE §2). Hex values quoted here are the light-theme resolution on 07/12 and are indicative.
- **Legend (G-1, G-2, G-4).** One legend, top-right corner of the content box, drawn open. Entries only for what is present.
- **Heading.** One plain line above the content box (RECIPE §4). It is not part of the figure.
- **« cible proposée, non validée ».** Carried by the directory and by the dossier caption. Never painted in the plate, so a validated plate keeps its bytes.

### 2.1 The « atelier de prêt » model

A tool-lending workshop. Members borrow tools. An agent holds the counter. A register application keeps reservations, the loan journal and the tool catalogue. New: a self-service pickup terminal and due-date reminders. Third parties: an identity directory and a mail service.

## 3. T-M1 — A-01 wide architecture with statuses

Files `a01-large-statuts(.png|-sombre.png)`, 1440×810, s = 0.62, content box 2256×1154, tx = 20.64, ty = 65.26.

### 3.1 Card: compact card with origin, 352×198

The v2 card (352×154) cannot hold a description and an origin footer together (§12, F-1). The target card keeps the v2 width and metrics and adds the footer block: height 198.

| Part | Geometry (card-local, world units) | Type |
|---|---|---|
| Frame | 352×198, radius 0, border 2 | per status (§3.3) |
| Accent bar | x [0,6], full height | status border colour |
| Icon | 52×52 at (12, 8), line glyph | status border colour |
| Kicker | x 68, baseline 30, slot width 276 | 22 / 400, uppercase, 0.04em |
| Badge | right edge at x 342, box y [10,34], height 24, inline padding 8 | 18 / 700, uppercase, 0.04em |
| Title | x 68, baseline 68.59, one line | 32 / 700 |
| Description | x 10, baselines 106.19 and 137.38, slot width 334, ≤ 2 lines | 24 / 400 |
| Rule | y 150.56, x [16,342], height 1 | rule colour |
| Origin | x 12, baseline 177.56, slot width 332, one line | 24 / 700 |

The origin reads `dépôt › paquet › symbole`, truncated from the right to the granularity that applies (D-3; default = repository).

### 3.2 Zones and cards

Zone header: kicker « ZONE » baseline 38, title baseline 76.59 (32 / 700), subtitle baseline 114.19 (24 / 400), rule at y 127.5, children from +144, insets 16, border 1.5, no fold toggle. Fill: level 0 = zone surface 1, level 1 = zone surface 2.

| Zone | Level | Box | Subtitle |
|---|---|---|---|
| Atelier de prêt | 0 | x [0,1632], y [0,1154] | Composants gérés par nos dépôts |
| Accueil | 1 | x [16,400], y [144,820] | Ce que voit l’emprunteur |
| Registre | 1 | x [640,1616], y [144,1138] | Ce que tient l’atelier |
| Services tiers | 0 | x [1872,2256], y [462,1138] | Ce que l’atelier ne gère pas |

| Card | Position | Kicker | Title | Description | Status | Origin | Glyph |
|---|---|---|---|---|---|---|---|
| guichet | (32, 288) | PORTAIL | Guichet | Reçoit la demande de prêt | existing | `guichet-web` | frontend |
| borne | (32, 606) | PORTAIL | Borne | Délivre l’outil réservé | new | `guichet-web › borne` | frontend |
| reservation | (656, 288) | MODULE | Réservation | Inscrit la réservation | existing | `registre › prêt › créer` | backend |
| adhesion | (1248, 288) | MODULE | Adhésion | Vérifie que l’emprunteur / est adhérent | existing | `registre › adhésion` | backend |
| journal | (656, 606) | STOCKAGE | Journal | Conserve les prêts | existing | `registre › journal` | database |
| catalogue | (1248, 606) | STOCKAGE | Catalogue | Tient la liste des outils | existing | `registre › catalogue` | database |
| rappel | (656, 924) | MODULE | Rappel | Prévient avant / l’échéance | new | `registre › rappel` | backend |
| annuaire | (1888, 606) | SERVICE | Annuaire | Confirme l’identité / de l’emprunteur | third-party | `fédération › annuaire` | cloud |
| messagerie | (1888, 924) | SERVICE | Messagerie | Envoie le rappel / à l’emprunteur | third-party | `hébergeur › courriel` | cloud |

Nine cards: 5 existing, 2 new, 2 third-party. Three origin granularities appear (1, 2 and 3 levels). All cards have the same width (D-5).

### 3.3 Statuses (K-1…K-5)

| Status | Fill | Border | Badge |
|---|---|---|---|
| existing | card surface | card border, solid 2 | none |
| new | status-new fill | status-new accent, dashed `4 5`, 2 | « NOUVEAU » |
| third-party | status-third fill | status-third border, solid 2 | « TIERS » |

Badge: box filled with the card fill, border 2 in the status border colour, word in the card text colour. The word is not painted in the accent: accent on tint measures 4.2:1 in dark, under the 4.5:1 of K-5.

### 3.4 Links (all data flows, solid, filled head, labelled — R5, ARCH-5)

| Id | Route | Label |
|---|---|---|
| a | guichet.E → reservation.W | demande de prêt |
| b | reservation.E → adhesion.W | emprunteur |
| c | adhesion.E → annuaire.W, via track x 1744; pill on the vertical segment | identité à vérifier |
| d | reservation.S → journal.N | réservation |
| e | journal.W → borne.E | code de retrait |
| f | journal.E → catalogue.W | état de l’outil |
| g | journal.S → rappel.N | échéances |
| h | rappel.E → messagerie.W | rappel d’échéance |

One elbowed link (c). No crossing. Link h crosses the empty cell under « Catalogue » and three zone borders.

### 3.5 Legend

x [2016,2256], y [0,191]. Title « Légende ». Three entries, each a 56×28 mini-card in the status paint: « Existant », « Nouveau », « Tiers ». No link-style entry (one style present).

### 3.6 Acceptance

1. `ARCH-1`…`ARCH-6` hold on the plate; every card shows kicker, title, description and origin.
2. Painted card = 218.2×122.8 px; painted link stroke 2.17 px; head 9.2×7.7 px.
3. Frame 16:9; content box ratio 1.95 (between 4:3 and 21:9); content fills 97 % of the width; no row of ≥ 4 cards, no single column of ≥ 2.
4. The three statuses differ by fill, border style, badge word and legend entry. Read in greyscale, « Nouveau » and « Tiers » are still told apart (dash, badge).
5. Eight links, eight pills, each pill on its own path; none touches a zone border label, a card or a head.
6. Light and dark plates have identical geometry; only token values differ.

## 4. ArchiMate plates — shared notation (T-M2, T-M3, T-M4, T-M9)

- **Element = full card 460×200** (AM-2 D1/D10), drawn as the silhouette of its concept. No accent bar: the 2-unit outline follows the silhouette in the layer border colour, fill = layer fill (§12, F-6).
- **Anatomy.** Icon 70×70 at (16, 8): the 16-unit standard mark scaled 4.375, stroke 1.25 mark units, layer icon colour, upper-left. Kicker = concept name in French, uppercase, x 92, baseline 30, 22 / 400. Title = element name, x 92, baseline 68.59, 32 / 700, ≤ 2 lines (second baseline 110.19). Description x 14, 24 / 400, ≤ 2 lines, first baseline 106.19 (147.78 after a two-line title), pitch 31.19. Text in the layer text colour.
- **Silhouette insets.** Top band (data object): all content +16 in y. 3-D box (node): content +10 in y, slots 10 narrower. Other silhouettes: no change.
- **Silhouette and icon** are read from the design-system tables, never typed (RECIPE §7). Cross-check for the concepts used:

| Concept (French kicker) | Silhouette | Layer |
|---|---|---|
| Acteur métier, Rôle métier | square rectangle | business |
| Processus métier | rounded rectangle 14 | business |
| Service applicatif | rounded rectangle 18 | application |
| Composant applicatif, Interface applicative | square rectangle | application |
| Fonction applicative, Processus applicatif | rounded rectangle 14 | application |
| Objet de données | top band 16 | application |
| Service technologique | rounded rectangle 18 | technology |
| Nœud | 3-D box, depth 10 | technology |
| Artéfact | dog-ear 16 | technology |
| Facteur de motivation, Objectif, Exigence | chamfered 10 | motivation |
| Capacité | rounded rectangle 14 | strategy |
| Lot de travaux | rounded rectangle 14 | implementation |
| Livrable | wave bottom | implementation |
| Plateau | square rectangle | implementation |
| Écart | wave bottom, dashed `6 4` | implementation |
| Jonction | circle Ø 20; « ou » = hollow, « et » = filled | — |

- **Relations.** Line and ends per the M-00 table; ends in stroke units (RECIPE §6). A hollow end is filled with the surface under it. Dashed = `8 6`, dotted = `2 5`.
- **Verb pills.** Optional in ArchiMate; where this file gives one it is mandatory on the plate. Junction legs and plain associations carry none.
- **Layer band.** An ArchiMate grouping: dashed `8 5` frame, border 2, grouping fill. Header in a tab at the top-left corner, tab height 128, tab width = widest header line + 32, tab fill = grouping tab fill. Tab lines: kicker « COUCHE » baseline 34, title baseline 72 (32 / 700), subtitle baseline 108 (24 / 400), all at x 16. No header rule. Cards start at +144, insets 16. No fold toggle on a static plate.
- **Legend.** Width 316 (T-M3: 400; T-M4: 380), padding 16. Title « Légende ». Sections in this order: « Couches », « Relations », « Jonctions ». Layer entry = 56×28 swatch in the layer fill and border. Relation entry = 56-unit line specimen with its ends. Entry pitch 40, text 24.
- **Legend fit rule, wide plates (F-15).** Width ≥ widest entry label in true metrics (24 / 400) + 116. 116 = 100 from the legend's left edge to the label start, as RECIPE §5 paints it, + 16 right padding. The legend's right edge stays on the right edge of the content box; a legend wider than 316 grows westward. A legend that breaks the rule is a stop condition. The narrow legend (below) is not concerned: its box is 676 wide and its columns are sized from their content.
- **Legend height rule, wide and narrow plates (F-16).** Frame height ≥ last entry baseline + 22. 22 = 6 from the baseline to the bottom of the 28-high swatch + 16 bottom padding. Vertical layout, measured from the frame's top edge: legend title baseline 38; first section title baseline 86; entry baselines 40 apart, the first one 40 below its section title (40 below the legend title when the section has no title); next section title baseline 60 below the last entry baseline of the section above. An entry occupies y [baseline − 22, baseline + 6]. Wide, N entries in k titled sections: last baseline = 26 + 40 N + 60 k. Narrow, sections side by side, every section title baseline 74: last baseline = 74 + 40 × the entry count of the longest section. A frame that breaks the rule is a stop condition: the entries are never dropped and never re-pitched. The seven legends of this file against the rule:

| Legend | Entries per section | Last entry baseline | Height needed | Frame height |
|---|---|---|---|---|
| T-M1 wide (§3.5) | 3, no section title | 158 | 180 | 191 |
| T-M2 wide (§5.2) | 3 + 5 | 466 | 488 | 494 |
| T-M3 wide (§6.2) | 2 + 7 | 506 | 528 | 534 |
| T-M4 wide (§7.2) | 3 + 4 + 2 | 566 | 588 | 606 |
| T-M2 narrow (§5.3) | 3, 5 | 274 | 296 | 300 |
| T-M3 narrow (§6.3) | 2, 7 | 354 | 376 | 380 |
| T-M4 narrow (§7.3) | 3, 4, 2 | 234 | 256 | 348 |

- **Narrow grid (372 wide).** s = 0.315, tx = 8.34, ty = 44. World width 1128. Two columns: c1 = x 16, c2 = x 652 (gap 176, centres 246 and 882). Bands and containers span x [0,1128] and stack vertically, 96 apart. Legend x [452,1128], sections side by side. Painted element = 144.9×63 px; painted label text 5.7 px (r7 is exempt from the 11 px floor, P-7; the size is reported).

## 5. T-M2 — M-08 layered view « Qui sert qui »

### 5.1 Content

| Id | Concept | Name | Description |
|---|---|---|---|
| agent | Rôle métier | Agent de prêt | Tient le guichet de l’atelier |
| reserver | Processus métier | Réserver l’outil | Bloque un outil pour une date |
| retirer | Processus métier | Retirer l’outil | Remet l’outil à l’emprunteur |
| service | Service applicatif | Réservation d’outils | Reçoit et confirme / les réservations |
| registre | Composant applicatif | Registre | Tient les prêts de l’atelier |
| journal | Objet de données | Journal des prêts | Une ligne par prêt |
| hebergement | Service technologique | Hébergement | Fait tourner le registre |
| serveur | Nœud | Serveur de l’atelier | Machine installée à l’atelier |
| programme | Artéfact | Programme du / registre | Fichier installé sur le serveur |

Bands: « Métier » / « Qui agit »; « Application » / « Ce qui outille »; « Technologie » / « Ce qui héberge ».

| Id | Relation | From → to | Pill |
|---|---|---|---|
| r1 | Assignment | agent → reserver | exécute |
| r2 | Triggering | reserver → retirer | déclenche |
| r3 | Serving | service → reserver | sert |
| r4 | Realization | registre → service | réalise |
| r5 | Access, write | registre → journal | écrit |
| r6 | Serving | hebergement → registre | sert |
| r7 | Realization | serveur → hebergement | réalise |
| r8 | Assignment | serveur → programme | héberge |

Legend: Couches « Métier », « Application », « Technologie »; Relations « Affectation », « Déclenchement », « Service rendu », « Réalisation », « Accès en écriture ».

### 5.2 Wide geometry (content box 2256×1144, tx 20.64, ty 68.36)

Bands x [0,1908]: y [0,360], [392,752], [784,1144]. Legend x [1940,2256], y [0,494] (§4 height rule, F-16). Card columns x 40, 724, 1408; card rows y 144, 536, 928.

| Row | Column 1 | Column 2 | Column 3 |
|---|---|---|---|
| Métier | agent | reserver | retirer |
| Application | service | registre | journal |
| Technologie | hebergement | serveur | programme |

Routes: r1 agent.E → reserver.W; r2 reserver.E → retirer.W; r3 service.N → reserver.S via track y 464, pill on the horizontal segment; r4 registre.W → service.E; r5 registre.E → journal.W; r6 hebergement.N → registre.S via track y 856, pill on the horizontal segment; r7 serveur.W → hebergement.E; r8 serveur.E → programme.W.

### 5.3 Narrow geometry (world 1128×2564, plate 372×860)

Legend y [0,300]. Bands at y0 = 332, 1108, 1884, each 680 high. In each band: first row y0+144 holds one card in c1; second row y0+464 holds two cards.

| Band | Row 1, c1 | Row 2, c1 | Row 2, c2 |
|---|---|---|---|
| Métier | agent | reserver | retirer |
| Application | service | registre | journal |
| Technologie | hebergement | serveur | programme |

Routes: r1 agent.S → reserver.N; r2 reserver.E → retirer.W; r3 service.N → reserver.S, pill centred in the inter-band gap (y 1060); r4 registre.N → service.S; r5 registre.E → journal.W; r6 hebergement.N → registre.S, pill at y 1836; r7 serveur.N → hebergement.S; r8 serveur.E → programme.W. All straight.

### 5.4 Acceptance

1. `AM-1`…`AM-3`, `AM-5`…`AM-8` hold. Three layers, top to bottom in the canonical order business, application, technology.
2. Five relation kinds, each with the line and ends of the table: assignment (dot + filled arrow), triggering (filled arrow), serving (open arrow), realization (dashed, hollow triangle), access write (dotted, small open arrow at the data object).
3. Wide: two elbowed links only (r3, r6), zero crossings, no link crosses a tab.
4. Narrow: two elements per row where a band holds two, equal widths (P-3, P-4); zero elbows.
5. Wide and narrow carry the same nine elements, eight relations and eight pills.

## 6. T-M3 — M-09 exposure view « Ce qui est exposé, à qui »

### 6.1 Content

| Id | Concept | Name | Description |
|---|---|---|---|
| emprunteur | Acteur métier | Emprunteur | Adhérent qui emprunte / un outil |
| agent | Rôle métier | Agent de prêt | Tient le guichet de l’atelier |
| guichet | Interface applicative | Guichet en ligne | Page ouverte aux adhérents |
| service | Service applicatif | Réservation d’outils | Reçoit et confirme / les réservations |
| registre | Composant applicatif (container) | Registre | Tient les prêts de l’atelier |
| modresa | Composant applicatif (nested) | Réservation | Inscrit la réservation |
| modretour | Composant applicatif (nested) | Retour | Enregistre le retour / de l’outil |
| catalogue | Objet de données | Catalogue des outils | Un article par outil |
| journal | Objet de données | Journal des prêts | Une ligne par prêt |

| Id | Relation | From → to | Pill |
|---|---|---|---|
| x1 | Serving | guichet → emprunteur | sert |
| x2 | Serving | service → agent | sert |
| x3 | Assignment | guichet → service | expose |
| x4 | Realization | registre → service | réalise |
| x5 | Access, read | modresa → catalogue (small open arrow at modresa, no end at catalogue) | lit |
| x6 | Access, write | modretour → journal | écrit |
| x7 | Flow | modresa → modretour | prêt |
| — | Composition ×2 | registre ⊃ modresa, modretour | nested, no edge |

Container: the card of « Registre » enlarged; its header (icon, kicker, title, one description line) fills the top 144; nested cards keep 460×200 and the same layer fill, separated by their own border.

Legend: Couches « Métier », « Application »; Relations « Service rendu », « Affectation », « Réalisation », « Accès en lecture », « Accès en écriture », « Flux », « Composition (emboîtée) ». The last entry is a mini container holding a mini card. Its text is painted in full, unchanged, on the wide and narrow plates: the wide legend is 400 wide to hold it (§4 fit rule, F-15).

### 6.2 Wide geometry (content box 2256×1000, tx 20.64, ty 113)

| Element | Box or position |
|---|---|
| emprunteur | (0, 0) |
| agent | (898, 0) |
| guichet | (0, 320) |
| service | (898, 320) |
| registre | x [552,1704], y [640,1000] |
| modresa, modretour | (568, 784), (1228, 784) |
| catalogue | (0, 784) |
| journal | (1796, 784) |
| legend | x [1856,2256], y [0,534] |

Legend (F-15, F-16): 400 wide, 534 high, right edge on the content box. Its west edge is 498 units east of « Agent de prêt » and « Réservation d’outils » (right edge x 1358) and its bottom edge is 250 above « Journal des prêts » (top y 784). No element and no link lies in x [1856,2256], y [0,534]. The content box and every other position are unchanged.

Routes, all straight: x1 guichet.N → emprunteur.S; x2 service.N → agent.S; x3 guichet.E → service.W; x4 registre.N → service.S; x5 modresa.W → catalogue.E; x6 modretour.E → journal.W; x7 modresa.E → modretour.W. Reading: consumers on top, exposed channel and service in the middle, provider and data at the bottom; data to the west and east.

### 6.3 Narrow geometry (world 1128×1732, plate 372×598)

Legend y [0,380]. Row 1 y 412: emprunteur (c1), agent (c2). Row 2 y 732: guichet (c1), service (c2). Container x [0,1128], y [1052,1412]; nested cards at y 1196 in c1 and c2. Row 4 y 1532: catalogue (c1), journal (c2).

Routes, all straight: x1, x2, x3 as wide; x4 leaves the container top edge at x 882 → service.S; x5 modresa.S → catalogue.N and x6 modretour.S → journal.N, pills centred at y 1472 (outside the container); x7 as wide.

### 6.4 Acceptance

1. `AM-1`…`AM-8` hold; `AM-4`: both compositions are nested and no composition edge is drawn.
2. Read access shows the small open arrow at the reader end only; write access shows it at the data end only.
3. Every link is straight; zero crossings; links x5 and x6 cross exactly one container border.
4. Narrow: P-3, P-4, P-5 hold; the container is as wide as the view and contains its two members side by side.
5. Wide and narrow carry the same nine elements, seven edges, two nestings and seven pills.
6. Wide: the legend is x [1856,2256], y [0,534]; « Composition (emboîtée) » is painted in full, with ≥ 16 units between its last glyph and the legend's right edge and ≥ 16 between its swatch and the legend's bottom edge; the legend touches no element and no link.

## 7. T-M4 — M-10 « De la motivation à la migration »

### 7.1 Content

| Id | Concept | Name | Description |
|---|---|---|---|
| facteur | Facteur de motivation | Attente au guichet | Les emprunteurs attendent / à l’ouverture |
| objectif | Objectif | Réduire le délai | Retirer un outil / en moins de cinq minutes |
| exigence | Exigence | Retrait hors / horaires | Retirer un outil réservé / quand le guichet est fermé |
| cap1 | Capacité | Retrait en / libre-service | Retirer sans agent |
| cap2 | Capacité | Guichet du soir | Ouvrir le guichet en soirée |
| lot1 | Lot de travaux | Poser les casiers | Installer les casiers de retrait |
| lot2 | Lot de travaux | Former les agents | Apprendre aux agents / à gérer les casiers |
| livrable | Livrable | Casier opérationnel | Casier posé, relié au registre |
| plateau1 | Plateau | Atelier actuel | Retrait au guichet seulement |
| plateau2 | Plateau | Atelier équipé | Atelier doté de casiers |
| ecart | Écart | Casiers manquants | Ce qui sépare / les deux états de l’atelier |
| jor | Jonction « ou » | — | — |
| jand | Jonction « et » | — | — |

Bands: « Motivation » / « Pourquoi changer »; « Stratégie » / « Ce qu’il faut savoir faire »; « Mise en œuvre » / « Comment y arriver ».

| Id | Relation | From → to | Pill |
|---|---|---|---|
| m1 | Influence | facteur → objectif | ++ |
| m2 | Realization | exigence → objectif | réalise |
| s1, s2 | Realization (legs) | cap1 → jor, cap2 → jor | none |
| s3 | Realization | jor → exigence | réalise |
| i1, i2 | Realization (legs) | lot1 → jand, lot2 → jand | none |
| i3 | Realization (leg) | jand → livrable | none |
| i4 | Realization | livrable → cap1 | réalise |
| i5 | Realization | livrable → plateau2 | réalise |
| i6 | Association | ecart — plateau2 | none |
| i7 | Triggering | plateau1 → plateau2 | précède |
| i8 | Association | ecart — plateau1 | none |

The influence strength « ++ » is the pill of m1. Each junction leg carries the ends of its relation.

Legend: Couches « Motivation », « Stratégie », « Mise en œuvre »; Relations « Influence », « Réalisation », « Déclenchement », « Association »; Jonctions « ou », « et ».

### 7.2 Wide geometry (s 0.50, content box 2840×1496, tx 10, ty 49)

Bands x [0,2412]: y [0,360], [408,768], [816,1496]. Legend x [2460,2840], y [0,606]. Columns x 16, 656, 1296, 1936.

Legend (F-16): 380 wide, 606 high, one column, the nine entries of §7.1 at the §4 layout and pitch. It stands in the free column east of the bands (band right edge x 2412, 48 apart) and grows downward only. No element and no link lies in x [2460,2840]. The content box, the bands, every position and every route are unchanged.

| Element | Position | Element | Position |
|---|---|---|---|
| facteur | (16, 144) | lot1 | (16, 960) |
| objectif | (656, 144) | jand | centre (566, 1060) |
| exigence | (1296, 144) | livrable | (656, 960) |
| cap1 | (656, 552) | plateau2 | (1296, 960) |
| jor | centre (1526, 652) | ecart | (1936, 960) |
| cap2 | (1936, 552) | lot2 | (16, 1280) |
| | | plateau1 | (1296, 1280) |

Routes: m1 facteur.E → objectif.W; m2 exigence.W → objectif.E; s1 cap1.E → jor.W; s2 cap2.W → jor.E; s3 jor.N → exigence.S; i1 lot1.E → jand.W; i2 lot2.E → jand.S (one elbow at x 566); i3 jand.E → livrable.W; i4 livrable.N → cap1.S; i5 livrable.E → plateau2.W; i6 ecart.W → plateau2.E; i7 plateau1.N → plateau2.S; i8 ecart.S → plateau1.E (one elbow at x 2166).

### 7.3 Narrow geometry (world 1128×2612, plate 372×875)

Legend y [0,348]. Bands: Motivation y0 380 (680 high); Stratégie y0 1156 (360 high); Mise en œuvre y0 1612 (1000 high).

| Band | Row | c1 | c2 |
|---|---|---|---|
| Motivation | y0+144 | facteur | objectif |
| Motivation | y0+464 | — | exigence |
| Stratégie | y0+144 | cap2 | cap1 |
| Mise en œuvre | y0+144 | plateau2 | livrable |
| Mise en œuvre | y0+464 | plateau1 | lot1 |
| Mise en œuvre | y0+784 | ecart | lot2 |

Junctions: jor centre (564, 1400); jand centre (882, 2016).

Routes: m1 facteur.E → objectif.W; m2 exigence.N → objectif.S; s1 cap1.W → jor.E; s2 cap2.E → jor.W; s3 jor.N → exigence.S via track y 1108, pill on the horizontal segment; i1 lot1.N → jand.S; i2 lot2.W → jand.W via track x 588; i3 jand.N → livrable.S; i4 livrable.N → cap1.S, pill at y 1564; i5 livrable.W → plateau2.E; i6 ecart.N → plateau1.S; i7 plateau1.N → plateau2.S; i8 ecart.E → plateau2.E@+60 via track x 540.

### 7.4 Acceptance

1. `AM-1`…`AM-3`, `AM-5`…`AM-8` hold. Bands in the canonical order motivation, strategy, implementation.
2. `AM-8`: both junctions are Ø 20 circles, never cards; « ou » hollow, « et » filled; no text on a junction.
3. Influence is dashed with an open arrow and « ++ » on the line; the gap is a dashed wave outline; the two associations have no end.
4. Wide: 16:9 frame, content ratio 1.90, four columns over two rows in the implementation band (W-3 holds: no single row of ≥ 4 for the figure as a whole), two elbows, zero crossings.
5. Narrow: P-3, P-4 hold; tracks x 540 and x 588 are 48 apart and ≥ 64 from any element.
6. Wide and narrow carry the same eleven elements, two junctions, thirteen edges and six pills.
7. Wide: the legend is x [2460,2840], y [0,606]; its nine entries are painted in full, the last one (« et ») with ≥ 16 units between its swatch and the legend's bottom edge; the legend touches no element and no link.

## 8. T-M8 — M-11 relation coverage plate

Files `archimate-relations(.png|-sombre.png)`, 720×1156, scale 1: link stroke 3.5 px, element border 2 px, ends at their true r7 size.

Layout: heading; 15 rows, row i top = 64 + 72·i. In a row: caption baseline top+12; source stub x [16,248], y [top+18, top+66]; target stub x [472,704]; link from x 248 to x 472 at y top+42; pill centred at x 360.

Stub = M-01…M-07 element grammar at 232×48: concept silhouette with halved constants (radius 7 or 9, band 8), layer fill, 2 px border, 16 px mark at (8, 6), kind 11 px at x 30 baseline 17, name 13 px / 700 at x 8 baseline 37 (top-band stub: +6 in y). Pill: text 13 px, height 22 (compact pill, L-5).

Caption = relation name in 13 px / 700, then « · » and the line family and ends with their size in strokes, 12 px secondary.

| # | Relation (caption) | Line | Source end | Target end | Source stub | Target stub | Pill |
|---|---|---|---|---|---|---|---|
| 1 | Composition | solid | filled diamond | none | Composant applicatif « Registre » | Composant applicatif « Réservation » | comprend |
| 2 | Agrégation | solid | hollow diamond | none | Composant applicatif « Registre » | Composant applicatif « Catalogue » | regroupe |
| 3 | Affectation | solid | filled dot | filled arrow | Acteur métier « Bénévole » | Rôle métier « Agent de prêt » | tient |
| 4 | Réalisation | dashed | none | hollow triangle | Composant applicatif « Registre » | Service applicatif « Réservation d’outils » | réalise |
| 5 | Service rendu | solid | none | open arrow | Service applicatif « Réservation d’outils » | Processus métier « Réserver l’outil » | sert |
| 6 | Accès, mode non précisé | dotted | none | none | Processus applicatif « Enregistrer le prêt » | Objet de données « Journal des prêts » | accède à |
| 7 | Accès en lecture | dotted | small open arrow | none | same | same | lit |
| 8 | Accès en écriture | dotted | none | small open arrow | same | same | écrit |
| 9 | Accès en lecture et écriture | dotted | small open arrow | small open arrow | same | same | lit et écrit |
| 10 | Influence | dashed | none | open arrow | Composant applicatif « Registre » | Regroupement « Atelier de prêt » | ++ |
| 11 | Déclenchement | solid | none | filled arrow | Processus métier « Réserver l’outil » | Processus métier « Retirer l’outil » | déclenche |
| 12 | Flux | dashed | none | filled arrow | Processus applicatif « Enregistrer le prêt » | Processus applicatif « Préparer le rappel » | transmet |
| 13 | Spécialisation | solid | none | hollow triangle | Composant applicatif « Registre mobile » | Composant applicatif « Registre » | est une sorte de |
| 14 | Association | solid | none | none | Composant applicatif « Registre » | Composant applicatif « Catalogue » | est lié à |
| 15 | Association dirigée | solid | none | half-open arrow | Composant applicatif « Registre » | Composant applicatif « Catalogue » | renvoie à |

End sizes in strokes (length × width): filled arrow 4.2 × 3.5; open arrow 3.7 × 3.7; small open arrow 2.9 × 2.9; half-open arrow 3.7 × 1.85; hollow triangle 4.3 × 4.3; diamonds 4.6 × 2.9; dot 2.6. Outline of an open or hollow end = 0.6 stroke.

Acceptance:
1. `AM-1`, `AM-2`: the eleven relations and the four access modes each match line and ends above; measured end sizes are within ±0.5 px of strokes × 3.5.
2. Three line families are told apart at a glance: solid, dashed `8 6`, dotted `2 5`.
3. Hollow triangle and hollow diamond show the page surface inside, in light and in dark.
4. Each pill sits on its line, ≥ 4 px from both ends; no text under 11 px.
5. The nine end words of the profile are all present: `arrow`, `none`, `arrow-open`, `arrow-open-sm`, `arrow-half-open`, `triangle-hollow`, `diamond-filled`, `diamond-hollow`, `dot-filled`.

## 9. T-M9 — M-12 nesting plate

Files `archimate-imbrication(.png|-sombre.png)`, 720×1286, s = 0.62, tx = 12.8. Two panels drawn from one model. No legend (G-3), no verb pill.

Model: « Registre » is composed of « Module de réservation » (plain composition) and « Journal des prêts » (composition authored with `display: "edge"`); it aggregates « Catalogue des outils »; it is assigned to the function « Inscrire le prêt ».

| Id | Concept | Name | Description |
|---|---|---|---|
| registre | Composant applicatif | Registre | Tient les prêts de l’atelier |
| module | Composant applicatif | Module de / réservation | Inscrit la réservation |
| journal | Composant applicatif | Journal des prêts | Une ligne par prêt |
| catalogue | Composant applicatif | Catalogue des outils | Un article par outil |
| fonction | Fonction applicative | Inscrire le prêt | Crée la ligne de prêt |

**Panel A « En liens »** — title baseline y 66 px (13 px / 700), note « Les quatre relations, toutes dessinées en liens. » 12 px secondary on the same line; world origin at ty 80; world 1120×840.

Positions: fonction (0, 0); registre (0, 320); catalogue (0, 640); module (660, 160); journal (660, 480).
Routes: registre.E@−40 → module.W via track x 560 (filled diamond at registre); registre.E@+40 → journal.W via track x 560 (filled diamond at registre); registre.N → fonction.S (dot at registre, filled arrow at fonction); registre.S → catalogue.N (hollow diamond at registre).

**Panel B « Emboîté »** — title baseline y 636 px, note « La composition simple s’emboîte ; les autres relations restent des liens. »; world origin at ty 650; world 1120×1000.

Positions: fonction (16, 0); registre container x [0,492], y [320,680] with module nested at (16, 464); catalogue (16, 800); journal (660, 400).
Routes: registre.E → journal.W (filled diamond at the container: composition forced to an edge); registre.N → fonction.S (dot + filled arrow); registre.S → catalogue.N (hollow diamond). No edge between registre and module.

Acceptance:
1. `AM-4`: panel B shows the same five elements as panel A; exactly one relation changed from edge to nesting.
2. Only the plain composition nests (AM-2 AN-L15). The forced composition keeps its filled diamond. Aggregation and assignment stay edges with their ends.
3. Member and container use the same layer fill; the member is separated by its own 2-unit border and a 16-unit inset.
4. The folded state is not a third panel: it is specified by `appels-atelier.png` and by `AM-4` (a folded container keeps the endpoints of its three edges).
5. Diamonds and dot are at the « Registre » end in both panels.

## 10. T-M10 — B-07 BPMN with gateways, two lanes and message flows

Files `bpmn-complet(.png|-sombre.png)`, 720×492, painted px. Neutral skin from tokens (BP-4). Strokes: shape 1.5, sequence flow 1.5 with filled head 7×6.4, end event 3.

| Element | BPMN symbol | Geometry | Text |
|---|---|---|---|
| Pool « Emprunteur » | collapsed pool | x [16,704], y [64,104] | centred, 13 px / 700 |
| Pool « Atelier de prêt » | pool, rotated header | x [16,704], y [172,452]; header x [16,44] | 12 px / 700 |
| Lane « Agent de prêt » | lane, rotated header | y [172,312]; header x [44,72]; centre line y 242 | 12 px |
| Lane « Registre » | lane, rotated header | y [312,452]; centre line y 382 | 12 px |
| Start | thin circle r 15 | centre (100, 242) | caption « Début » under, 11 px |
| T1 | task 104×56, radius 10 | centre (190, 242) | Saisir / la demande |
| T2 | task | centre (190, 382) | Vérifier l’outil |
| G1 | exclusive gateway 36×36, `X` | centre (290, 382) | « Outil disponible ? » under, baseline y 424, 11 px |
| T3 | task | centre (392, 382) | Réserver / l’outil |
| T4 | task | centre (392, 242) | Proposer une / autre date |
| G2 | exclusive gateway, `X` (merge) | centre (490, 242) | none |
| T5 | task | centre (584, 242) | Informer / l’emprunteur |
| End | thick circle r 15 | centre (674, 242) | caption « Fin » under, 11 px |

Task text 12 px, centred, authored breaks.

| Flow | Kind | Route | Label |
|---|---|---|---|
| f1 | sequence | Start → T1 | — |
| f2 | sequence | T1.S → T2.N | — |
| f3 | sequence | T2.E → G1.W | — |
| f4 | sequence | G1.E → T3.W | « oui », plain 11 px, x 311, baseline y 376 |
| f5 | sequence | G1.N → T4.W, elbow at (290, 242) | « non », plain 11 px, x 296, baseline y 356 |
| f6 | sequence | T3.E → G2.S, elbow at (490, 382) | — |
| f7 | sequence | T4.E → G2.W | — |
| f8 | sequence | G2.E → T5.W | — |
| f9 | sequence | T5.E → End | — |
| g1 | message | Emprunteur bottom (190, 104) → T1.N | pill « demande de prêt » at (190, 138) |
| g2 | message | T5.N → Emprunteur bottom (584, 104) | pill « réponse » at (584, 138) |

Message flow: dashed `6 4`, open circle r 3.5 at the source, hollow triangle head 8×7 at the target. Footnote at baseline y 474, 11 px secondary: « Trait plein : flux de séquence. Tirets : flux de message entre deux bassins. »

Acceptance:
1. `BP-1`: every element uses its BPMN 2.0 symbol; the end event border is twice the start border.
2. `BP-2`: one head size on sequence flows; each head ≤ one third of its final straight run (shortest run 23 px).
3. `BP-3`: « oui » and « non » are ≤ 8 px from their gateway exit; message labels are pills on their flow, between the pools.
4. `BP-4`: token colours only, light and dark, no client content.
5. Two lanes, two gateways (one split, one merge), two message flows that each cross a pool border; no sequence flow leaves the pool.
6. No painted text under 11 px; rotated headers are readable bottom-to-top.

## 11. T-M5 and T-M6 — charts (second priority)

Chart plates are authored pictures of the expected component render. `CH-2` (dossier render equals component render) is checked later against them.

### 11.1 T-M5 — C-04 value waterfall, `cascade-valeurs.png`, 720×380

Heading « Outils disponibles, du 1er au 30 ». Plot x [56,696], y [72,300]; value axis 0 to 60, tick every 10, 3.8 px per tool, unit caption « outils ». Six bands of 106.67 px; bar width 64, centred.

| # | Category label | Kind | From → to | Label on the bar |
|---|---|---|---|---|
| 1 | Stock au 1er | total | 0 → 40 | 40 |
| 2 | Achats | increase | 40 → 52 | +12 |
| 3 | Sortis / en prêt | decrease | 52 → 34 | −18 |
| 4 | Retours | increase | 34 → 49 | +15 |
| 5 | Réformés | decrease | 49 → 45 | −4 |
| 6 | Stock au 30 | total | 0 → 45 | 45 |

Connectors: 1 px line at the running level between consecutive bars. Value label 12 px / 700, 6 px above the bar top. Category labels 11 px at baseline y 318. Legend at the plot's top-right: « Hausse », « Baisse », « Total », 12 px.

Acceptance: `CH-1`; 40 + 12 − 18 + 15 − 4 = 45 is what the bars show; each increase or decrease is told by its signed label as well as its colour; axis and label text ≥ 11 px; one legend; nothing clipped.

### 11.2 T-M6 — C-05 Sankey, `sankey.png`, 720×380

Heading « Demandes de prêt du mois : 120 ». Node width 16; node columns at x 56, 352, 648; 2 px per request; node gap 16; top y 76.

| Node | Column | Value | y range | Label |
|---|---|---|---|---|
| Au guichet | 1 | 70 | [76,216] | Au guichet · 70 |
| En ligne | 1 | 50 | [232,332] | En ligne · 50 |
| Réservées | 2 | 96 | [76,268] | Réservées · 96 |
| Refusées | 2 | 24 | [284,332] | Refusées · 24 |
| Retirées | 3 | 84 | [76,244] | Retirées · 84 |
| Annulées | 3 | 12 | [260,284] | Annulées · 12 |

Links (value): Au guichet → Réservées 58; Au guichet → Refusées 12; En ligne → Réservées 38; En ligne → Refusées 12; Réservées → Retirées 84; Réservées → Annulées 12. A band's thickness is its value × 2 px. At each node, bands stack in the order of their far node, top to bottom. Labels 12 px: columns 1 and 2 to the right of the node, column 3 to the left.

Acceptance: `CH-1`; at every node, incoming and outgoing band thicknesses sum to the node height; every node shows its name and value; node colours follow the categorical series in node order; bands are the source colour at 0.38 opacity.

## 12. Findings and deviations for the plan author

| # | Finding | Effect on this specification |
|---|---|---|
| F-1 | D-1 (352×154), D-2 (description) and D-3 (origin footer) cannot hold together: with a footer the v2 body budget is 18.4 units, under one line (31.2). The code falls back to the 460×200 card. | T-M1 uses a compact card with origin, 352×198. Owner question 1. RD-20/21/22 need the same geometry. |
| F-2 | The origin slot (332 units, 24 / 700) holds about 25 characters. | T-M1 origins are ≤ 23 characters. A longer three-level origin wraps and grows the card; not shown on the plate. |
| F-3 | The v2 header slot (276 units) does not hold the French ArchiMate kickers or two-word names. | ArchiMate plates use the 460×200 card (also AM-2 D1/D10, PLAN W3). |
| F-4 | `diagramScene.labelSurface`, `labelBorder`, `labelText` are literals, not themed. | Dark plates paint pills with raised surface, strong border and primary text. A token fix is needed. |
| F-5 | The M-00 colour table quotes ArchiMate base hex values; the tokens hold tuned values (business fill `#fef4b9`, not `#fef3b5`). | New plates use the tokens (`AM-7`: « within the token mapping »). They differ at the margin from M-01…M-07. |
| F-6 | AM-2 D4 maps the layer border to the card accent. An accent bar on a silhouette is not ArchiMate and is absent from the validated plates. | No accent bar on ArchiMate elements: uniform silhouette outline. |
| F-7 | `diagramStatus.*` tokens do not exist yet. | Derivations proposed in RECIPE §2; RD-21 must create the tokens with the same values. |
| F-8 | K-2 says « strong neutral » for the third-party border. `border.strong` is the existing card border and measures 2.6:1 on the page. | Third-party border = `text.secondary` (7.6:1). |
| F-9 | The referential defers the small open arrow to AN-L13a without a size. | 2.9 × 2.9 strokes (the AM-1 marker box ÷ 3.5). Owner question 3. |
| F-10 | The referential allows nesting for composition, aggregation, assignment and realization; AN-L15 auto-nests composition only. | T-M9 follows AN-L15 and the owner answer of 30/11. Owner question 4. |
| F-11 | K-7 (status inside an ArchiMate view: border style and badge) is exercised by no §6 target. | Not covered. A plate would be a new target. |
| F-12 | The brief limits writes to `missing-targets/` and names `recipe/RECIPE.md` as a deliverable. | The recipe is written at the named path. |
| F-13 | The structure sheets of AM-2 §9 were never supplied. | T-M2, T-M3, T-M4 use the atelier model only. Owner question 2. |
| F-14 | The plate font is Arial (T-recipe). `foundation.font.sans` starts with Inter, which is not guaranteed on the build host. | Declared exception to « tokens only » (RECIPE §3). |
| F-15 | Plate builder finding (plates report §3): the wide T-M3 legend, 316 wide at x [1940,2256], cannot hold its own mandated entry « Composition (emboîtée) ». The label starts 100 units from the legend's left edge, so the slot is 216 (200 with the right padding). The entry measures 256.13 units in Chromium (Arial 24 / 400, re-measured by the specifier on 08/12/2026). The 268.32 quoted in the report is the `widthOf` estimate, not the measurement. Both exceed the slot: needed width 372.13 (measured), 384.32 (estimate). | The entry text is kept. The wide T-M3 legend is 400 wide, x [1856,2256] (then y [0,507]; y [0,534] since F-16): it grows westward into empty space. §4 gains the legend fit rule (width ≥ widest entry + 116). Sections changed: §4, §6.1, §6.2, §6.4. No other plate changes. Measured against the rule: T-M1 240 (widest entry 96.08, needs 212.08), T-M2 316 (185.42, needs 301.42), T-M4 380 (166.77, needs 282.77). The narrow T-M3 plate keeps its geometry and its bytes. |
| F-16 | Plate builder finding (plates report, round 3): the wide T-M4 legend, 380 × 555 at y [0,555], cannot hold its nine mandated entries (§7.1). At the §4 layout the last entry « et » has its baseline at 566 and its swatch at y [544,572]; the padded frame ends at 539, so the entry ends 33 below it. The frame must be ≥ 588. Specifier check of the six other legends: the two other sectioned wide legends had the same defect, their height being set on the last baseline + 1, without the swatch bottom and the bottom padding — T-M2 467 (needs 488), T-M3 507 (needs 528). The builder already paints them at 494 and 534 (round 3, defect B). | The nine entries are kept, in one column, at the same pitch. Wide T-M4 legend: 380 × 606, x [2460,2840], y [0,606]; it grows downward in the free column east of the bands; content box, bands, elements and routes unchanged. §4 gains the legend height rule (frame height ≥ last entry baseline + 22) and its check table. SPEC is aligned on the frames already painted: T-M2 wide y [0,494], T-M3 wide y [0,534]; those plates do not change. 494, 534 and 606 are the values the recipe's `legendHeight` returns for these section lists, so its guard passes; they exceed the rule's minimum by 6, 6 and 18. Unchanged and inside the rule: T-M1 wide 191 (needs 180), narrow T-M2 300 (296), narrow T-M3 380 (376), narrow T-M4 348 (256). Sections changed: §4, §5.2, §6.2, §6.4, §7.2, §7.4. Note for the builder: for a single untitled section `legendHeight` returns 174 (T-M1), under the rule's 180; the 191 frame covers both, and the rule, not that function, is the reference. |
| F-17 | Specifier check made with F-16, horizontal side. Computed from `legend()` in `r7.cjs` and Chromium widths, not measured on the page: in the narrow T-M4 legend the third column is 123.33 wide (84 + 27 for « ou », + one third of the 37 spare units) and starts at x 988.67. Its section title « JONCTIONS » is 135.05 wide (22 / 400, 0.04em) and ends at x 1123.72: 11.72 inside the 16-unit right padding (padding line x 1112, frame edge x 1128). The §11 legend-entry check covers entries, not section titles. Narrow T-M2 and T-M3, and every wide legend: titles and entries inside the padding. | No geometry change in this specification. The 676-wide frame holds the three columns when each is at least as wide as its section title: 245 + 251 + 136 = 632 of the 644 available. The §4 padding applies to section titles as to entries. Not decided here: the correction is in the recipe's column sizing and concerns `archimate-trajectoire-etroit` only. |

## 13. Not covered

- T-M11 (A-01b exposure disposition in component cards): outside the lot list. §6 says it is authored together with T-M3; it needs its own specification once T-M3 is validated.
- T-M7 (schedule): not planned.
- Folded states, hover and interaction: not part of a static plate.
