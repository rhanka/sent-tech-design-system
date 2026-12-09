# Missing targets — content specification (lot RD-03, spec part)

Status: PROPOSED, 07/12/2026. Revised 08/12/2026 (F-15 to F-28, §12; owner question 7, §14). Not validated by the owner. Applies `../REFERENTIEL.md` v1 (§3, §4, §6).
Companions: `../recipe/RECIPE.md` (how a plate is drawn), `DT-questions.md` (owner decision dossier content), `ROUND-4.md` and `ROUND-5.md` (build lists of the fourth and fifth plate rounds).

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
- **Strokes (S-1), r7.** Border 2, link 3.5, in world units. Both scale with the plate, so the 1.75 ratio holds on every plate. Painted link = 3.5 × s: 2.17 px at 0.62, 1.75 px at 0.50, 1.10 px on the narrow plates (0.315), where the painted border is 0.63 px. The 1.25 px floor of S-2 is not applied to the narrow plates (§12, F-19). No emphasis link on any plate.
- **Links.** Orthogonal, elbow radius 16, track gap ≥ 24. A link is given as `source.side → target.side` (`N S E W` = middle of that side; `@d` = offset d along the side) plus optional via-tracks. The recipe derives the polyline; nothing else is free. A port is always a point of the painted outline (H-6): on a wave-bottom element `S` is (w/2, h − 6) (§4, F-21); on a BPMN gateway the four ports are its vertices (§10, F-22).
- **End sizes (F-27).** A size given for a link end is the size of what the end paints, outline included: its painted envelope. Length is measured along the link axis, from the contact point backwards. Width is measured across the axis. The front of the envelope is on the contact point: no end paints beyond it (H-6). An end that has an outline is drawn from a path set inside its envelope (§8). A filled end has no outline: its path is its envelope. One exception, stated where it applies: the two message-flow marks of §10 are given as paths.
- **Labels (L-1…L-6), r7.** Pill centred on its own path, text 18, height 30. Pill position = middle of the named segment unless a centre is given. ≥ 4 painted px to any node, pill, foreign edge and head base. Every pill in this file was checked against those four clearances with the recipe's width estimator.
- **Text.** Line breaks are authored here (`/` marks a break). The builder never wraps, shortens or rewords (D-6, X-T2). A text that leaves its slot is a stop condition, not something to fix by hand.
- **Colour.** Token roles only (RECIPE §2). Hex values quoted here are the light-theme resolution on 07/12 and are indicative.
- **Legend (G-1, G-2, G-4).** One legend, top-right corner of the content box, drawn open. Entries only for what is present. Every swatch has the form given in §4 (« Legend swatch forms », F-18).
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

Border contrast against the page (K-5 asks ≥ 3:1): new 5.94:1 light, 5.48:1 dark; third-party 7.58:1 light, 9.84:1 dark; existing 2.56:1 light, 2.33:1 dark. The existing border is the default card border that K-2 mandates. K-2 and K-5 cannot both hold for it: owner question 7 (§14, F-20). Until the answer the plate paints the default card border; neither answer changes a position or a size.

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

x [2016,2256], y [0,191]. Title « Légende ». Three entries: « Existant », « Nouveau », « Tiers ». Each swatch is the status swatch of §4 (« Legend swatch forms », F-18): status fill, 2-unit border in the status border colour, dashed `4 5` for « Nouveau ». Entry layout and pitch as §4 (F-16): baselines 78, 118, 158. No link-style entry (one style present).

### 3.6 Acceptance

1. `ARCH-1`…`ARCH-6` hold on the plate; every card shows kicker, title, description and origin.
2. Painted card = 218.2×122.8 px; painted link stroke 2.17 px; head 9.2×7.7 px.
3. Frame 16:9; content box ratio 1.95 (between 4:3 and 21:9); content fills 97 % of the width; no row of ≥ 4 cards, no single column of ≥ 2.
4. The three statuses differ by fill, border style, badge word and legend entry. Read in greyscale, « Nouveau » and « Tiers » are still told apart (dash, badge). Each legend swatch repeats the fill, the border colour and the border style of its status; the « Nouveau » swatch is dashed.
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
| Livrable | wave bottom, depth 12 | implementation |
| Plateau | square rectangle | implementation |
| Écart | wave bottom, depth 12, dashed `6 4` | implementation |
| Jonction | circle Ø 20; « ou » = hollow, « et » = filled | — |

- **Wave bottom (F-21).** One period, depth 12. For a w × h box the outline is `M0 0 H w V h−6 Q 0.75w h−18, 0.5w h−6 Q 0.25w h+6, 0 h−6 Z`. On the 460 × 200 card: `M0 0 H460 V194 Q345 182 230 194 Q115 206 0 194 Z`. The crest (y = h − 12) is at x = 0.75 w. The trough (y = h) is at x = 0.25 w and lies on the box bottom, so the bounding box of the outline is exactly w × h. The outline crosses mid-width at y = h − 6. Same orientation as the validated `archimate-migration.png`: the right half rises, the left half bulges down. Port `S` of a wave-bottom element is (w/2, h − 6); `N`, `E`, `W` are the middles of the straight sides, unchanged. A stub halves the depth (6).
- **Relations.** Line and ends per the M-00 table; ends in stroke units (RECIPE §6). An end size is a painted envelope; the envelope and the path of each end are in §8 (F-27). A hollow end is filled with the surface under it: the innermost of legend frame, container, band and zone that contains the middle of the end, else the page. Dashed = `8 6`, dotted = `2 5`.
- **Verb pills.** Optional in ArchiMate; where this file gives one it is mandatory on the plate. Junction legs and plain associations carry none.
- **Layer band.** An ArchiMate grouping: dashed `8 5` frame, border 2, grouping fill. Header in a tab at the top-left corner, tab height 128, tab width = widest header line + 32, tab fill = grouping tab fill. Tab lines: kicker « COUCHE » baseline 34, title baseline 72 (32 / 700), subtitle baseline 108 (24 / 400), all at x 16. No header rule. Cards start at +144, insets 16. No fold toggle on a static plate.
- **Legend.** Width 316 (T-M3: 400; T-M4: 380), padding 16. Title « Légende ». Sections in this order: « Couches », « Relations », « Jonctions ». Entry pitch 40, text 24. An entry is a swatch box 56 × 28 followed by its label; the label starts 84 after the left edge of the swatch box.
- **Legend swatch forms (F-18).** Coordinates are local to the 56 × 28 swatch box, origin at its top-left corner. Every painted part, border included, stays inside the box. Colours are the roles of the element the entry stands for.

| Entry kind | Plates | Form |
|---|---|---|
| Status | T-M1 | Rectangle x [1,55], y [1,27]. Fill = status fill. Border 2 in the status border colour; « Nouveau » dashed `4 5` from the top-left corner, clockwise. No accent bar, no badge. |
| Layer | T-M2, T-M3, T-M4 | Rectangle x [1,55], y [1,27]. Fill = layer fill. Border 2 in the layer border colour, solid. |
| Relation | T-M2, T-M3, T-M4 | Line from (0,14) to (56,14), with the line family, stroke 3.5 and ends of its relation; source end at x 0, target end at x 56. A hollow end is filled with the legend surface. |
| Junction | T-M4 | Circle Ø 20, centre (28,14), painted as the junction of the plate: « ou » hollow (junction fill, junction border 2.5), « et » filled with the junction border colour. |
| Composition (emboîtée) | T-M3 | Outer rectangle x [1,55], y [1,27] and inner rectangle x [10,46], y [10,22]. Both: application layer fill, border 2 in the application border colour, solid. |

- **Narrow legend columns (F-24).** One column per section, left to right, the first one starting at the left padding. Column width = the larger of its section title width and 84 + its widest entry label, in true metrics, rounded up. The spare width (644 − the sum of the columns) is shared equally between the columns. A sum above 644 is a stop condition. The 16-unit padding applies to the legend title and to the section titles as to the entries.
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

- **Narrow grid (372 wide).** s = 0.315, tx = 8.34, ty = 44. World width 1128. Two columns: c1 = x 16, c2 = x 652 (gap 176, centres 246 and 882). Bands and containers span x [0,1128] and stack vertically, 96 apart. Legend x [452,1128], sections side by side. Painted element = 144.9×63 px; painted label text 5.7 px (r7 is exempt from the 11 px floor, P-7; the size is reported). Painted link 1.10 px, painted border 0.63 px (world-unit strokes, F-19; both are reported).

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
6. Legend, wide and narrow: each of the three layer swatches shows the layer fill inside the layer border (§4).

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

Legend: Couches « Métier », « Application »; Relations « Service rendu », « Affectation », « Réalisation », « Accès en lecture », « Accès en écriture », « Flux », « Composition (emboîtée) ». The last entry is the composition swatch of §4: a mini container holding a mini card, on the wide and narrow plates (F-18). Its text is painted in full, unchanged, on the wide and narrow plates: the wide legend is 400 wide to hold it (§4 fit rule, F-15).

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
7. Legend, wide and narrow: the two layer swatches show the layer fill inside the layer border; the « Composition (emboîtée) » swatch is a rectangle inside a rectangle, both in the application paint (§4).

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

Legend: Couches « Motivation », « Stratégie », « Mise en œuvre »; Relations « Influence », « Réalisation », « Déclenchement », « Association »; Jonctions « ou », « et ». The two junction entries are the junction swatches of §4: a Ø 20 circle, hollow for « ou », filled for « et » (F-18).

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

Routes: m1 facteur.E → objectif.W; m2 exigence.W → objectif.E; s1 cap1.E → jor.W; s2 cap2.W → jor.E; s3 jor.N → exigence.S; i1 lot1.E → jand.W; i2 lot2.E → jand.S (one elbow at x 566); i3 jand.E → livrable.W; i4 livrable.N → cap1.S; i5 livrable.E → plateau2.W; i6 ecart.W → plateau2.E; i7 plateau1.N → plateau2.S; i8 ecart.S → plateau1.E (one elbow at x 2166). `ecart.S` is the wave port (2166, 1154), on the dashed outline (§4, F-21); no other route of the wide plate uses the `S` port of a wave-bottom element.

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

Routes: m1 facteur.E → objectif.W; m2 exigence.N → objectif.S; s1 cap1.W → jor.E; s2 cap2.E → jor.W; s3 jor.N → exigence.S via track y 1108, pill on the horizontal segment; i1 lot1.N → jand.S; i2 lot2.W → jand.W via track x 588; i3 jand.N → livrable.S; i4 livrable.N → cap1.S, pill at y 1564; i5 livrable.W → plateau2.E; i6 ecart.N → plateau1.S; i7 plateau1.N → plateau2.S; i8 ecart.E → plateau2.E@+60 via track x 540. `livrable.S` is the wave port (882, 1950) (§4, F-21): leg i3 is 56 long, from jand.N (882, 2006), and its hollow triangle touches the outline there.

### 7.4 Acceptance

1. `AM-1`…`AM-3`, `AM-5`…`AM-8` hold. Bands in the canonical order motivation, strategy, implementation.
2. `AM-8`: both junctions are Ø 20 circles, never cards; « ou » hollow, « et » filled; no text on a junction.
3. Influence is dashed with an open arrow and « ++ » on the line; the gap is a dashed wave outline; the two associations have no end. The deliverable and the gap show the one-period wave of §4: crest at three quarters of the width, trough at one quarter, nothing below the box bottom. The link on `ecart.S` (wide) and the link on `livrable.S` (narrow) touch the outline.
4. Wide: 16:9 frame, content ratio 1.90, four columns over two rows in the implementation band (W-3 holds: no single row of ≥ 4 for the figure as a whole), two elbows, zero crossings.
5. Narrow: P-3, P-4 hold; tracks x 540 and x 588 are 48 apart and ≥ 64 from any element.
6. Wide and narrow carry the same eleven elements, two junctions, thirteen edges and six pills.
7. Wide: the legend is x [2460,2840], y [0,606]; its nine entries are painted in full, the last one (« et ») with ≥ 16 units between its swatch and the legend's bottom edge; the legend touches no element and no link.
8. Legend, wide and narrow: the three layer swatches show the layer fill inside the layer border; the « ou » and « et » entries are two circles, one hollow and one filled, as on the plate.

## 8. T-M8 — M-11 relation coverage plate

Files `archimate-relations(.png|-sombre.png)`, 720×1156, scale 1: link stroke 3.5 px, element border 2 px, ends at their true r7 size.

Layout: heading; 15 rows, row i top = 64 + 72·i. In a row: caption baseline top+12; source stub x [16,248], y [top+18, top+66]; target stub x [472,704]; link from x 248 to x 472 at y top+42; pill centred at x 360.

Stub = M-01…M-07 element grammar at 232×48: concept silhouette with halved constants (radius 7 or 9, band 8), layer fill, 2 px border, 16 px mark at (8, 6), kind 11 px at x 30 baseline 17, name 13 px / 700 at x 8 baseline 37 (top-band stub: +6 in y). Pill: text 13 px, height 22 (compact pill, L-5).

Grouping stub (row 10, « Regroupement », F-23), stub-local px. Frame: 232 × 48, dashed `8 5`, border 2, grouping fill. Tab at the top-left corner: x [0, T], y [0,24], grouping tab fill, solid border 2, with T = 16 + the true width of the kind label, rounded up. The grouping has no mark: its kind label « REGROUPEMENT » is at x 8, baseline 17, inside the tab. Its name is at x 8, baseline 37, under the tab. The influence link of row 10 ends on the frame's left edge at (0, 24).

Caption = one text run on one baseline: the relation name in 13 px / 700, a space, « · », a space, then the tail in 12 px secondary. The spacing comes from the font, never from a width estimate. The tail is authored (F-23): `<line>, <source end>[ <size>], <target end>[ <size>]`, with the line word (`solid`, `dashed`, `dotted`) and the end words of the profile, untranslated, and the size in strokes of the end-size list below; `none` has no size. Row 1 reads « Composition · solid, diamond-filled 4.6 × 2.9, none »; row 9 reads « Accès en lecture et écriture · dotted, arrow-open-sm 2.9 × 2.9, arrow-open-sm 2.9 × 2.9 ».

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

Each size is the painted envelope of the end, outline included (§2, F-27). The table gives the envelope and the path that paints it, for the 3.5 stroke (outline 2.1). Path coordinates are local to the end: origin on the contact point, x along the link towards the node, y across the link. The whole end lies at x ≤ 0. On this plate the numbers are painted px; on an r7 plate they are world units and the painted size is the number × s.

| End word | Envelope (length × width) | Path | Paint | Link line stops at x |
|---|---|---|---|---|
| `arrow` | 14.8 × 12.4 | `M0 0 L-14.8 -6.2 L-14.8 6.2 Z` | fill link, no outline | −13.5 |
| `arrow-open` | 12.95 × 12.95 | `M-11.9 -5.425 L-1.05 0 L-11.9 5.425` | outline 2.1, round caps, round join, no fill | 0 |
| `arrow-open-sm` | 10.15 × 10.15 | `M-9.1 -4.025 L-1.05 0 L-9.1 4.025` | as `arrow-open` | 0 |
| `arrow-half-open` | 12.95 × 6.475 | `M-11.9 -5.425 L-1.05 0` | outline 2.1, round caps | 0 |
| `triangle-hollow` | 15.05 × 15.05 | `M-2.348 0 L-14 -5.826 L-14 5.826 Z` | fill = surface under, outline 2.1, miter join | −14 |
| `diamond-filled` | 16.1 × 10.15 | `M0 0 L-8.05 -5.075 L-16.1 0 L-8.05 5.075 Z` | fill link, no outline | −16.1 |
| `diamond-hollow` | 16.1 × 10.15 | `M-1.969 0 L-8.05 -3.834 L-14.131 0 L-8.05 3.834 Z` | fill = surface under, outline 2.1, miter join | −14.131 |
| `dot-filled` | 9.1 × 9.1 | circle, centre (−4.55, 0), radius 4.55 | fill link, no outline | −9.1 |

How the paths follow from the envelopes, with h = half the outline = 1.05:
- Open arrows (round caps, round join): the path is the envelope less one outline on each axis; its tip is h behind the contact point.
- Half-open arrow: the first stroke of the open arrow, the one on the left of the travel direction (y < 0). Its width, 1.85 strokes, is measured from the link axis to the outer edge of that stroke.
- Hollow triangle (miter join): the outer edge of the outline is the 15.05 × 15.05 triangle with its tip on the contact point. The path is that triangle moved inwards by h: side 15.05 − (1 + √5) h = 11.652, tip at x −√5 h = −2.348, base at x −(15.05 − h) = −14.
- Hollow diamond (miter join): the outer edge of the outline is the 16.1 × 10.15 rhombus. The path is that rhombus moved inwards by h: half-diagonals 6.081 and 3.834 around the centre (−8.05, 0). The hollow diamond and the filled diamond have the same outer size.
- The surface shows through an opening 8.25 wide in the triangle and 8.22 × 5.19 in the diamond.

An envelope is measured on the raster, or on the page with `isPointInFill` and `isPointInStroke`. `getBoundingClientRect()` and `getBBox()` return the path without its outline (measured in Chromium 153): they do not measure an envelope.

Acceptance:
1. `AM-1`, `AM-2`: the eleven relations and the four access modes each match line and ends above. The painted envelope of each end, outline included, is within ±0.5 px of the table on each axis. No end paints more than 0.5 px beyond its contact point.
2. Three line families are told apart at a glance: solid, dashed `8 6`, dotted `2 5`.
3. Hollow triangle and hollow diamond show the page surface inside, in light and in dark.
4. Each pill sits on its line, ≥ 4 px from both ends; no text under 11 px.
5. The nine end words of the profile are all present: `arrow`, `none`, `arrow-open`, `arrow-open-sm`, `arrow-half-open`, `triangle-hollow`, `diamond-filled`, `diamond-hollow`, `dot-filled`.
6. The grouping stub of row 10 is a dashed frame with its tab at the top-left corner and its kind label inside the tab.
7. In every caption the name, « · » and the tail follow each other with the font's own spacing: the same gap on the fifteen rows.
8. The hollow diamond of row 2 has the outer size of the filled diamond of row 1. The half-open arrow of row 15 is one stroke of the open arrow of row 5: same slope, same length, 6.475 px from the link axis to its outer edge.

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
| Pool « Atelier de prêt » | pool, rotated header | x [16,704], y [172,452]; header band x [16,44], y [172,452] | 12 px / 700 |
| Lane « Agent de prêt » | lane, rotated header | x [44,704], y [172,312]; header band x [44,72]; centre line y 242 | 12 px |
| Lane « Registre » | lane, rotated header | x [44,704], y [312,452]; header band x [44,72]; centre line y 382 | 12 px |
| Start | thin circle r 15 | centre (100, 242) | caption « Début » under, 11 px |
| T1 | task 104×56, radius 10 | centre (190, 242) | Saisir / la demande |
| T2 | task | centre (190, 382) | Vérifier l’outil |
| G1 | exclusive gateway, bounding box 36×36, `X` | centre (290, 382) | « Outil disponible ? » under, baseline y 424, 11 px |
| T3 | task | centre (392, 382) | Réserver / l’outil |
| T4 | task | centre (392, 242) | Proposer une / autre date |
| G2 | exclusive gateway, `X` (merge) | centre (490, 242) | none |
| T5 | task | centre (584, 242) | Informer / l’emprunteur |
| End | thick circle r 15 | centre (674, 242) | caption « Fin » under, 11 px |

Task text 12 px, centred, authored breaks.

Gateway (F-22). A rhombus whose four vertices are at centre ± 18 on the two axes: G1 at (272, 382), (290, 364), (308, 382), (290, 400); G2 at (472, 242), (490, 224), (508, 242), (490, 260). Its bounding box is 36 × 36 and its side 25.46; it is not a 36 × 36 square turned by 45°, which would be 50.9 across. Fill = page, stroke 1.5. Marker `X` = two strokes of 2.5 px crossing at the centre, from (−6, −6) to (6, 6) and from (−6, 6) to (6, −6). `G.N`, `G.S`, `G.E`, `G.W` are the four vertices: every flow of the table below starts or ends on one of them.

Pool and lanes (F-22). The pool header band is x [16,44] over the full pool height and carries « Atelier de prêt ». The two lanes fill the rest of the pool, x [44,704]; each lane header band is x [44,72] over the lane height. A lane never covers the pool header. Three header bands, three rotated names.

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

Message flow: dashed `6 4`, open circle r 3.5 at the source, hollow triangle head 8×7 at the target. These two marks are given as paths, with the 1.5 outline centred on the path, like every shape of this section. Painted, outline included, the circle is Ø 8.5 and the head 10.6 × 9.3 (F-27; no change on the plate). Footnote at baseline y 474, 11 px secondary: « Trait plein : flux de séquence. Tirets : flux de message entre deux bassins. »

Acceptance:
1. `BP-1`: every element uses its BPMN 2.0 symbol; the end event border is twice the start border.
2. `BP-2`: one head size on sequence flows; each head ≤ one third of its final straight run (shortest run 23 px).
3. `BP-3`: « oui » and « non » are ≤ 8 px from their gateway exit, measured on each axis from the exit vertex to the nearest corner of the text (« oui »: 3 and 6; « non »: 6 and 8); message labels are pills on their flow, between the pools.
4. `BP-4`: token colours only, light and dark, no client content.
5. Two lanes, two gateways (one split, one merge), two message flows that each cross a pool border; no sequence flow leaves the pool.
6. No painted text under 11 px; rotated headers are readable bottom-to-top.
7. Each gateway is a rhombus of bounding box 36 × 36 holding a two-stroke `X`. The six flow ends that sit on a gateway (f3, f4, f5, f6, f7, f8) touch one of its vertices (≤ 1 px, H-6); no head enters a gateway; « oui », « non » and « Outil disponible ? » overlap no gateway.
8. The pool « Atelier de prêt » shows its own header band and its name at x [16,44]; the two lane headers are at x [44,72]; no header is hidden by another shape.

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

Connectors: 1 px line at the running level between consecutive bars. Value label 12 px / 700, 6 px above the bar top. Category labels 11 px at baseline y 318. Legend at the plot's top-right: « Hausse », « Baisse », « Total », in this order from left to right, 12 px / 400. The legend is one row between the heading rule (y 44) and the plot top (y 72), right-aligned on the plot's right edge (x 696): swatches 10 × 10 at y [52,62], labels at baseline y 61 (F-26). Nothing of the chart is painted above y 45.

Legend row layout (F-28), painted px, true metrics. An entry is its swatch followed by its label. The row is laid out from the right. The label « Total » ends on x 696: nothing of the row is painted east of x 696 and no blank is left before it. Each label is end-anchored on the right edge of its slot; the slot is the true width of the label rounded up to a whole px. The swatch ends 4 px before the slot. The entry to the west ends 12 px before that swatch. Swatches sit on whole pixels.

| Entry | Label width (08/12) | Slot | Swatch x | Label ends at x |
|---|---|---|---|---|
| « Hausse » | 40.69 | 41 | [526,536] | 581 |
| « Baisse » | 36.03 | 37 | [593,603] | 644 |
| « Total » | 25.36 | 26 | [656,666] | 696 |

The row is x [526,696], y [52,62]. The x values follow the widths; the rule above is the reference.

Acceptance: `CH-1`; 40 + 12 − 18 + 15 − 4 = 45 is what the bars show; each increase or decrease is told by its signed label as well as its colour; axis and label text ≥ 11 px; one legend, clear of the heading rule; the last legend label ends on x 696 ± 0.5; each swatch is on the left of its label; nothing clipped.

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

The six bands that this rule gives (F-25). A band runs from the right face of its source node to the left face of its target node: x [72,352] between columns 1 and 2, x [368,648] between columns 2 and 3. It is a closed shape between the two y ranges below, with the curves of RECIPE §9. Bands are painted before the nodes and the labels.

| Band | Value | Thickness | y at the source | y at the target |
|---|---|---|---|---|
| Au guichet → Réservées | 58 | 116 | [76,192] | [76,192] |
| Au guichet → Refusées | 12 | 24 | [192,216] | [284,308] |
| En ligne → Réservées | 38 | 76 | [232,308] | [192,268] |
| En ligne → Refusées | 12 | 24 | [308,332] | [308,332] |
| Réservées → Retirées | 84 | 168 | [76,244] | [76,244] |
| Réservées → Annulées | 12 | 24 | [244,268] | [260,284] |

Acceptance: `CH-1`; the six bands are painted; at every node, incoming and outgoing band thicknesses sum to the node height; every node shows its name and value; node colours follow the categorical series in node order; bands are the source colour at 0.38 opacity.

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
| F-17 | Specifier check made with F-16, horizontal side. Computed from `legend()` in `r7.cjs` and Chromium widths, not measured on the page: in the narrow T-M4 legend the third column is 123.33 wide (84 + 27 for « ou », + one third of the 37 spare units) and starts at x 988.67. Its section title « JONCTIONS » is 135.05 wide (22 / 400, 0.04em) and ends at x 1123.72: 11.72 inside the 16-unit right padding (padding line x 1112, frame edge x 1128). The §11 legend-entry check covers entries, not section titles. Narrow T-M2 and T-M3, and every wide legend: titles and entries inside the padding. | No geometry change in this specification. The 676-wide frame holds the three columns when each is at least as wide as its section title: 245 + 251 + 136 = 632 of the 644 available. The §4 padding applies to section titles as to entries. Not decided here: the correction is in the recipe's column sizing and concerns `archimate-trajectoire-etroit` only. Closed by F-24. |
| F-18 | Review of the 19 plates (08/12) and conductor's look: every legend swatch is a flat rectangle in the border colour — statuses (T-M1), layers (T-M2, T-M3, T-M4), « Composition (emboîtée) » (T-M3), « ou » and « et » (T-M4, two identical rectangles). Two causes. Specification: §3.5 said « mini-card in the status paint » and §6.1 « a mini container holding a mini card » without a geometry, and no form was given for a junction entry. Builder: the swatch helper takes the border colour as the fill and paints no border (`ROUND-4.md`). | §4 gains « Legend swatch forms »: one dimensioned form per entry kind (status, layer, relation, junction, composition), all inside the 56 × 28 swatch box. A hollow end of a relation specimen is filled with the legend surface. No frame, no label and no pitch changes: the F-15 and F-16 tables hold. Sections changed: §2, §3.5, §3.6, §4, §5.4, §6.1, §6.4, §7.1, §7.4. |
| F-19 | Review: on the three narrow plates the painted link is 3.5 × 0.315 = 1.10 px, under the 1.25 px floor of S-2. The floor cannot hold with the other rules. P-3 and P-7 ask for two 460-unit elements per row at the largest scale that fits: the 1128-unit grid fits 372 px at s 0.315, and a 1.25 px link needs s ≥ 0.357, that is 403 px. D-4 allows s down to 0.30, where the link is 1.05 px. S-1 keeps the strokes in world units, ratio 1.75 at every scale. A painted floor of 1.25 px was examined and rejected: by H-4 every end grows with its line (× 1.134), and H-5 then fails on the 50-unit junction leg of the narrow T-M4 (17.06 > 16.67). | Decided by the referential's authority order: S-1 and D-4 carry recorded owner answers (30/11, 21/11), S-2 does not. r7 strokes stay world units on every plate. The narrow plates keep link 1.10 px and border 0.63 px and do not change. The lower bound of S-2 is checked on the plates with s ≥ 0.357 (wide and specimen); its upper bound on every plate. The painted link and border of every r7 plate are reported, as P-7 does for text. Note for the referential author: S-2 needs an r7 exception under s 0.357; `AM-3` already cites S-1 only. Sections changed: §2, §4. |
| F-20 | Review: K-5 asks every border ≥ 3:1 against the page; the existing card border measures 2.56:1 in light and 2.33:1 in dark. K-2 mandates the default border for the existing status, and that border is `diagramCard.border`. The two rules cannot both hold with the current token values. F-8 met the same value for the third-party border and moved that border to `text.secondary`. | Not decided here: two answers are possible and one of them changes a token used by every A-01 figure. Owner question 7 (§14). Until the answer the plate paints the default card border. Either answer leaves geometry, text and legend unchanged; answer B changes two token values and the two T-M1 plates are rendered again. §3.3 states the measured ratios. For reviewers: this point is open at the owner; it is not a plate defect. |
| F-21 | Review (narrow T-M4): the bottom edges of « Casier opérationnel » and « Casiers manquants » are almost straight and end in a spur. Cause, in three steps. RECIPE §7 gave `C .75w h+6, .25w h−18, 0 h−6`: its lowest point is h − 2.54, so its bounding box is 2.54 short of the element box; its mid-width point is 6 above the box bottom, so a link on `S` stops 6 units short (H-6); and it is mirrored against the validated `archimate-migration.png`. The round-3 silhouette check (bounding box = element box ± 1) then refused it. The builder moved the control points until the box was filled, which produced the malformed edge. | The wave is specified in §4: two quadratic arcs, depth 12, crest at 0.75 w, trough at 0.25 w on the box bottom. Its bounding box is exactly w × h, so the round-3 check holds unchanged. Port `S` of a wave-bottom element is (w/2, h − 6). Two routes use it: wide i8 (`ecart.S`, (2166, 1154)) and narrow i3 (`livrable.S`, (882, 1950); the leg is 56 long and H-5 holds, 15.05 ≤ 18.67). No element moves. RECIPE §7 takes the same path (`ROUND-4.md`). Note for AN-L16: the legacy renderer (`presentation/archimate.ts`) draws the wave mirrored and 2.23 short of the box. Sections changed: §2, §4, §7.2, §7.3, §7.4. |
| F-22 | Review (T-M10): the gateways are about 51 px across instead of 36, the flow heads enter them, and the pool « Atelier de prêt » has no header. Gateway: §10 gave « 36×36 » and RECIPE §8 « 36×36 square rotated 45° », which is 50.9 across; every flow coordinate of §10 assumes vertices at ± 18. Pool: §10 gave the lane header x [44,72] for the first lane only and no x range for the lanes; the builder drew both lanes from x 16, over the pool header. | §10 states the gateway as a rhombus with its vertices at centre ± 18 (bounding box 36 × 36), lists the eight vertices, dimensions the `X` and makes the vertices the four ports. §10 gives both lanes x [44,704] and both lane headers x [44,72]. No centre, no flow coordinate and no label position changes. `BP-3` states how the 8 px are measured. RECIPE §8 is aligned (`ROUND-4.md`). Sections changed: §2, §10. |
| F-23 | Review (T-M8): the « Regroupement » stub of row 10 is a dashed rectangle without the tab that M-00 prescribes; §8 dimensioned no tab at stub size. Specifier's look at the same plate: the gap between a caption's name and its tail differs from row to row, because the tail is placed from a width estimate; and the tail text was described, not authored. | §8 dimensions the grouping stub (tab x [0, T], y [0,24], kind label inside the tab at x 8) and authors the caption: one text run, tail = `<line>, <source end>[ <size>], <target end>[ <size>]` in the profile's words. The tail wording is the one the plate already paints; only its position changes. Sections changed: §8. |
| F-24 | Closes F-17. The narrow T-M4 legend sized its third column from its entries only (« ou », « et »), so its section title « JONCTIONS » (135.05 wide) ran 11.72 into the right padding. | §4 gains the narrow column rule: column width = the larger of the section title and 84 + the widest entry; the spare width is shared equally. Narrow T-M4: 245 + 251 + 136 = 632, spare 12, columns 249, 255 and 140; « JONCTIONS » ends 4.95 before the padding line. Narrow T-M2 and T-M3: titles narrower than their entries, columns unchanged. No frame changes. Sections changed: §4. |
| F-25 | Review (T-M6): the six bands are absent. Builder defect (`ROUND-4.md`). §11.2 gave the bands as a rule (thickness, stacking order), not as positions. | §11.2 lists the six bands with their x extent and their y range at each end. Derived from the existing rule: no value changes. Sections changed: §11.2. |
| F-26 | Specifier's look (T-M5, judged conformant by the review): the legend row is painted at y [42,52] and straddles the heading rule at y 44. §11.1 said « at the plot's top-right » without a y. | §11.1 places the legend row at y [52,62], between the heading rule and the plot top, right-aligned at x 696. Nothing else changes on the plate. Sections changed: §11.1. |
| F-27 | Review of round 4 (T-M8, two plates): hollow and open ends are painted larger than their size — hollow triangle 18 px for 15.05, hollow diamond 12 for 10.15 across, open arrow 14 for 12.95, small open arrow 12 for 10.15. The reviewer asks whether a size is the path or the paint. Cause: §8 and RECIPE §6 gave one size per end without saying which; the builder took it as the path and drew the 0.6-stroke outline around it. Specifier's measure on the page (Chromium 153, `isPointInFill` and `isPointInStroke`): triangle 18.4 × 18.4, diamond 20.0 × 12.6, open arrow 15.05 × 15.0, small open arrow 12.25 × 12.2. Each of them also paints 1.05 to 2.3 beyond its contact point, onto the border of the node. Specifier's look at the same code: the half-open arrow reaches 4.3 from the link axis for 6.475, because its width was halved twice. | Decided: a size is the painted envelope, outline included. Not an owner question: the sources agree. M-2 and H-0 define head length and width as painted values. The M-00 sizes are the AM-1 marker boxes divided by 3.5 (15 × 15, 16 × 10, 13 × 13, 10 × 10); a marker box holds the whole paint, and AM-1 draws its paths inside it (hollow triangle: path 11.5 × 11 in a box of 14). Read as paths, the hollow triangle paints 5.27 strokes and 18.4 px across, above the 5.0 ratio of H-1 and the 17 px cap of H-2; and H-6 keeps an end out of its node. §2 states the rule. §8 gives the envelope and the path of each end, says how a width is measured for the half-open arrow and how an envelope is measured. No size changes: every length used for H-5, for the pill clearances and for the routes is unchanged, and no element, label or pill moves. Plates that change: the 13 that paint an open or hollow end (T-M2, T-M3, T-M4, T-M8, T-M9). The round-4 freeze of the two T-M9 plates ends, for the hollow diamond of the aggregation only. T-M1 and T-M10 keep their bytes. §10 now says that its two message-flow marks are path sizes and gives their painted size; nothing changes there. Why the build checks passed: `getBoundingClientRect()` and `getBBox()` return the path without its outline. Note for the referential author: M-2 names `getBoundingClientRect()`, which cannot measure an outlined end. Note for AN-L13a: the product markers must hold the outline inside the stated size, as AM-1 §3.2 draws them. Build list: `ROUND-5.md`. Sections changed: §2, §4, §8, §10. |
| F-28 | Review of round 4 (T-M5): the legend row ends at x 686; §11.1 (F-26) aligns it on x 696. Cause: `ROUND-4.md`, line B-14, said « x unchanged », and the row at HEAD leaves 10 px blank after its last swatch. F-26 gave the row a y and an alignment, not a layout. Specifier's look at the same row: each swatch is painted after its label (« Hausse ■ »); §11.1 gave no order inside an entry. | Decided: SPEC is the reference (`ROUND-4.md`, header) and line B-14 was wrong on x. §11.1 now authors the row. An entry is its swatch then its label, as §4 does for every legend of this file and as the `WaterfallChart` component paints it. Gaps 4 and 12, those of the component. The label « Total » ends on x 696 with no blank after it. Swatches on whole pixels. With the 08/12 metrics the row is x [526,696]. y [52,62] and baseline 61 are unchanged (F-26). Nothing else moves on the plate. Build list: `ROUND-5.md`. Sections changed: §11.1. |

## 13. Not covered

- T-M11 (A-01b exposure disposition in component cards): outside the lot list. §6 says it is authored together with T-M3; it needs its own specification once T-M3 is validated.
- T-M7 (schedule): not planned.
- Folded states, hover and interaction: not part of a static plate.

## 14. Owner questions for dossier DT

Questions 1 to 6 are in `DT-questions.md`. The stop-rule review of 08/12 adds one question (F-20). It is written here because this revision may not edit `DT-questions.md`; the text below is ready to be copied into it, in French as the dossier is.

Not turned into questions: D-1 352×198 against the referential's 352×154 is already question 1 (F-1); S-2 on the narrow plates is decided by the authority order (F-19) and is a note for the referential author; the reading of an end size (F-27) is decided by M-2, H-0 and the AM-1 marker boxes; the legend row of the waterfall (F-28) is a layout the specification had not authored.

To carry into `DT-questions.md` with question 7: reading time 14 minutes instead of 12; one more row in the mapping table (question 7, target T-M1, family A-01, pending corrections RD-20, RD-21, RD-22); recommended options 1-A, 2-A, 3-A, 4-A, 5-A, 6-A, 7-A.

> ## Question 7 — Bordure des cartes existantes
>
> **Planches** : `a01-large-statuts.png`, `a01-large-statuts-sombre.png`.
>
> **Contexte.** Le cadre de référence pose deux règles. Une carte existante garde la bordure par défaut. Toute bordure atteint un contraste de 3:1 avec la page. La bordure par défaut mesure 2,56:1 en thème clair et 2,33:1 en thème sombre. Les deux règles ne tiennent donc pas ensemble.
>
> Les cartes nouvelles et tierces dépassent le seuil : 5,9:1 et 7,6:1 en clair, 5,5:1 et 9,8:1 en sombre. Les deux planches montrent la bordure par défaut actuelle.
>
> **Question.** Quelle bordure retenez-vous pour les cartes existantes ?
>
> | Option | Conséquence |
> |---|---|
> | A. Garder la bordure par défaut | Aucune couleur ne change. Le seuil de 3:1 ne vise plus que les bordures qui portent un statut : nouveau et tiers. |
> | B. Assombrir la bordure par défaut jusqu'à 3:1 | Les cartes et les zones de toutes les figures d'architecture changent de bordure, en clair et en sombre. Les deux planches sont redessinées avec cette seule différence. |
>
> **Recommandation : A.** Le statut existant se lit par l'absence de mot et par la légende, pas par sa bordure. L'option B modifie toutes les figures d'architecture pour passer de 2,56:1 à 3:1.

Values behind option B, for the lot that would apply it: light about `#8494ab` (3.09:1 on the page), dark about `oklch(48% 0.016 250)` (3.01:1). They are indicative, computed on 08/12 from `roles.light.json` and `roles.dark.json`.
