# R7 rendering decisions and evidence

## Owner questions

* **Mixed weights.** Keep equal heads per stroke weight (recommended) or use one absolute size and lose proportionality. The new emphasis scene measures two directed 5 px links at 21.143 × 17.714 world units each, alongside a 14.8 × 12.4 regular head when open.
* **Family scope.** Process, flow (including dataflow and numbered flows), state, sequence and workflow are **not covered** by the architecture head and stroke contract. Keep their existing sizing pending family-specific fixtures and arrival checks (recommended), or migrate each family to the architecture contract. Some paths still size or clamp heads at paint zoom. Sequence has a dedicated painter. ArchiMate retains its own notation.
* **Phone fit.** Keep two cards per row with internal scrolling (recommended, 30 November) or reflow to one. Two 460-wide cards and even the minimum 96 gap need 457.2 CSS px at 0.45 before padding. Card aspect stays fixed. The measured 1.575 CSS px stroke exceeds both proposed minima. The choice between 1.05 and 1.25 remains open.
* **Label placement.** Keep wrapping and sliding with extra leaf spacing (recommended and implemented). Automatic uncomposed layouts budget up to 96 extra units along rows and 24 across rows, with a 76-unit minimum content inset at default stroke and radius (61 for arrival plus 15 clearance). Authored gap hints and caps still apply. The alternative is to reserve space only on a demonstrated conflict. The desktop request fit falls from 0.62 to 0.51 and text from 11.16 to 9.18 CSS px. The sibling-zone gutter stays 96 under S375. If an authored list still cannot fit, retain its full text on a leader (recommended) or disclose it behind a count.
* **Overview text deviation.** Retain the 8 CSS px floor (recommended for now) or keep 18 world units at 0.30 and accept 5.4 CSS px. The two open desktop overviews use 27.2031 world units. Row 07 remains partial.
* **Docking deviation.** Allow aligned offsets on constrained faces (recommended) or add bends to reach the exact centre at the opposite end. D8876 remains the target. All 24 counts are locked independently.
* **Q1 scope.** Keep strict R7 dossier validation for fields the schema supports, with permissive standalone export and live readers (recommended for compatibility), or reject every incomplete card in every entry point. The legacy generic@1 schema forbids presentation extensions and can supply only a title. Full generic@2 cards require a kicker, title and description. Row 21 stays partial pending that decision.
* **D-7.** Keep folding enabled and defer the optional no-fold mode (recommended), or add the opt-out and reclaim the toggle space in both hosts.

## Current result

The [evidence table](TRACE.md) records 25 of 59 requirements met on the assigned baseline and 46 of 59 on this branch within the stated architecture scope. Rows 06, 07, 13, 21 and 41 remain partial. Rows 47–53 and 59 are staged or deferred. All 164 reference labels per palette sit on their own routes. Longer authored lists can require callouts. Exact centre arrivals rose from 117 to 137 of 190, including 21 to 22 on the open desktop lab and 4 of 4 on both open styles layouts. Live automatic legends collapse to an icon. Authored keys retain their positions and static export keeps its strip. See [all 24 layouts](README.md). Owner approval remains outstanding.

## Reading the evidence

**D** refers to [the December 2 revision](../r7-plan-converge/index.html) by source line, **Q** to [the six answers](../r7-plan-converge/answers-2026-12-02.yaml), **S** to [the requirements](../../../spec/SPEC_EVOL_DIAGRAM_R7_REQUIREMENTS.md) by line, **R** to the December 15 recap §3.1 A, lines 237–247. Quotes retain the source language. The December 16 order takes precedence. PRs identify the introduction of a behaviour or the last working implementation. A retained feature has no regression origin.

I rebuilt diagram-core and diagram-canvas from **a585bdc79**. I rendered both fold states at 1440 × 900 and 390 × 844 using the shipped registry, default SVG text measurement and the figure width as target width. G is the governance page without its optional scenario overlay (28 cards, ten containers), L the synthetic fold-click lab (60 cards, ten containers, 39 links), A the request-path demo, C the same data with compact v2 presentation, Sx the mixed-style connector fixture and E its directed emphasis variant. G and L are the two Q4 references. A, C, Sx and E isolate known failures. No client scene is needed.

Ratios use the length of the routed polyline divided by Manhattan distance between its docks. The December 16 browser study used an inset frame and browser text measurement. Its C-equivalent main run reached 10.7× at 1440 and 14.7× at 390. The values below come from the fresh export run. The distinction matters because label placement can change the path **after** layout reports zero conflicts. An absent audit is a failure. Layout, controls, authoring and release decisions are distinguished below. A still image cannot establish editability or approval.

## Connectors

| ID and owner requirement | Target and decision status | Main rendered at a585bdc79 | Origin | Lot | Check or milestone |
|---|---|---|---|---|---|
| 01 R01 “Trait de 3,5 pour un bord de carte de 2” D8786 | 3.5 / 2 = 1.75 | A 1.5 / 2, C 3.5 / 2 | #329 2872f4394 opt-in, #342 321d6fa05 | Paint | r7-contract stroke |
| 02 R02 “Épaisseur minimale du lien sur téléphone” | 1.575 CSS px inferred from 3.5 × 0.45. 1.05 vs 1.25 unresolved (R §3.1 A). CI uses the stricter candidate | A open 0.533, L open 1.05 | #323 0c3295982 and #374 afde9eda4 | Fit | r7-contract minimum |
| 03 R03 “les scaler avec le diag” D8787 | Architecture only, head and shaft scale together at 3.5 and 5 | C desktop 11.5–23.87 world for 3.5, phone 8–35.2. E folded desktop 8–27.419 at 5 | #356 3a9c148a8, #374 27a8e1790, #391 f5a9dd077 | Paint | r7-contract H-1/H-4 |
| 04 R04 “Pointes de taille égale” | Architecture only, same dimensions for like strokes within one drawing, no per-edge clamp | G open desktop 6.5–49.33. E open desktop lengths 6 and 6.5 at 5 | #356 3a9c148a8 | Paint | r7-contract H-3 |
| 05 R05 “Dernier segment suffisamment visible” | Architecture H-5, straight arrival ≥3 head lengths, tip at dock | Sx open minimum 1 head even before rounding | #356 3a9c148a8 | Routes | r7-contract H-5/H-6 |
| 06 R06 “Libellés posés sur les traits” D8876, D9710 | Pill centred on own straight, no leader | A phone 0/6 flagged on-route, C 6/6 | #330 794f0d56a, #391 e4eb6df11 opt-in | Routes | r7-contract L-1 |
| 07 R07 “Texte des libellés à l’échelle” S333 | 18 world and ≥8 CSS px. Partial at 0.30, where G and L render 27.2031 world (8.161 CSS px) | A phone 18 × .355 = 6.39, C 19.39 × .421 = 8.16 | #329 e5128228c, #391 bc81217ac | Paint | r7-contract font and overview exceptions |
| 08 R08 “Coudes arrondis” S326 | Rounded shared path, 16 from #356 replaces initial radius 12, capped at short bends | A six polylines, C six paths | #329 2a02cf8e7 and #356 3a9c148a8 | Paint | connectorPath, r7-contract bends |
| 09 R08 “séparation des tracés” S356 | 24 between independent parallel runs, turns, ports and heads | L open reports 18 conflicts desktop, 76 phone including borders. No folded phone report | #329 1be357323, #374 a3571b852 | Routes | routeSpacing, r7-contract spacing |
| 10 S356 “link to border” | 15 world, except the docking leg and perpendicular boundary crossings | G folded phone audit absent, C desktop arrival turns at 25, G at 5.75 | #374 a3571b852, #391 621536b8d | Routes | r7-contract clearance |
| 11 R08 “gouttière unique” S372 | One fixed 96 gap on either axis between sibling zones. Diagnose saturation | G phone opened 96, A phone ingestion to processing 72 | #329 2872f4394 opt-in | Routes | routeSpacing, r7-contract gutters |
| 12 R09 “Lien mis en valeur à 5” D9397 S415 | Architecture only, 5, closed emphasis word, no custom paint. Supersedes S415 value 3.5 | Sx critical path 5, other paths 3.5. E has two directed 5 links per layout | #356 3a9c148a8 retained | Paint | r7-contract emphasis, connector registry |
| 13 R10 “au centre des cartes” D8876 | Automatic side centre, symmetric spaced slots for multiple ports | C open phone 5/6 targets centred, G folded phone 2/10 | #329 2872f4394 and #391 621536b8d | Routes | r7-contract exact docks per layout |
| 14 R11 “flèches r7 à l’échelle” D8877 | R7 by default on automatic full architecture as on compact. Authored full-size compositions retain their layout unless explicitly styled. Preserve typed painters | A 0/6 r7, C 6/6 | #329 2872f4394 | Paint | r7Mode, r7-contract modes |
| 15 “label pill border” #440 owner 10 Dec | Own stroke width and ink, including emphasis | C 1 / 3.5 = .286, Sx critical 1 / 5 | #277 f8dbdaf92 then #342 321d6fa05 | Paint | r7-contract border |
| 16 “Le tracé est calculé par la bibliothèque” D8876 | Labels do not send a link around the drawing | C open 9.42× and 10.80×, G folded 40.24× and 34.28×, L open 69.07× and 14.06× | #383 a04b5f4cc, #391 621536b8d | Routes | r7-contract per-layout detour (+0.0005 rounding) |
| 17 S329 “solid, dashed, dotted” and “arrow, none” | Closed registry, preserve dash and direction | Sx four edges, three heads, one unheaded emphasis, two dash patterns | #329 e5128228c retained | Paint | r7-contract styles |
| 18 S384 “source = initiateur” | Target gets head, opt-in lint for mismatched initiator | A starts Client app → Gateway. Direction lint cases passed | #329 2872f4394 retained | Preserve | conventions |
| 19 S400 “Pas d'acronyme opaque” | Zone tag explanation, opt-in diagnostic | Opaque and allowed tag cases passed | #329 2872f4394 retained | Preserve | conventions |

## Cards and layout

| ID and owner requirement | Target and decision status | Main rendered at a585bdc79 | Origin | Lot | Check or milestone |
|---|---|---|---|---|---|
| 20 D8885 “barre d'accent, icône, sur-titre, titre, description, filet, pied” | Full atomic card and origin footer | G desktop 28/28 footers, 38 kickers including containers. A zero kickers | #250 9788ca671, #330 794f0d56a | Cards | r7-contract anatomy |
| 21 Q1 A “Refuser à la construction” D8890 | Q1 requires construction refusal. R7 dossier builds reject missing required fields. Legacy generic@1 accepts title only. Standalone and live readers remain permissive | A renders seven cards without kicker, four containers with only a title. Standalone export is permissive | #330 794f0d56a, #359 69769139f | Cards | dossier validation |
| 22 D8885 “460 × 200, angles droits, icône de 70” | Square, 2-unit outline, 70 icon on full card | G desktop 28 boxes 460 × 200, icon scale 1.09375 × 64, stroke 2 | #250 9788ca671 retained | Preserve | diagram-anatomy, r7-contract sizes |
| 23 D8885 “Repliée ... même taille ... +” | Closed wrapper complete with toggle, same aspect as atomic card | G folded three 460 × 201 and two 460 × 200, five kickers | #384 2f6289939 | Cards | r7-contract folded |
| 24 D8885 “Toutes les cartes à la même taille” | Fixed anatomy at both widths. Compact only on request | G open phone seven heights 198–333.16 at 352 wide. A 460 × 200 both, C 352 × 154 both | #388 f70bbba0b | Fit | r7-contract aspect |
| 25 S06 “corps centré sous le titre” D8885 | Compact body centred, small 352 × 154 | Sx five middle body anchors | #308 f8111e065 retained | Preserve | diagramCardModel |
| 26 S07 “Pas de centrage” D8885 | Full title and footer start aligned | G desktop title x92 and footer x16, start anchors | #314 c65fd03c1 retained | Preserve | diagram-card-parity |
| 27 S267 “Titre sur une ligne” D9232 | Prefer one line, icon optional, report overflow and preserve full accessible text | G 38 title runs desktop, 59 on phone. Full titles in descriptions | #388 f70bbba0b | Fit | diagramCardModel, r7-contract sizes |
| 28 S04 “Gris alternés” D9544 | Alternate levels, category tint in both themes | G nested frames and 28 cards, category2 border on Rôles et mandats | #308 f8111e065, #367 e8fca2816 | Preserve | r7-contract images, categoryTone |
| 29 D8791 “réserver les cartes rectangulaires a des composants” | Process steps use their own family, no component substitution | G 28 component cards, no process shapes | #364 5f9bfcaea retained | Preserve #452 | family guard, process |
| 30 S05 D8898 “Dépliement interactif” | Recalculate positions and arrows on each container click | G 5→38 nodes, L 4→70 and 6→39 edges | #265 909d517f7, #267 de7fd72b6 | Preserve | liveFoldLayout, host fold tests |
| 31 S08 D9138 “sauf le chemin principal” | Authored opening state, ordinary +/- button only on containers, unchanged hover | A final preset keeps Request path open and folds three children | #314 c65fd03c1, #410 f8a3e10bb | Preserve | DiagramSceneFigure.dossierPreset |
| 32 S09 S299 “plancher” D8898 | Desktop .30–.62, phone .45 minimum on 16 Dec for automatic architecture with link relations. Explicit Tout voir can fit below floor | G .62→.30 desktop, .348→.30 phone. A phone .366→.355 | #323 0c3295982, #388 f70bbba0b | Fit | r7-contract zoom, fitToWindow |
| 33 S428 D8898 “ajustement complet” | Refit on fold and resize, window fit, scroll within frame below readable scale | G desktop .62→.30, open drawing pans. A phone zoom falls below .45 | #314 c65fd03c1, #331 b5b1473e0 | Fit | fitToWindow, DiagramSceneFigure |
| 34 D8793 “deux cartes sœurs par rangée” | 9:16 phone frame with pairs, preserve anatomy | L phone z2a five rows of two. A seven cards in three pairs and a singleton | #388 f70bbba0b, #428 ae3aea555 | Fit | narrowCards, r7-contract rows |
| 35 D8898 “72 en vertical, 96 en horizontal” | Leaf minima. Default architecture adds up to 96 along rows and 24 across rows for pills | L first two columns 96 apart in z1a, G first channel 72 vertical. H2 alignment suite passed | #355 58602017b, #357 101ab47b3 | Routes | h2/grid, zone-fill-and-stretch |
| 36 S476 “bandes, colonnes périphériques, piles” | Honour authored hints, recompute on fold | H2 grid, stack, peripheral and fold-plan cases passed | #327 8f3feabdd | Preserve | h2/reference-gates |
| 37 S493 D8793 “16:9 en target” | Desktop target frame 16:9, ±2% on composed reference, no pinned coordinates | H2 aspect and gutter tests passed. G natural ink 5736 × 2839, not a constrained H2 plate | #327 8f3feabdd | Preserve | h2/aspect |
| 38 S505 “ISO r7 v10” | Live constraint layout and r7 styling, no hand-edited paths | C fits but has a 9.42× desktop loop | #391 bc81217ac | Routes | r7-contract, h2/reference-gates |
| 39 S283 “Libellé d'inclusion localisable” | Preserve localised fallback | A generated “Request path → Ingestion · includes” and “· inclut” | #314 c65fd03c1 retained | Preserve | DiagramSceneFigure |

## Legend, dossier and wider decisions

| ID and owner requirement | Target and decision status | Main rendered at a585bdc79 | Origin | Lot | Check or milestone |
|---|---|---|---|---|---|
| 40 D8907 S344 “Une seule légende, facultative” | Zero or one, current styles only, hide for one style, no duplicate role key | G none. Sx one right key, four entries open and two folded | #342 61f1959c2, #366 2a96c84ef separate role panel | Legend | linkLegend, host connectors |
| 41 D8794 “dans un coin” | Top or bottom, left or right, outside flow, fold to icon. Supersedes right strip | Sx right strip x1366 y0, no icon control in export | #356 e53923b38 | Legend | SVG legend count, Svelte right anchor and summary toggle |
| 42 D8916 “Les diagrammes sont repliables” S540 | Live dossier, SVG for export, print and fallback only. No static-only mode | The readme-overview fold-click benchmark passed. Exports alone expose no live controls | #330 794f0d56a, #385 5636124e1 restored live path | Preserve | dossier live browser, fold-click-perf |
| 43 D8916 “taille naturelle” | No page enlargement or horizontal page scroll, internal scroll at legibility floor | G capped at .62 folded, .30 open. SVG declares pan when oversized | #374 a3571b852, #380 f2154d198 | Fit | r7-contract, host viewport |
| 44 D8790 “matrice de statuts ... un couloir par composant” | Two reusable timeline views | 29 timeline test cases passed across the two components | #389 114f7a3ae | Preserve | StatusMatrixTimeline, SwimlaneTimeline |
| 45 S442 D8925 “Trois couches” | Semantic input, layout and style separate, common Svelte/Vue/SVG geometry | Same A document produces two presentations and six links each | #318 bdbddd859 | Preserve | projectedChainFold, host connectors |
| 46 S458 “export draw.io statique” | One state including bent paths | G export 38 vertices and ten edges | #317 f5e6672fd | Preserve | toDrawio |
| 47 Q2 D8796 “A+C ... double rendu” | Current live engine first, progressive switchable WebGL under same graph. No immediate WebGL default | Six scenes use the current engine. Zero WebGL canvases in export | #318 bdbddd859, #387 c3acba7d0 decision | Editing programme | host parity, separate WebGL acceptance |
| 48 D8925 “éditables, re-raccordables” | Edit, pin and reconnect, explicit autolayout only | Five reference views are readers. No authoring controls in the exports | #370 0e02ecffc pivot, #387 c3acba7d0 E1 | Editing programme | E1 authoring acceptance outstanding |
| 49 D8925 “à plusieurs et avec l'IA” | Shared edits across documents after diagram editing | No collaboration controls in these six readers | #387 c3acba7d0 E2/E3 | Editing programme | E2/E3 acceptance outstanding |
| 50 D8798 S555 “Quatre cibles” | Engram per family. Svelte and Vue first, Preact and Angular follow | Two existing live diagram hosts. No four-host parity result | #265 909d517f7, #267 de7fd72b6 | T1 programme | host parity, T1 outstanding |
| 51 S126 Q5 C D8799 “Deux lots ArchiMate” | Parallel work, standard shapes and colour, respect authored layout, dedicated painter | Zero ArchiMate substitutions on G and L. Separate notation suite applies | #444 9e3bbde8c, #446 3f39d3931, #458 a585bdc79 | Preserve | ArchiMate Sparx tests |
| 52 D8801 “lecture et écriture + repli” | Separate BPMN integration via bpmn-js | Zero BPMN shapes in architecture reference views | #387 c3acba7d0 family plan | BPMN programme | BPMN editing acceptance outstanding |
| 53 S524 “Panneaux comparés, annotations” | Comparison panels and annotations as a separate family | Zero comparison panels in the two reader scenes | #316 50b554f38 N2 | N2 programme | N2 acceptance outstanding |
| 54 S03 D8800 “architecture simple” | Library scope, proxy remains client-owned. No client content here | Six public or synthetic inputs, no proxy | #316 50b554f38 | Preserve | fixture allow-list |
| 55 S01 S570 S589 D8803 “revenir au validé” | Show before and after, identify changes and open work, no release without explicit GO | Main passed 175 targeted cases with two todos despite visible drift | #316 50b554f38, #387 c3acba7d0 | Gate | r7-contract |
| 56 Q3 A D9755 “Trois verrous” | Assertions, whole diagrams in both themes × widths × folds, per-requirement trace citing images | Existing 84-state spacing test passed with G and L detours outside its coverage | #329 2872f4394, #387 c3acba7d0 | Gate | r7-contract |
| 57 Q4 A D9760 “Les deux, chacune dans son rôle” | G for cards, L for density, routing, folds and timing | 28 atomic G cards and all 39 L links rendered | #383 4843d16d0, #387 c3acba7d0 | Gate | r7-contract, fold-click-perf |
| 58 Q6 B “tu gardes ca dans une archive” | Extract only aligned work, no wholesale recovery or copying | Clean worktree at a585bdc79. Existing drafts are separate Git histories | #387 c3acba7d0 | Preserve | reviewed Git diff |
| 59 REQ-R7-25 “sans pli” S540 | Deferred (D-7, non prévu). Optional foldable false would reclaim 66 on cards and 86 on zones | G and L support folding. No opt-out tested | #316 50b554f38 | Deferred | D-7 owner decision outstanding |

## Integration boundaries

The low-level scene and SVG APIs accept `legacyConnectors: true` for historical DC-2a comparisons of unstyled full cards. Normal readers default to R7. The live hosts use the loaded font to wrap labels. The SVG replay uses pinned font advances. For saved generic@1 dossiers, the reader also accepts a pre-R7 companion when both views exactly match a fresh legacy render. It draws from the current scene. Explicit styles and compact anatomy still select R7. For more than two links between two cards, the channel solver spreads parallel tracks before placing labels. The dense-label suite checks up to 18 links.

* H-5 checks three straight head lengths after the bend in the automatic reference layouts. Fixed H2 grids keep their authored corridors. In a 72-unit gap the router reserves up to 57 units before rounding the bend, leaving 15 at the opposite wall. The H2 example A regression checks callouts at e4 and e5, zero spacing conflicts and zero obstructed routes.

* #440 at 26182d8fa supplies useful world-unit dimensions and the pill rule. Its remaining short-run clamp and gutter expansion violate the current instructions. #441 at 6bf31b697 contributes only the idea of width-first portrait fit.
* #433 and #434 supply H-1 through H-6 and the principle of measuring painted geometry. The reference set here is deliberately the December 2 set plus the four diagnostic fixtures. No expected-failure bank is used.
* #452 merged into main at 477325c8a. Its process cards and Focus process and dataflow digests are preserved here. #456 owns workflow paint zoom, #453 adds navigation and #457 concerns ArchiMate sheets.
* D8925, D8798–8802 and Q2 describe staged product work. A passing r7 rendering test must never be counted as acceptance of a WebGL editor, collaboration, BPMN authoring, or a new framework host.
