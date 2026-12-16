# RD-01 — Round 3: stop rule, decision and round-4 build

Date 08/12/2026. Written by the plan author under PLAN §7.6: G3 refused RD-01 three times (`scratchpad/rev/pr434-g3.md`, `pr434-g3-r2.md`, `pr434-g3-r3.md`).

- Reviewed head: `c82b4682d` (PR #434). Base: `origin/rd-00-diagram-reference` (`4afd516ef`).
- Numbers below come from `tmp/diagram-reference/metrics.json`, run at `22e752a56`: 41 fixtures (22 rendered, 19 absent), 2 510 fail, 5 251 pass.
- « r3 » is the id of the finding in `pr434-g3-r3.md`. « new » is a defect the three reviews missed.
- Paths without a directory are in `packages/elements/tests/browser/diagram-reference/`.

## 1. Decision

1. The harness is kept. Its structure is not redesigned. One build round with a closed list (§3), then G3 against §6.
2. RD-01 delivers what D0 needs (§2). The rest goes to RD-01b (§4.2).
3. A measure that is wrong by construction and that D0 does not need is not repaired in this round. Its verdict becomes `na` with `notMeasured: true`, and D0 prints « non mesuré » (§4.1).
4. No criterion is waived, relaxed or moved to `expected-failures.json`. A not-measured criterion blocks every lot that lists it until RD-01b measures it.
5. Four points need the owner (§5). The conductor asks them in one message, before the build starts.

## 2. What D0 strictly needs from RD-01

1. PR #434 mergeable: every check green, and the `reference` job run to its last step on the runner.
2. Plates that can be checked: correct header, manifest in the CI artifact, `plates.mjs --verify` with zero mismatch.
3. Four parts whose files each hold at most 950 000 bytes of canonical JSON.
4. No `pass` and no `fail` by construction in a verdict D0 quotes. D0 quotes the `live-fit` verdicts at 412 and 1440, and at 360 when they differ.
5. `SEQ-1`…`SEQ-4` graded: RD-15 reads them in D0.
6. The five known defects of plan §2, each with a number:

| Plan §2 | Capture | Criterion | Today | After round 4 |
|---|---|---|---|---|
| Image 1, workflow heads | `a-02-workflow :: static-wide` | H-0 | fail, 31 × 25.97 on stroke 2.5 (nominal 10.5 × 8.8) | unchanged |
| Image 2, one card per row | `arch-hinted-narrow :: 412x915-light-live-fit` | W-3 | pass (rule inverted, R4-04) | fail, `perRow` 1 |
| Image 3, ERD nested SVG | `a-06-erd :: static-wide` | ERD-1, ERD-2 | `na` « no table » | pass or fail; plan §2 predicts fail |
| Image 4, data flow | `a-04-dataflow :: static-wide` | H-0, Y-CYL-1…3, Y-DOC | fail | unchanged |
| Image 5, lifecycle | `a-05-lifecycle :: static-wide` | H-0, Y-STA | H-0 fail; Y-STA `na` « no state symbol » | H-0 fail; Y-STA pass or fail |

Plan §2 gives heads of 32.9 × 27.6; the harness reads 31 × 25.97. The report says how each number is measured (ink box with or without the stroke), or writes `unknown`.

## 3. Round-4 build list

### 3.1 Rules for the builder

1. Do every row of §3.2, in order. Never stop to ask. A row that cannot be done as written: write `BLOCKED R4-nn`, the command and its output in `.rd-01-report.md`, then do the next row.
2. A row is done when its expected result is read in `metrics.json` with command A (§6.1). Paste the output line in the report.
3. No change under `packages/*/src/`. No new dependency, no `package.json` or lock file change. No Python. Nothing under `/tmp`. Never read `.env`.
4. Never change a tolerance, never remove a criterion. The only `na` you add are those of §3.2, with the reason text given.
5. Never edit `expected-failures.json` by hand: `capture.mjs --report --baseline` writes it.
6. Where plan §2 predicts a `fail` and you read a `pass`, keep the code and paste the evidence in the report.
7. Run `capture.mjs --build-only` before measuring. Then one final run. Commits made after that run touch only `expected-failures.json` and `.rd-01-report.md`.

### 3.2 Rows

| # | r3 | Where | Fix | Expected result |
|---|---|---|---|---|
| R4-01 | P1-1 | `packages/diagram-canvas/tests/layout/__references__/lifecycle-light.json:3`, `lifecycle-dark.json:3`, `packages/elements/tests/focus-state.test.ts:83-89` | `git checkout origin/rd-00-diagram-reference --` on the three files. | `git diff --stat origin/rd-00-diagram-reference HEAD` lists none of the three. Check `verify (test / shard 1)` green. |
| R4-02 | P1-6, P2-9 | `criteria.mjs:53`, `:58-64` | Code A: `na` sets `notMeasured` when its reason starts with « not measured »; `combine` returns that state when a listed rule holds it. | Command B prints only pairs of §4.1. |
| R4-03 | P1-3 | `criteria.mjs:385`; `capture.mjs:2442-2446` | `criteria.mjs:385`: `const reference = m.ratios.fit;`. `capture.mjs`: in `measurements.ratios` write `fit: step.name === "live-fit" ? headRatio : ratios["live-fit"]` and add `offFit: step.name !== "live-fit" && Number.isFinite(ratios["live-fit"])`. Leave `:2465-2471` as is. | H-4: `zoom:pass + zoom:fail` > 0 (was 0). `a-05-lifecycle :: 412x915-light-live-fit` and `:: 412x915-light-live-double` both fail (ratios 6.788 and 13.156, ± 0.01). `fit:nm` only on figures that produced no zoomed capture. |
| R4-04 | new | `criteria.mjs:1024`, `:1026` | `:1024`: `singleColumn: perRow === 1`. `:1026`: fail when `(r.singleRow && r.members >= 4)` or `(r.singleColumn && r.members >= 2)`; drop the first term. | W-3 on static and fit: 76 pass, 7 fail, 71 `na`. The 7 fails are `arch-hinted-narrow`. `a-01-architecture`: pass. |
| R4-05 | new | `criteria.mjs:865`; `capture.mjs:725` | `capture.mjs:725`: add `node.borderWorld = attrNum(first, "stroke-width") ?? 0;`. `criteria.mjs:865`: read `card.borderWorld` in place of `card.borderWidth` (three times). | D-1: no violation of kind `border` where `borderWorld` is 2 (was 452 violations, painted width compared with a world value). Paste the new count. |
| R4-06 | new | `criteria.mjs:1567-1569` | Code B: on a `live-half` or `live-double` capture, a criterion whose id is not `M-n`, `S-n` or `H-n` returns `na("graded at fit")`. | On zoomed captures: 0 pass and 0 fail outside M-, S-, H- (was 1 490, of which 53 P-2 fails by construction). |
| R4-07 | P1-6 a | `criteria.mjs:408`, after the `heads.length === 0` line | `if (classifyFamily(m.family, m.strokeClass) === "sequence") return na("not measured: the tip of a message is not read against its lifeline", {});` | H-6 on `a-03-sequence` and `sequence-5-participants`: 0 fail (was 20), `nm` on every capture that has a head. |
| R4-08 | P1-6 b | `criteria.mjs:317`, first line after `const heads` | `if (heads.length === 0) return na("no head measured", {});` then `if (classifyFamily(m.family, m.strokeClass) === "r7") return na("not measured: an r7 head is sized in world units", {});` | H-0 on families A-01 and M-nn: 0 pass, 0 fail (was 12 fails on `a-01-architecture` and `arch-12-cards-3-zones`). |
| R4-09 | P1-6 d, new | `criteria.mjs:708`, `:754`, `:768`, after each `items.length === 0` line | `if (m.variant?.startsWith("static")) return na("not measured: status paint is not read from the static SVG", {});` | K-2, K-5, K-6: `static:fail` 0 (was 24 each), `static:nm` 24 each. |
| R4-10 | new | `criteria.mjs:653`, after the `nodes.length === 0` line | `return na("not measured: the slant is read on the wrong pair of corners", { externals: nodes.length });` and delete the two lines that follow. Cause: `capture.mjs:822-825` reads the top edge as the slant. | Y-EXT: 0 fail (was 14), `nm` on the 14 static and fit captures of `a-04-dataflow` and `dataflow-all-kinds`. |
| R4-11 | P2-9 | `criteria.mjs:995` | Reason becomes `"not measured: no renderer publishes a layout diagnostic"`. | W-2: `nm` on every static and fit capture with six cards or more. |
| R4-12 | new | `criteria.mjs:586`, `:1471`, `:1480`, `:1491` | Reasons become `"not measured: end notes are not collected"`, `"not measured: no relation is collected"`, `"not measured: nesting is not collected"`, `"not measured: no layer colour is collected"`. | L-7, AM-2, AM-4, AM-7 (0 pass, 0 fail today): L-7 `nm` on every static and fit capture; the three AM rules `nm` on the static and fit captures of M-01…M-07 and M-13. |
| R4-13 | P2-1 | `capture.mjs:2460-2464`; `criteria.mjs:204` | `zoomEvidence` gains `zoomOutEnabled: zoomButtons["zoom-out"] === true` and `factors: offFit.map((c) => round3(c.zoom / fitZoom))`. `criteria.mjs:204`: fail when `zoomInEnabled === true` and no factor is ≥ 1.25. | Every `live-fit` M-3 evidence holds the three fields. The report states: « ×0.5: 0 capture of N, zoom-out disabled at fit », and the smallest and largest `live-double` factor. |
| R4-14 | P1-4 | `capture.mjs:584-587` | Kind from the painted tree. Replace the `.st-diagramState` test by `.st-diagramStateBox, .st-diagramStatePseudo` → `"state"`; add `[data-erd-card-surface]` → `"erd"` and `.st-diagramProcessBox` → `"process"`, after the `card` test. | On `static-wide`: WF-1 and WF-2 graded on `a-02-workflow`; Y-STA and LC-1 on `a-05-lifecycle`; ERD-1 and ERD-3 on `a-06-erd` (all `na` today). |
| R4-15 | P1-4 | `capture.mjs:881-899` | Layout box of a table. Live: `{ w: r.w, h: r.h }` (the wrapper box), no `el.style` test; the painted box stays `paintedBoxOf(svg)`. Static: `{ w: vb[2] * rootScale, h: vb[3] * rootScale }`, and the painted box is `box(el.querySelector("[data-erd-card-surface]"))`. | ERD-2: pass or fail on the static and fit captures of `a-06-erd` and `erd-6-tables` (14), never `na`. `a-06-erd :: static-wide`: plan §2 predicts fail for ERD-1 and ERD-2. |
| R4-16 | P1-5 | `capture.mjs:1738`, after the closing brace | Code C: collect `[data-sequence-label]`, `[data-sequence-participant-label]`, `[data-sequence-fragment-tag]` into `texts`. | P-7: pass or fail on the 14 static and fit captures of the two sequence fixtures. SEQ-4: pass or fail on their 10 fit captures (was `na` on 213). |
| R4-17 | P1-6 c | `capture.mjs:610-618` | Add to `LINE_ROLES`: `["body", ".st-diagramCard-body"]`, `["kicker", ".st-diagramZone-kicker"]`, `["title", ".st-diagramZone-title"]`. | D-2 `static:pass` > 0 (was 0 pass, 24 fail). ARCH-1 graded on static with at least one pass, or the evidence pasted. |
| R4-18 | P1-7 a | `capture.mjs:1104` | The leader list also takes every `polyline` without `data-scene-edge`, `data-scene-leader` and `data-flow-hit` whose `nextElementSibling` has `data-scene-label` (static), or which has the class `st-diagramSceneFigure-edge` (live). `occurrence`: the label's `data-scene-label`, else `null`. | L-2 no longer 213 pass of 213. `a-06-erd :: static-wide`: plan §2 predicts fail (« leader lines »), with `leaders` not empty in the evidence. |
| R4-19 | P1-7 c | `capture.mjs:957` | Add `kind === "erd"` to the condition, as a fourth alternative beside `card`, `zone` and `node.isStep`. | X-T1 and ERD-7: pass or fail on the 10 fit captures of `a-06-erd` and `erd-6-tables` (`na` today). Plan §2 predicts fail (« tokens without fallback »). |
| R4-20 | new | `capture.mjs:631-632`; `criteria.mjs:1072-1093` | Keep the scroll test for kinds `card` and `zone`. For the other kinds set `node.clipped = false` and `node.scrollBox = { sw, sh, ow, oh }`. P-2 evidence gains `boxClipNotMeasured`: the count of nodes with a `scrollBox`. | P-2: 0 violation `clipped-box` on the eight workflow, data flow, lifecycle and ERD fixtures (was 275; none on a card fixture). Cause `unverified` in a browser: see §4.2. |
| R4-21 | P2-6 | `capture.mjs:2138`, `:2491` | Call `disposeChromiumHome(chromiumHome)` at both places. | After a run, no profile directory of the run is left under `tmp/`. Delete the old ones (32 directories, 519 MB). |
| R4-22 | P2-2 | `capture.mjs:2253` | `record.profile`: the `profileRefs` of every scene of the fixture dossier, joined with ` + `. Absent when the fixture has no scene. | In `plates.manifest.json`: 0 plate whose `profile` contains « not specified » (was 135 of 135). |
| R4-23 | P2-2 | `plates.mjs:44`, `:56-60`, `:63`, `:152`; `assemble-face-to-face.mjs:284` | One exported constant `HEADER_H = 56`, used at the four places. Line 1, left, x 12: « CIBLE — file ». Line 2, right-aligned at width − 12: the « RENDU ACTUEL » text. `composePlate` throws, naming the plate, when a text is wider than the plate − 24. | Manifest `headerHeight` 56. No header text over another on `plates/a-02-workflow-412.png` and `plates/a-06-erd-412.png` (open both). |
| R4-24 | P2-4 | `capture.mjs:2261-2266`; `assemble-face-to-face.mjs:215-226` | The six fixtures without a dossier (`m-08`…`m-12`, `b-07`) get `status: "no-scene"`, no `refusal`, no plate. `--gate` accepts `no-scene` for these six ids only. | 13 fixtures `absent`, 6 `no-scene`. No plate prints « ABSENT » for the six. |
| R4-25 | P2-3 | `assemble-face-to-face.mjs:56-61`, `:361-404` | Code D: pack the 33 family fixtures only, light theme only; 412 plates first, then 360, then 1440; continuation files per part. Dark plates and the plates of the 8 stress fixtures are still written, listed in the manifest and verified; they are in no part. | Every file ≤ 950 000 bytes. Each `dossier-part-N.json` holds every 412 plate of its families. The assembler prints one line per file: name, bytes, plate ids. |
| R4-26 | P2-5 | `.github/workflows/diagram-reference.yml:80-84` | Add `tmp/diagram-reference/plates.manifest.json` and `tmp/diagram-reference/expected-failures.candidate.json` to the paths. | Both files are in the artifact of the run. |
| R4-27 | P1-2 | `capture.mjs:60`, `:2528-2550`; `diagram-reference.yml:71-74` | New option `--baseline-out <file>`: the baseline writer writes to that file. The CI block becomes, in this order: `--report --baseline-out tmp/diagram-reference/expected-failures.candidate.json`, `assemble-face-to-face.mjs`, `plates.mjs --verify`, `--gate --cached`. | The `reference` job reaches `--gate` on the runner (it has never run past its label step: 22 s). See §5.3 when the gate differs between runner and workstation. |
| R4-28 | P2-8 | `.rd-01-report.md:3`, `:17`, `:93`, `:98`, `:101`, `:102` | Rewrite the report from the final run. Its numbers section is the pasted output of commands A and B, of the assembler and of `--verify`. No number typed by hand. Remove « Not pushed », contract `/1`, `plates.mjs` as guarded, and every « fixed » of a row that §4.2 defers. | A reviewer who runs A and B on the CI artifact reads the same lines. |

### 3.3 Code

Code A — `criteria.mjs:53` and `:58-64`:

```js
const na = (reason, extra = {}) => verdict(null, { reason, ...(String(reason).startsWith("not measured") ? { notMeasured: true } : {}), ...extra });

export function combine(results) {
  const verdicts = Object.fromEntries(results.map((r, i) => [i, r?.verdict ?? "na"]));
  const failing = results.filter((r) => r?.verdict === "fail");
  if (failing.length > 0) return bad({ ...verdicts, sub: failing.map((r) => r.evidence) });
  const unread = results.filter((r) => r?.evidence?.notMeasured === true);
  if (unread.length > 0) return na("not measured: a listed rule is not measured in this capture", { ...verdicts, sub: unread.map((r) => r.evidence.reason) });
  if (!results.some((r) => r?.verdict === "pass")) return na("no applicable sub-criterion", { sub: Object.values(verdicts) });
  return ok(verdicts);
}
```

Code B — `criteria.mjs:1567-1569`:

```js
const ZOOM_GRADED = /^[MSH]-\d/;
export function runCriteria(measurements) {
  const zoomed = /live-(half|double)/.test(measurements.variant ?? "");
  return Object.fromEntries(CRITERIA.map(({ id, check }) => [id, zoomed && !ZOOM_GRADED.test(id) ? na("graded at fit", {}) : check(measurements)]));
}
```

Code C — `capture.mjs`, after line 1738:

```js
for (const t of [...root.querySelectorAll("[data-sequence-label], [data-sequence-participant-label], [data-sequence-fragment-tag]")]) {
  if (t.closest("[data-scene-occurrence]") !== null) continue;
  const value = String(t.textContent ?? "").trim();
  if (value === "") continue;
  const ctm = screenOf(t);
  const size = round3((attrNum(t, "font-size") ?? 0) * (ctm ? Math.hypot(ctm.a, ctm.b) : scale));
  texts.push({ value, owner: null, role: "sequence-text", size, paintedSize: size, chrome: false, clipped: false, wordSplit: false });
}
```

Code D — packing, in `assemble-face-to-face.mjs`:

1. A fixture is packed when its id starts with `a-01`…`a-07` (part 1), `c-01`…`c-06` (part 2), `m-01`…`m-13` (part 3), `b-01`…`b-07` (part 4). Any other fixture has no part.
2. Its packed plates: light 412, light 1440, and light 360 when the 360 verdicts differ from the 412 ones (rule already in the file).
3. Order inside a part: the 412 plates in referential order, then the 360 plates, then the 1440 plates.
4. `dossier-part-N.json` takes plates in that order while its canonical JSON stays ≤ 950 000 bytes. The rest goes to `dossier-part-N-suite-1.json`, then `-suite-2`, same order, same limit.
5. A plate that exceeds the limit alone: exit 1, naming the plate.
6. Remove the per-plate « family » key (`:365`) and the comparison at `:388`.

## 4. Deferred, and what D0 says about it

### 4.1 Reported « non mesuré » in D0

D0 prints « conforme » or « non conforme » only from a `pass` or a `fail`. For a verdict with `notMeasured` it prints « non mesuré » and the reason. When a family has no fail and one of its listed criteria is not measured, its verdict line reads « conforme sur les critères mesurés ; non mesuré : ids ».

| Criterion | Families | Captures | Reason |
|---|---|---|---|
| H-0 | A-01, M-01…M-07, M-13 | all | r7 heads are sized in world units; the table is not scaled to the painted stroke |
| H-4 | any | a figure that has no second zoom | the « between display scales » half is not compared |
| H-6 | A-03 | all | the tip is not read against a lifeline or an activation bar |
| K-2, K-5, K-6 | any with a status | static | status paint is not read from SVG attributes |
| Y-EXT | A-04 | static, fit | slant read on the wrong corners |
| W-2 | any with ≥ 6 cards | static, fit | no layout diagnostic is published; the ratio half is not graded yet |
| L-7 | all | static, fit | end notes are not collected |
| AM-2, AM-4, AM-7 | M-01…M-07, M-13 | static, fit | relations, nesting and layer colours are not collected |
| ERD-4 | A-06 | static, fit | cardinality markers are not read |
| X-T1 | A-03, A-05; static of A-02, A-04, A-06 | as listed | no paint sample is read |
| SEQ-4 | A-03 | static | P-1 has no page in a static SVG |
| family criteria | any | any | a rule they list is not measured: through `combine`, or directly (ERD-7 reads X-T1) |

Also printed in D0, outside the table:

- M-3: « zoom ×0.5 : inatteignable, le cadrage est le plancher du zoom ; zoom avant atteint : ×min à ×max ». See §5.2.
- P-2 on A-02, A-04, A-05, A-06: « rognage des boîtes peintes en SVG : non mesuré ».
- M-08…M-12 and B-07: « non mesuré : aucune scène spécifiée ». No plate.
- M-1: graded. Requests attempted during the page load are not counted (r3 P2-7).

### 4.2 RD-01b

RD-01b is the lot of `AMENDMENT-A02.md` §4 (status PROPOSED). The rows below are added to its scope. No lot of plan §7.2 whose criteria list holds a row of §4.1 opens before RD-01b is merged.

| r3 | Work | Rule |
|---|---|---|
| P1-6 a | H-6 on A-03 | target = activation bar, else lifeline; tip read from `data-edge-tip` |
| P1-6 b | H-0 on r7 | expected painted size = table row of the world stroke × (painted stroke ÷ world stroke), ± 0.5 px |
| P1-6 d | K-2, K-5, K-6 on static | read `fill` and `stroke` attributes of the status shapes |
| new | Y-EXT | slant = offset between the two ends of a slanted side, in world units; nominal `min(14, 12 % of W)` in world units |
| P1-7 b | labels declared and not painted (`a-02-workflow`, `workflow-2-lanes-5-steps`: 2 static, 0 live) | criterion N-3 of A-02 |
| P2-4 | scenes for M-08…M-12 and B-07; left half « cible proposée, non validée » from `spec/diagram-reference/missing-targets/plates/`; for C-*, the refusal of a `chart` section (`unknown section kind "chart"`) beside the placeholder refusal | plan §4.4 |
| P2-7 | count the requests aborted by the interception; M-1 fails when the count is not zero | `capture.mjs:2171-2180` |
| P2-9 | W-2 ratio half | graded; the diagnostic half stays not measured |
| new | H-4 between display scales; ERD-4 markers; L-7 end notes (`capture.mjs:1250`); X-T1 on A-03, A-05 and static; AM-2, AM-4, AM-7 collectors; AM-2 joins the zoom-graded ids | — |
| new | P-2 box clip on SVG-painted nodes | confirm the cause in a browser, then test the inner SVG ink box against the wrapper box |
| §5.1 | label guard limited to relaxations | if the owner chooses it |

## 5. Owner

One message, sent by the conductor before the round-4 build starts. The build does not wait for the answer; R4-27 and G3 do.

### 5.1 The label

Facts: the repository has no label « diagram reference change » (labels: the defaults and « anatomy change »). The `reference` job of #434 stops at its guard in 22 s (`diagram-reference.yml:46-59`). The workflow reads the label as the owner's approval of a change of baseline, criterion, capture code, fixture or target. The harness has never run on a runner.

The conductor never creates or applies this label on its own decision. It asks:

> PR #434 (RD-01, banc de mesure des diagrammes) : le job CI `reference` s'arrête à sa garde d'étiquette. L'étiquette « diagram reference change » n'existe pas dans le dépôt ; le workflow la lit comme ton approbation d'un changement de baseline, de critère, de code de capture, de fixture ou de cible.
> 1. Crée l'étiquette et pose-la sur #434, ou réponds « fais-le ». Elle approuve la baseline de départ : 2 510 échecs reproduits et 5 251 réussites à ce jour, chiffres régénérés au tour 4 et écrits dans le corps de la PR. Elle ne vaut pas accord de fusion.
> 2. Pour les lots suivants, chaque PR qui retire ses entrées de la baseline déclenchera la même garde. Choix : (a) tu poses l'étiquette sur chaque PR ; (b) la garde ne s'applique plus au retrait d'entrées et reste exigée pour tout ajout d'échec attendu et tout changement de critère, de capture, de fixture ou de cible. Recommandation : (b), livré dans RD-01b.

If the owner answers « fais-le », the conductor runs `gh label create "diagram reference change"` and `gh pr edit 434 --add-label "diagram reference change"`, and records the owner's sentence in Track. The `labeled` event re-runs the job.

Before asking for the merge, the conductor updates the PR body: commit of the run, count of expected failures and of expected passes, the §4.1 table. If the count of expected failures differs from the one the owner saw, the conductor gives both numbers in the merge request.

### 5.2 Reduced scope of D0, and M-3

Same message:

> 3. D0 peut être produit sur RD-01 avec un périmètre réduit : les cinq défauts connus sont mesurés, et douze lignes de critères sont affichées « non mesuré » (liste jointe, §4.1 de ROUND-3.md). Aucun critère n'est levé : les lots qui en dépendent attendent RD-01b. Choix : (a) D0 sur RD-01, avec cette liste ; (b) D0 après RD-01b. Recommandation : (a).
> 4. Le référentiel M-3 demande une capture au zoom ×0.5. La figure ne descend pas sous son cadrage (`DiagramSceneFigure.svelte:903`) : cette capture ne peut pas exister. Choix : (a) M-3 devient « cadrage, et zoom avant le plus proche de ×2, au moins ×1.25 » ; (b) un lot ajoute un zoom arrière sous le cadrage. Recommandation : (a).

Until the owner answers point 4, M-3 stays as written and D0 prints the M-3 line of §4.1.

### 5.3 Baseline of record

The baseline of record is the one the runner produces. When `--gate` passes on the workstation and fails on the runner for the same commit, the builder downloads `expected-failures.candidate.json` from the artifact and commits it byte for byte as `expected-failures.json`, in a commit that changes nothing else. The report names the criteria that differ and the count. The builder does not edit a criterion to remove the difference.

## 6. Exit criteria for the next G3

### 6.1 Commands

A — counts per criterion and capture class (`nm` = not measured):

```sh
node -e 'const m=require("./tmp/diagram-reference/metrics.json");const c={};for(const r of m.results)for(const k of r.captures)for(const[id,v]of Object.entries(k.verdicts||{})){const z=/live-(half|double)/.test(k.variant)?"zoom":k.variant.startsWith("static")?"static":"fit";const o=(c[id]=c[id]||{});const key=z+":"+(v.verdict==="na"&&v.evidence&&v.evidence.notMeasured===true?"nm":v.verdict);o[key]=(o[key]||0)+1}for(const id of process.argv.slice(1))console.log(id,JSON.stringify(c[id]))' H-0 H-4 H-6 K-2 K-5 K-6 Y-EXT W-2 W-3 L-2 L-7 D-1 D-2 P-2 P-7 X-T1 SEQ-4 ERD-1 ERD-2 ERD-7 AM-2 M-3
```

B — the not-measured set:

```sh
node -e 'const m=require("./tmp/diagram-reference/metrics.json");const s={};for(const r of m.results)for(const k of r.captures)for(const[id,v]of Object.entries(k.verdicts||{})){if(v.verdict==="na"&&v.evidence&&v.evidence.notMeasured===true){const z=/live-(half|double)/.test(k.variant)?"zoom":k.variant.startsWith("static")?"static":"fit";const key=id+" | "+r.family+" | "+z;s[key]=(s[key]||0)+1}}for(const k of Object.keys(s).sort())console.log(k,s[k])'
```

### 6.2 Criteria

1. Every check of #434 is green on the final head, `reference` and `verify (test / shard 1)` included. The `reference` job is re-run once on that head and is green twice.
2. `git diff --stat origin/rd-00-diagram-reference HEAD -- 'packages/*/src'` lists `packages/diagram-canvas/src/presentation/sequence.ts` only. The diff holds no `package.json`, no lock file, and none of the three files of R4-01.
3. Each row R4-01…R4-28 has its expected result in the report, as a pasted line of command A, of the assembler or of `--verify`. A row marked `BLOCKED` fails the round.
4. The five lines of the §2 table read as their last column says.
5. Command B prints only pairs of §4.1. A pair outside the table is reported to the plan author; the builder does not fix it.
6. `metrics.json` of the CI artifact: `elements.commit` is the commit of the run. Later commits touch only `expected-failures.json` and `.rd-01-report.md`.
7. Every number in `.rd-01-report.md` equals the files of the CI artifact. The reviewer re-runs A and B on the artifact.
8. Plates: `plates.manifest.json` is in the artifact; `headerHeight` 56; no `profile` « not specified »; `plates.mjs --verify` reports zero mismatch and as many plates as the manifest lists.
9. Parts: every `dossier-part-*.json` ≤ 950 000 bytes; no dark plate and no stress-fixture plate in a part; every 412 plate of a family is in `dossier-part-N.json`.
10. `P-3` passes on `arch-narrow-428-five-zones` (static-wide and the five fit captures).
11. No Chromium profile directory left under `tmp/` after the run.
12. The owner has answered §5.1 point 1. Points 2 to 4 unanswered do not block G3: points 3 and 4 block D0, point 2 blocks the first later lot that removes baseline entries.

G3 reviews this list and nothing else from the earlier rounds. A defect outside it that makes a quoted D0 verdict false is a new P1; any other new defect goes to RD-01b.
