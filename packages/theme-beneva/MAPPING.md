# Beneva → Sentropic theme mapping (provenance ledger)

Measured-clone of **Beneva** (beneva.ca — the largest mutual insurer in Canada,
born from the 2020 merger of La Capitale and SSQ Assurance, headquartered in
Québec City). Every value below is either MEASURED from Beneva's public site
(computed CSS in a real browser, 2026-12-09) or flagged **à confirmer** when
Beneva has no measured equivalent on the sampled pages and a coherent value
was derived to honour the brand identity.

## Sources
- Home: `https://www.beneva.ca/fr` · Inner (form): `https://www.beneva.ca/fr/assurance-vie-sante/formulaire`
  · Inner (product): `https://www.beneva.ca/fr/assurance-habitation-qc` — measured
  2026-12-09 in headless Chrome (CDP 9333): computed styles, stylesheet `:root`
  custom properties, CDP mouse hover and keyboard-Tab `:focus-visible` probes.
  No login, no form submission. Full evidence (selectors per value, screenshots
  at 1440 and 412): `scratchpad/theme-beneva/MEASURE.md`.
- **SAV correction (2026-12-09):** the previous version of this theme was built
  on a green `#00a651` / `#0a3d22` / Inter palette that the owner flagged as
  resembling Beneva "not at all". The live site is **violet**: its own tokens
  `--primary` / `--violet` are `#4B009B`, the colour of buttons, headings,
  prose text and the footer. Everything green is gone; no green value remains
  measured-settled anywhere below (the site's `--green*` tokens survive only as
  data-vis accents, category7).

## Colour mapping

| Sentropic role | Value | Source |
| --- | --- | --- |
| `action.primary` | `#4b009b` | MEASURED `--violet`/`--primary`; computed `rgb(75,0,155)` on `button#menuConnexionTriggerDesktop`, `button#edit-actions-submit`, product CTAs (all pages) |
| `action.primaryHover` | `#361972` | `--violet-dark`/`--violet-925` token; measured hover keeps `#4b009b` unchanged, so the hover *role* stays **à confirmer** |
| `action.primaryText` | `#ffffff` | MEASURED white text on the violet buttons |
| `text.primary` | `#4b009b` | MEASURED prose/heading colour: `h1` inner + product, `h2.cp-section-title__title`, `h3.h5`, `p.body--sm`/`p.body--lg`, product `main p` |
| `text.secondary` | `#404040` | MEASURED `--dark` = `rgb(64,64,64)`: field text (`input#edit-prenom`, `select#edit-province`) and `label.form-required` |
| `text.muted` | `#737373` | Derived: `--gray-medium-light #8c8c8c` darkened in HSL steps to AA on white (3.36:1 → 4.74:1) — **à confirmer** |
| `text.link` | `#4b009b` | MEASURED: only violet and white link colours exist on sampled pages; nav hover measured violet |
| `surface.default` | `#ffffff` | MEASURED white of fields (`input#edit-prenom`) and cards (`.cl_card-product`); `createComponent` fills fields from `surface.default`, so the measured grey page sits in `subtle` |
| `surface.subtle` | `#f0f0ef` | MEASURED `--gray`; computed `body` background `rgb(240,240,239)` (the violet tint token `--violet-100 #f1ebf7` is used for secondary hovers/tag fills) |
| `surface.raised` | `#ffffff` | MEASURED white of cards (`.cl_card-product`) and fields |
| `surface.inverse` | `#4b009b` | MEASURED `footer#layout-footer` background + home hero panel |
| `border.subtle` | `#d9d9d9` | MEASURED token `--gray-light`/`--gray-alto` |
| `border.strong` | `#666666` | MEASURED `--gray-dove`; computed input border `rgb(102,102,102)` |
| `border.interactive` | `#4b009b` | MEASURED keyboard focus outline colour (see Signatures) |
| `action.danger` / `feedback.error` | `#c6252a` | MEASURED token `--error`/`--red-dark` (5.68:1 on white, AA as-is); error *rendering* not triggered (no submission) |
| `feedback.success` | `#487f45` | Derived AA from `--success-icon #69ab65` (2.76:1 → 4.78:1) — **à confirmer** |
| `feedback.warning` | `#9f6c0c` | Derived AA from `--yellow-dark #f2ba52` (1.76:1 → 4.54:1) — **à confirmer** |
| `feedback.info` | `#4b009b` | Brand violet (Beneva's info-ish colour, not blue) — role **à confirmer** |
| data-vis 1–8 | `#4b009b`, `#361972`, `#7840b4`, `#8f60c1`, `#fbcf65`, `#88bae5`, `#69ab65`, `#c6252a` | All MEASURED site tokens (`--violet*`, `--yellow`, `--blue`, `--green-dull`, `--error`); the arrangement is a proposal — **à confirmer** |

## À confirmer

- `action.primaryHover` `#361972` — token measured (`--violet-dark`), but the
  measured button hover leaves the fill unchanged at `#4b009b`.
- Secondary-action hover fill `#f1ebf7`, card hover tint `#f1ebf7` — the
  outline-pill specimen and product-card `hover:bg-blue` class were not
  computed in hover state.
- `feedback.success` `#487f45` / `feedback.warning` `#9f6c0c` / `text.muted`
  `#737373` — AA-darkened derivations of measured tokens (see table).
- `feedback.info` = brand violet — Beneva publishes no info hue.
- Tabs / breadcrumb / pagination / alert / accordion / toggle anatomy — no
  specimen on the three sampled pages (selectors searched, none matched);
  colours and sizes that could be grounded in measured link/label/type values
  were, the rest is carried over from the previous theme.
- Radius `lg` 16px — interpolated; measured steps are 0 / 4px / 8px / pill.
- Focus outline **offset** 2px — width (3px) and colour measured, offset not read.
- Prose-link hover underline — nav hover measured underline-less violet.
- Spacing exact steps, shadow specs (measured cards/buttons/inputs carry
  **none**; soft shadows kept for generic raised roles), motion easing, z-index,
  `disabledOpacity` — not tokenised in sampled computed styles; Sentropic base kept.
- `font.mono` — mono is not part of the Beneva brand; Sentropic stack kept.
- Data-vis arrangement — coherent proposal from measured tokens, not an
  official Beneva scale.

## Typography
- `font.sans`: `'matter-regular', sans-serif` — MEASURED on `body`, prose and fields.
- `font.display`: `'matter-semibold', 'suisse_worksmedium', sans-serif` — MEASURED:
  h1 in matter-semibold (70px inner/product, 90px hero), section subtitles in
  suisse_worksmedium (42px). Each Matter cut is a separate family face
  (computed weight 400); `matter-medium` carries buttons and labels (18px).
- `font.mono`: Sentropic base stack kept (**à confirmer** — not part of the brand).
- Sizes measured: body 22px/26.4px; prose 18px/24.75px; h3 28px; field 16px;
  label 18px/20px; button 18px (header) and 20px (submit). CTAs are sentence
  case (NOT uppercase), footer subtitles are the uppercase exception.
- Names only; no binaries.

## Signatures anatomiques
- `field.style: "outline"` — boxed white field, 1px solid `#666666`
  (`--gray-dove`), 4px radius, 16px padding, 51px high (all MEASURED on
  `input#edit-prenom` / `select#edit-province`).
- `focus.strategy: "outline"`, width **3px**, colour `#4b009b` — MEASURED with
  keyboard Tab (`:focus-visible` on the province select: `3px solid rgb(75,0,155)`);
  offset 2px **à confirmer**. Buttons show only a 2px transparent border at rest.
- `radius`: `none: 0` (vignette cards square), `sm: 4px` (fields), `md: 8px`
  (product cards `.cl_card-product`), `lg: 16px` (**à confirmer**), `pill: 999px`
  (buttons measured at 100px/9999px — fully pill).
- Buttons: violet pill, white matter-medium text; header 44px high
  (11px × 24px padding), submit 60px (16px × 24px). Hover fill measured unchanged.
- Secondary specimen: white pill, violet border/text (`a.skip--link.button`).
- Cards: white, **borderless and shadowless**; vignette cards transparent/square.
- Header: transparent over the page/hero, 100px (`--header-height`), white nav
  on dark heroes turning violet on hover; logo wordmark `#4b009b` on light,
  white on dark (see Asset).
- Footer: solid `#4b009b` band, white text, 1px `rgba(255,255,255,0.2)` top rule.
- Density follows the measured 44px / 60px control heights.
- Select chevron redrawn in `#666666` with the measured 40px right gutter
  (site asset `chevron--down__grey.svg`).

## Asset officiel
- Beneva violet `#4b009b`, dark violet `#361972`, page grey `#f0f0ef`, ink
  `#404040`, white `#ffffff`.
- Logo (from the live assets, fills read in the SVG files):
  `logo-beneva.svg` — single fill `#4B009B` (light header);
  `logo-beneva-white.svg` — single fill `#FFF` (dark hero). Do not redraw.
- No logo binary is bundled in this package; only colour + font *names* are referenced.
