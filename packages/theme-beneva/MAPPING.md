# Beneva → Sentropic theme mapping (provenance ledger)

Measured-clone of **Beneva** (beneva.ca — the largest mutual insurer in Canada,
born from the 2020 merger of La Capitale and SSQ Assurance, headquartered in
Québec City). Every value below is either MEASURED from Beneva's public site
(computed CSS in a real browser, 2026-12-09) or flagged DERIVED / **à confirmer**
when Beneva has no measured equivalent on the sampled pages and a coherent
value was inferred to honour the brand identity. Derived values are marked
**DERIVED — à confirmer** wherever they appear; no derived value is presented
as measured.

## Sources
- Home: `https://www.beneva.ca/fr` · Inner (form): `https://www.beneva.ca/fr/assurance-vie-sante/formulaire`
  · Inner (product): `https://www.beneva.ca/fr/assurance-habitation-qc` — measured
  **2026-12-09** in headless Chrome (CDP 9333): computed styles, stylesheet `:root`
  custom properties, CDP mouse hover and keyboard-Tab `:focus-visible` probes.
  No login, no form submission. Full evidence (selectors per value, screenshots
  at 1440 and 412): `scratchpad/theme-beneva/MEASURE.md`; raw dumps (same date):
  `tmp/theme-beneva-measure/measure-raw.json`, `probe2-raw.json`,
  `probe3-raw.json`, `probe4-raw.json`.
- **SAV correction (2026-12-09):** the previous version of this theme was built
  on a green `#00a651` / `#0a3d22` / Inter palette that the owner flagged as
  resembling Beneva "not at all". The live site is **violet**: its own tokens
  `--primary` / `--violet` are `#4B009B`, the colour of buttons, headings,
  prose text and the footer. Everything green is gone; no green value remains
  measured-settled anywhere below (the site's `--green*` tokens survive only as
  data-vis accents, category7).

## Colour mapping

All MEASURED rows were measured **2026-12-09** on the pages cited. Every row
names its selector and page, or is marked DERIVED.

| Sentropic role | Value | Source (selector · page · date, or derivation) |
| --- | --- | --- |
| `action.primary` | `#4b009b` | MEASURED `--violet`/`--primary`; computed `rgb(75,0,155)` on `button#menuConnexionTriggerDesktop`, `button#edit-actions-submit`, product CTAs · home, inner, product · 2026-12-09 |
| `action.primaryHover` | `#4b009b` | MEASURED unchanged on hover: CDP mouse hover 1.1s on `button#edit-actions-submit.webform-button--submit.button--primary` ("Envoyer", inner form page), recomputed background still `rgb(75,0,155)`; same result on `button#menuConnexionTriggerDesktop.cl_button--primary` ("Me connecter") · inner · 2026-12-09 (evidence: `tmp/theme-beneva-measure/probe3.mjs` `hover()` + `probe3-raw.json` `hoverSubmit`/`hoverLogin`). (`#361972` `--violet-dark` is a palette/data-vis step only, not a hover.) |
| `action.primaryText` | `#ffffff` | MEASURED white text (`color: rgb(255,255,255)`) on the same violet buttons · home, inner, product · 2026-12-09 |
| `action.secondary` | `#ffffff` | MEASURED outline-pill fill on `a.skip--link.button` ("Sauter au contenu") · inner · 2026-12-09 |
| `action.secondaryText` | `#4b009b` | MEASURED violet text on `a.skip--link.button` · inner · 2026-12-09 |
| `action.secondaryHover` | `#f1ebf7` | DERIVED `--violet-100` tint — the specimen's hover state was not computed — **à confirmer** |
| `text.primary` | `#4b009b` | MEASURED prose/heading colour: `h1` inner + product, `h2.cp-section-title__title`, `h3.h5`, `p.body--sm`/`p.body--lg`, product `main p` · all pages · 2026-12-09 |
| `text.secondary` | `#404040` | MEASURED `--dark` = `rgb(64,64,64)`: field text (`input#edit-prenom`, `select#edit-province`) and `label.form-required` · inner, home · 2026-12-09 |
| `text.muted` | `#666666` | DERIVED text-role assignment of the MEASURED token `--gray-dove #666666` (home `:root`, 2026-12-09; also the measured input border, inner) — 5.74:1 on white and 5.04:1 on page `#f0f0ef`, AA on both surfaces. No muted-text specimen was sampled; the role assignment is **à confirmer** |
| `text.inverse` | `#ffffff` | MEASURED white text on `footer#layout-footer` · home, inner · 2026-12-09; white nav links `header nav a.js-preset-menu--main` on the dark hero · home · 2026-12-09 |
| `text.link` | `#4b009b` | MEASURED: only violet and white link colours exist on sampled pages; nav hover measured violet (`a.js-preset-menu--main`, CDP hover) · inner · 2026-12-09 |
| `surface.default` | `#ffffff` | MEASURED white of fields (`input#edit-prenom` · inner) and cards (`.cl_card-product` · product) · 2026-12-09; `createComponent` fills fields from `surface.default`, so the measured grey page sits in `subtle` |
| `surface.subtle` | `#f0f0ef` | MEASURED `--gray`; computed `body` background `rgb(240,240,239)` · all pages · 2026-12-09 (the violet tint token `--violet-100 #f1ebf7` serves derived secondary-hover/tag fills) |
| `surface.raised` | `#ffffff` | MEASURED white of cards (`.cl_card-product` · product) and fields (inner) · 2026-12-09 |
| `surface.inverse` | `#4b009b` | MEASURED `footer#layout-footer` background · home, inner · 2026-12-09; home hero right panel · home · 2026-12-09 |
| `surface.overlay` | `rgb(0 0 0 / 0.5)` | DERIVED black at 50% — no modal specimen is recorded in MEASURE.md — **à confirmer** |
| `border.subtle` | `#d9d9d9` | MEASURED stylesheet token `--gray-light`/`--gray-alto` · home `:root` · 2026-12-09 |
| `border.strong` | `#666666` | MEASURED `--gray-dove`; computed input border `rgb(102,102,102)` on `input#edit-prenom` · inner · 2026-12-09 |
| `border.interactive` | `#4b009b` | MEASURED keyboard focus outline colour (`:focus-visible` on `select#edit-province`) · inner · 2026-12-09 (see Signatures) |
| `action.danger` / `feedback.error` | `#c6252a` | MEASURED stylesheet token `--error`/`--red-dark` · home `:root` · 2026-12-09 (5.68:1 on white, AA as-is). Token measured only: its use on destructive actions and any error *rendering* are UNVERIFIED (no form submission was triggered; MEASURE.md, "Not measured") |
| `feedback.success` | `#487f45` | DERIVED AA darkening of the MEASURED token `--success-icon #69ab65` (home `:root`, 2026-12-09) (2.76:1 → 4.78:1 on white) — **à confirmer** |
| `feedback.warning` | `#9f6c0c` | DERIVED AA darkening of the MEASURED token `--yellow-dark #f2ba52` (home `:root`, 2026-12-09) (1.76:1 → 4.54:1 on white) — **à confirmer** |
| `feedback.info` | `#4b009b` | DERIVED brand-violet assignment (Beneva publishes no info hue) — **à confirmer** |
| `status.pending` / `processing` / `completed` / `failed` | `#9f6c0c` / `#4b009b` / `#487f45` / `#c6252a` | DERIVED from the feedback roles above — no status specimen was sampled — **à confirmer** |
| tag / badge anatomy | violet-tint fill / violet fill, white text | DERIVED — no tag or badge specimen exists in MEASURE.md; fills reuse MEASURED tokens (`--violet-100`, `--violet`), geometry is carried over — **à confirmer** |
| data-vis 1–8 | `#4b009b`, `#361972`, `#7840b4`, `#8f60c1`, `#fbcf65`, `#88bae5`, `#69ab65`, `#c6252a` | All MEASURED site tokens (`--violet*`, `--yellow`, `--blue`, `--green-dull`, `--error`; home `:root` · 2026-12-09); the arrangement is a DERIVED proposal, not an official scale — **à confirmer** |

## À confirmer

- Secondary-action hover fill `#f1ebf7`, card hover tint `#f1ebf7` — the
  outline-pill specimen (`a.skip--link.button`, inner) and product-card
  `hover:bg-blue` class were not computed in hover state.
- `surface.overlay` `rgb(0 0 0 / 0.5)` — no modal specimen measured.
- `feedback.success` `#487f45` / `feedback.warning` `#9f6c0c` — AA-darkened
  derivations of measured tokens (see table). `feedback.info` and the four
  `status.*` roles are derived assignments; `text.muted` `#666666` is a
  derived text-role assignment of the measured `--gray-dove` token.
- Error/destructive usage of `#c6252a` — stylesheet token measured, usage
  unverified (no submission).
- Tag/badge anatomy and status colours — derived, no specimen sampled.
- Tabs / breadcrumb / pagination / alert / accordion / toggle anatomy — no
  specimen on the three sampled pages (selectors searched, none matched);
  colours and sizes that could be grounded in measured link/label/type values
  were, the rest is carried over from the previous theme.
- Radius `lg` 16px — interpolated; measured steps are 0 / 4px / 8px / pill.
- Focus outline **offset** 2px — width (3px) and colour measured, offset not read.
- Focus on inverse surfaces: `focus.inverseColor` `#ffffff` is DERIVED (white
  is 11.85:1 on the measured violet inverse surface, where the 3px violet
  outline would be 1:1). No inverse-context focus specimen was measured, and
  the pinned `focusOf` resolver (`packages/tokens/src/component.ts`) reads
  only `strategy | width | offset | color | inset` — `inverseColor` compiles
  to `--st-focus-inverseColor` but reaches NO anatomy leaf (verified: the
  built `focus` anatomy carries no inverse channel, the `:focus-visible`
  outline/boxShadow stay violet). Consumers on violet surfaces must apply
  `var(--st-focus-inverseColor)` themselves until the builder ships an
  inverse-focus channel (out of scope for this theme package).
- Prose-link hover underline — nav hover measured underline-less violet.
- Spacing exact steps, shadow specs (measured cards/buttons/inputs carry
  **none**; soft shadows kept for generic raised roles), motion easing, z-index,
  `disabledOpacity` — not tokenised in sampled computed styles; Sentropic base kept.
- Motion `slow` 500ms — DERIVED step. MEASURE.md records only the 0.2s
  outline-offset transition (fields, inner) and the 0.3s header-button
  transition; no 500ms transition was measured.
- `font.mono` — mono is not part of the Beneva brand; Sentropic stack kept.
- Data-vis arrangement — coherent proposal from measured tokens, not an
  official Beneva scale.
- Contract limitations of the pinned `createComponent` (0.16.1):
  - Heading typography: `TypographyRolesInput` has no heading role
    (`control | field | label | link` only), and `.st-typography` headings set
    no `font-family` — `--st-font-display` / `--st-font-section` are emitted
    but not consumed (see Typography). Only `typography.control` (buttons),
    `typography.field`, `typography.label` and `typography.link` reach anatomy.
  - `buttonSecondary.borderWidth` (measured 4px) is encoded as a token
    (`--st-buttonSecondary-borderWidth`) but the secondary resolver consumes
    colours only; the rendered secondary border width still follows the
    shared control border width.
  - `focus.inverseColor` compiles to `--st-focus-inverseColor` but the
    focus resolver consumes the single `color`; consumers on inverse
    surfaces must apply the override themselves.
  - The outline field branch draws its borders from `border.subtle`
    (`#d9d9d9`); the measured specimen border `#666666` is carried by
    `border.strong` / `field.underlineColor`. No outline-branch border-colour
    channel exists in the pinned builder.

## Typography
All measured 2026-12-09; families are *names only* (no binaries bundled).
- `font.sans`: `'matter-regular', sans-serif` — MEASURED on `body`, prose and fields (`input#edit-prenom`).
- `font.display`: `'matter-semibold', sans-serif` — MEASURED h1 (70px inner/product,
  90px hero `h1.cp-home-banner__title`) and h3 (`h3.h5` home, 28px).
- `font.section`: `'suisse_worksmedium', sans-serif` — MEASURED as a DISTINCT
  role (never a fallback after matter-semibold): section titles
  `h2.cp-section-title__title` home (42px) and hero side title
  `h2.cp-home-banner__menu-title` home (22px).
- `font.mono`: Sentropic base stack kept (**à confirmer** — not part of the brand).
- Control type: MEASURED header button `button#menuConnexionTriggerDesktop`
  matter-medium 18px / 18px, letter-spacing −0.18px → `typography.control`
  size `1.125rem`, lineHeight `"1"` (= 18px exactly), letterSpacing `"-0.18px"`.
  Shared-control approximation (documented): the submit specimen measures
  20px / 24px, −0.5px (`button#edit-actions-submit`, inner); the single
  control role follows the header button.
- Sizes measured: body 22px/26.4px; prose 18px/24.75px; h3 28px; field 16px;
  label 18px/20px; button 18px (header) and 20px (submit). CTAs are sentence
  case (NOT uppercase), footer subtitles are the uppercase exception.
- Rendering limitation (pinned `createComponent` 0.16.1): `TypographyRolesInput`
  (`packages/tokens/src/component.ts:24`) supports only
  `control | field | label | link` — there is NO heading role, and the shared
  `.st-typography` heading rules (`packages/components-react/src/styles.css`,
  `.st-typography--display/h1/h2/h3…`) set size/weight/spacing but NO
  `font-family`, so headings inherit the body font. `--st-font-display`
  (matter-semibold, measured h1/h3) and `--st-font-section`
  (suisse_worksmedium, measured h2 section titles) are therefore EMITTED but
  not consumed by any heading component today: rendered headings read the
  inherited body stack (`matter-regular`), not their measured cut. The two
  tokens stay as the measured brand record for a future builder heading role;
  the gap is structural (builder contract), not a token error.

## Signatures anatomiques
All measured 2026-12-09 unless marked DERIVED.
- `field.style: "outline"` — boxed white field, 1px solid `#666666`
  (`--gray-dove`), 4px radius, 16px padding, 51px high (all MEASURED on
  `input#edit-prenom` / `select#edit-province`, inner). Encoded in the
  compiled anatomy: shared `density.md` carries the field geometry
  (controlHeight `3.1875rem` = 51px, paddingBlock/Inline `1rem` = 16px) and
  `field.radiusTop/radiusBottom` pin the measured 4px. Border-colour
  limitation: see À confirmer.
- `focus.strategy: "outline"`, width **3px**, colour `#4b009b` — MEASURED with
  keyboard Tab (`:focus-visible` on the province select, inner:
  `3px solid rgb(75,0,155)`); offset 2px **à confirmer**. Buttons show only a
  2px transparent border at rest. Inverse-surface override: `inverseColor`
  `#ffffff` DERIVED (**à confirmer**, see À confirmer).
- `radius`: `none: 0` (vignette cards square), `sm: 4px` (fields), `md: 8px`
  (product cards `.cl_card-product`), `lg: 16px` (**à confirmer**), `pill: 999px`
  (buttons measured at 100px/9999px — fully pill).
- Buttons: violet pill, white matter-medium text; header 44px high
  (11px × 24px padding — encoded via `buttonDensity.md`), submit 60px
  (16px × 24px — `buttonDensity.lg`). Hover fill MEASURED unchanged `#4b009b` (inner).
- Secondary specimen: white pill, violet text, **4px** violet border
  (`a.skip--link.button`, inner; border width encoded as
  `buttonSecondary.borderWidth` token — contract limitation applies).
- Cards: white, **borderless and shadowless**; vignette cards transparent/square.
- Header: transparent over the page/hero, 100px (`--header-height`), white nav
  on dark heroes turning violet on hover; logo wordmark `#4b009b` on light,
  white on dark (see Asset).
- Footer: solid `#4b009b` band, white text, 1px `rgba(255,255,255,0.2)` top rule.
- Select chevron redrawn in `#666666` with the measured 40px right gutter
  (site asset `chevron--down__grey.svg`).
- Motion: `fast` 200ms (field outline-offset, MEASURED inner) and `normal`
  300ms (header-button transition, MEASURED) are measured; `slow` 500ms is
  DERIVED (**à confirmer**) — MEASURE.md contains no 500ms transition.

## Asset officiel
- Beneva violet `#4b009b`, dark violet `#361972`, page grey `#f0f0ef`, ink
  `#404040`, white `#ffffff`.
- Logo (from the live assets, fills read in the SVG files):
  `logo-beneva.svg` — single fill `#4B009B` (light header);
  `logo-beneva-white.svg` — single fill `#FFF` (dark hero). Do not redraw.
- No logo binary is bundled in this package; only colour + font *names* are referenced.
