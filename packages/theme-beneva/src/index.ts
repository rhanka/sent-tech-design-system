import { createComponent } from "@sentropic/design-system-themes";
import type { TenantTheme } from "@sentropic/design-system-themes";

/**
 * Beneva (beneva.ca — the largest mutual insurer in Canada, born from the 2020
 * merger of La Capitale and SSQ Assurance, headquartered in Québec City) theme
 * for the Sentropic token structure.
 *
 * Re-measured 2026-12-09 in a real browser from the public site
 * (https://www.beneva.ca/fr, /fr/assurance-vie-sante/formulaire and
 * /fr/assurance-habitation-qc; computed CSS + the site's own `:root` tokens).
 * Beneva today is VIOLET, not green: the site token `--primary` / `--violet`
 * (#4B009B) is the colour of primary buttons, headings, prose text and the
 * footer. The previous green palette (#00a651) matched nothing on the live
 * site and has been replaced wholesale. We only reference font *names*
 * (matter-regular / matter-medium / matter-semibold / suisse_worksmedium),
 * never font binaries. Sources and the full mapping table are in MAPPING.md.
 *
 * Beneva colour reference (measured, light theme):
 *   Beneva violet (action / CTA / brand)  #4b009b   --violet / --primary, buttons, footer, headings, prose; measured hover keeps this fill unchanged
 *   Beneva violet dark                    #361972   --violet-dark / --violet-925 (darkest palette step, data-vis; NOT a hover)
 *   Beneva violet mid                     #7840b4   --violet-700
 *   Beneva violet soft                    #8f60c1   --violet-600
 *   Beneva violet tint                    #f1ebf7   --violet-100 (subtle fill)
 *   Page background                       #f0f0ef   --gray, computed body background
 *   Field/label ink                       #404040   --dark, inputs and labels (rgb(64,64,64))
 *   Muted text                            #666666   derived text-role assignment of measured --gray-dove; ≥4.5:1 on white and on #f0f0ef (role à confirmer)
 *   Field border                          #666666   --gray-dove, measured input border rgb(102,102,102)
 *   Subtle border                         #d9d9d9   --gray-light / --gray-alto
 *   Danger / error                        #c6252a   --error / --red-dark
 */

// --- Beneva raw colour palette (measured from live beneva.ca, 2026-12-09) --
const benevaColor = {
  // The Beneva brand colour is its violet — primary CTAs, links, headings,
  // prose text and the footer band all carry it (site token --violet/--primary).
  violet: {
    primary: "#4b009b", // --violet / --primary — CTA fill, footer, headings, prose, links
    dark: "#361972", // --violet-dark / --violet-925 — darkest palette step (data-vis; measured button hover stays #4b009b)
    mid: "#7840b4", // --violet-700
    soft: "#8f60c1", // --violet-600
    tint: "#f1ebf7" // --violet-100 — subtle violet-tinted fill
  },
  white: "#ffffff", // --white — raised/card surface, field fill, text on violet
  // Ink scale: prose and headings are set in the brand violet; form text and
  // labels are measured --dark grey (#404040).
  ink: {
    primary: "#4b009b", // measured prose/heading colour rgb(75,0,155)
    secondary: "#404040", // --dark rgb(64,64,64) — field text and labels
    muted: "#666666" // derived text-role assignment of measured --gray-dove #666666 — 5.74:1 on white, 5.04:1 on page #f0f0ef (role à confirmer)
  },
  // Neutral greys are the site's --gray family (slightly warm, not green-tinted).
  grey: {
    subtle: "#f0f0ef", // --gray — measured page background rgb(240,240,239)
    border: "#d9d9d9", // --gray-light / --gray-alto — subtle border token
    strong: "#666666" // --gray-dove rgb(102,102,102) — measured input border
  },
  // System tokens as declared by the site stylesheet: --error #C6252A (AA on
  // white as-is), --success-icon #69AB65 and --yellow-dark #F2BA52 darkened in
  // HSL 5% steps to AA on white for text use (derived, à confirmer); info
  // leans on the brand violet (Beneva's own info-ish colour, à confirmer).
  system: {
    danger: "#c6252a", // --error / --red-dark (measured stylesheet token, AA on white)
    success: "#487f45", // derived AA from --success-icon #69ab65 (à confirmer)
    warning: "#9f6c0c", // derived AA from --yellow-dark #f2ba52 (à confirmer)
    info: "#4b009b", // brand violet — Beneva leans on violet, not blue (à confirmer)
    yellow: "#fbcf65", // --yellow (data-vis accent token)
    blue: "#88bae5", // --blue (data-vis accent token)
    greenDull: "#69ab65" // --green-dull / --success-icon (data-vis accent token)
  }
} as const;

// --- foundation (Beneva-specific values) ------------------------------------
const foundation = {
  color: {
    // The Sentropic "blue" role family (action / primary / link) is mapped onto
    // the Beneva VIOLET scale — the Beneva primary action IS violet #4b009b.
    blue: {
      10: benevaColor.violet.tint, // #f1ebf7 --violet-100 lightest tint
      60: benevaColor.violet.primary, // #4b009b primary action (Beneva violet CTA)
      80: benevaColor.violet.dark // #361972 --violet-dark darker palette step (not the hover role: measured hover unchanged)
    },
    // Beneva has no separate cyan/accent; the Sentropic "cyan" accent slot is
    // mapped onto the violet mid scale (the brand's own secondary steps).
    cyan: {
      10: benevaColor.violet.tint, // #f1ebf7 --violet-100
      50: benevaColor.violet.mid, // #7840b4 --violet-700
      70: benevaColor.violet.dark // #361972 --violet-dark
    },
    // Sentropic "slate" role family mapped onto the Beneva --gray/--dark scale.
    slate: {
      0: benevaColor.white, // #ffffff --white
      10: benevaColor.grey.subtle, // #f0f0ef --gray page background
      20: benevaColor.grey.border, // #d9d9d9 --gray-light hairline
      60: "#8c8c8c", // --gray-medium-light
      80: benevaColor.ink.secondary, // #404040 --dark primary form ink
      90: "#000000" // --black
    },
    feedback: {
      success: benevaColor.system.success,
      warning: benevaColor.system.warning,
      error: benevaColor.system.danger,
      info: benevaColor.system.info
    }
  },
  // Beneva sets its UI in Matter (measured families matter-regular /
  // matter-medium / matter-semibold, each a separate face) with Suisse Works
  // Medium for section titles. The two heading families are DISTINCT roles,
  // never one fallback stack: `display` = matter-semibold (measured h1 inner/
  // product 70px and h3.h5 home 28px), `section` = suisse_worksmedium
  // (measured h2.cp-section-title__title home 42px and hero side title 22px).
  // We reference the *names* only. Mono is not part of Beneva — the Sentropic
  // mono stack is kept (à confirmer).
  // Contract limitation: the pinned createComponent (0.16.1) typography roles
  // are control/field/label/link only — no heading role — and .st-typography
  // headings set no font-family, so display/section are emitted but not
  // consumed (documented in MAPPING.md Typography).
  font: {
    sans: "'matter-regular', sans-serif",
    display: "'matter-semibold', sans-serif",
    section: "'suisse_worksmedium', sans-serif",
    mono: "'SFMono-Regular', Consolas, 'Liberation Mono', 'Courier New', monospace"
  },
  // Standard rem spacing scale. Beneva's raw spacing steps were not read off
  // computed styles; kept aligned with the Sentropic base 4px scale (à confirmer).
  spacing: {
    0: "0",
    1: "0.25rem", // 4px
    2: "0.5rem", // 8px
    3: "0.75rem", // 12px
    4: "1rem", // 16px
    6: "1.5rem", // 24px
    8: "2rem", // 32px
    12: "3rem", // 48px
    16: "4rem" // 64px
  },
  // Beneva radii are measured: inputs/selects 4px, product cards 8px
  // (.cl_card-product), vignette cards square (0), buttons pill (100px/9999px).
  // The lg step is interpolated (à confirmer); pill carries the button radius.
  radius: {
    none: "0", // vignette cards (.card-light, .cl_card) are square
    sm: "4px", // inputs / selects (measured)
    md: "8px", // product cards (measured)
    lg: "16px", // interpolated step (à confirmer)
    pill: "999px" // buttons are fully pill-shaped (measured 100px/9999px)
  },
  // Measured cards, buttons and inputs carry NO shadow. The soft shadows below
  // are kept only for generic raised/floating roles (à confirmer).
  shadow: {
    subtle: "0 1px 2px rgb(0 0 0 / 0.06)",
    medium: "0 4px 12px rgb(0 0 0 / 0.10)",
    floating: "0 8px 24px rgb(0 0 0 / 0.14)"
  },
  // Measured durations (MEASURE.md, 2026-12-09): header button transitions
  // run 0.3s on background-color/color/border-color/outline; the field
  // outline-offset transition animates 0.2s. No 500ms transition was measured;
  // `slow` is a derived step (à confirmer).
  motion: {
    fast: "200ms", // outline-offset transition (measured, inner fields)
    normal: "300ms", // primary button transition (measured, header button)
    slow: "500ms", // derived step — no 500ms transition in MEASURE.md (à confirmer)
    easing: "cubic-bezier(0.4, 0, 0.2, 1)"
  },
  // z-index roles are not Beneva-specific; kept aligned with the Sentropic base.
  z: {
    header: 50,
    toast: 60,
    overlay: 80,
    modal: 100,
    chat: 110
  },
  // --- Anatomy primitives (Beneva) -----------------------------------------
  // Beneva field borders are 1px solid --gray-dove (#666666); the site token
  // --border-default-width is 2px (the thick step).
  borderWidth: {
    none: "0",
    thin: "1px", // measured input border
    thick: "2px" // --border-default-width (measured token)
  },
  borderStyle: { solid: "solid" },
  // Measured control geometry (MEASURE.md, 2026-12-09): fields are 51px high
  // with 16px padding on all sides (input#edit-prenom, inner); the header
  // button is 44px high (11px×24px padding, 18px type) and the submit button
  // 60px high (16px×24px padding, 20px type). Fields read the shared `density`
  // scale, buttons read `buttonDensity` over it — so md carries the FIELD
  // geometry (51px / 16px) and buttonDensity.md keeps the measured header
  // button (44px / 11px×24px). sm brackets below md (à confirmer).
  density: {
    sm: { controlHeight: "2.5rem", paddingBlock: "0.5rem", paddingInline: "1.25rem", gap: "0.5rem", minWidth: "2.5rem", fontSize: "1rem" },
    md: { controlHeight: "3.1875rem", paddingBlock: "1rem", paddingInline: "1rem", gap: "0.5rem", minWidth: "2.75rem", fontSize: "1.125rem" },
    lg: { controlHeight: "3.75rem", paddingBlock: "1rem", paddingInline: "1.5rem", gap: "0.5rem", minWidth: "3.75rem", fontSize: "1.25rem" }
  },
  buttonDensity: {
    md: { controlHeight: "2.75rem", paddingBlock: "0.6875rem", paddingInline: "1.5rem", gap: "0.5rem", minWidth: "2.75rem", fontSize: "1.125rem" },
    lg: { controlHeight: "3.75rem", paddingBlock: "1rem", paddingInline: "1.5rem", gap: "0.5rem", minWidth: "3.75rem", fontSize: "1.25rem" }
  },
  // Beneva type = Matter. The medium/semibold cuts are separate families
  // (computed fontWeight 400 on matter-medium/matter-semibold faces). CTAs are
  // sentence case, never uppercase.
  typography: {
    // Measured header button: matter-medium 18px / 18px, letter-spacing −0.18px
    // (button#menuConnexionTriggerDesktop). lineHeight "1" gives exactly 18px
    // at this size. The submit button specimen differs (20px/24px, −0.5px) —
    // shared-control approximation, documented in MAPPING.md.
    control: { family: "'matter-medium', sans-serif", size: "1.125rem", weight: "400", lineHeight: "1", letterSpacing: "-0.18px", textTransform: "none", textDecoration: "none", decorationThickness: "auto", decorationOffset: "auto" },
    field: { family: "'matter-regular', sans-serif", size: "1rem", weight: "400", lineHeight: "1.5", letterSpacing: "0", textTransform: "none", textDecoration: "none", decorationThickness: "auto", decorationOffset: "auto" },
    label: { family: "'matter-medium', sans-serif", size: "1.125rem", weight: "400", lineHeight: "1.25rem", letterSpacing: "0", textTransform: "none", textDecoration: "none", decorationThickness: "auto", decorationOffset: "auto" },
    // Beneva links are violet (#4b009b); nav links turn violet on hover with
    // no underline (measured). Prose-link hover underline kept (à confirmer).
    link: {
      family: "inherit", size: "inherit", weight: "inherit", lineHeight: "inherit", letterSpacing: "0", textTransform: "none",
      textDecoration: "none", decorationThickness: "auto", decorationOffset: "auto",
      textDecorationHover: "underline", decorationThicknessHover: "0.06em", decorationOffsetHover: "0.18em"
    }
  },
  disabledOpacity: "0.4", // Beneva dims disabled controls (à confirmer, carried over)
  transition: { property: "background-color, color, border-color, outline, outline-offset", duration: "300ms", easing: "ease-out" },
  cursor: { interactive: "pointer", disabled: "not-allowed", text: "text" },
  iconSize: { sm: "0.875rem", md: "1rem", lg: "1.25rem" },
  // Beneva FOCUS (keyboard Tab, :focus-visible) = a 3px solid violet OUTLINE
  // on fields/selects (measured on select#edit-province, inner page). Offset
  // not separately read (à confirmer). On INVERSE surfaces (the measured
  // violet footer/hero panel) that violet outline is 1:1 — invisible — so
  // `inverseColor` carries the derived override: white, 11.85:1 on #4b009b.
  // No inverse-context focus specimen was measured (derived, à confirmer);
  // the pinned createComponent focusOf resolver reads only
  // strategy/width/offset/color/inset and ignores `inverseColor`, so the
  // built focus anatomy carries no inverse channel — consumers on inverse
  // surfaces must apply `var(--st-focus-inverseColor)` themselves
  // (contract limitation documented in MAPPING.md).
  focus: {
    strategy: "outline",
    width: "3px",
    offset: "2px",
    color: benevaColor.violet.primary, // #4b009b — Beneva focuses in its brand violet
    inverseColor: benevaColor.white, // derived inverse-surface override (à confirmer)
    inset: "0"
  },
  // Beneva form fields are BOXED (outline): white fill, 1px solid #666666
  // border, 4px radius, 16px padding (all measured on input#edit-prenom).
  // `style: "outline"` draws the four equal borders from surface + border.
  // Native <select>: redraw the chevron in the border grey with the measured
  // 40px (2.5rem) right gutter (site icon chevron--down__grey.svg).
  field: {
    style: "outline",
    radiusTop: "4px", // measured input/select radius (builder defaults to radius.md = card 8px)
    radiusBottom: "4px", // measured input/select radius
    fillBg: benevaColor.white, // #ffffff
    underlineColor: benevaColor.grey.strong, // #666666 (unused for outline, kept for completeness)
    underlineWidth: "1px",
    selectAppearance: "none",
    selectChevron:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath fill='%23666666' d='M8 11L3 6l1-1 4 4 4-4 1 1z'/%3E%3C/svg%3E\") no-repeat right 0.75rem center",
    selectPaddingRight: "2.5rem"
  },
  // Beneva cards: product cards are white, borderless, shadowless, 8px radius
  // (measured .cl_card-product); vignette cards are transparent and square.
  // Hover tint is the violet-100 step (product card hover class uncomputed,
  // à confirmer).
  card: {
    borderWidth: "0",
    lineHeight: "1.2",
    hoverBackground: benevaColor.violet.tint // #f1ebf7 (à confirmer)
  },
  // Beneva secondary/outline button specimen = the skip-link pill: white fill,
  // violet text, 4px violet border, 100px radius (measured a.skip--link.button,
  // inner page). The soft hover fill is the violet tint (à confirmer).
  // `borderWidth` encodes the measured 4px as a token; the pinned
  // createComponent secondary resolver consumes colours only (contract
  // limitation documented in MAPPING.md).
  buttonSecondary: {
    background: benevaColor.white, // #ffffff white outline pill
    border: benevaColor.violet.primary, // #4b009b violet border
    borderWidth: "4px", // measured specimen border (a.skip--link.button, inner)
    hoverBackground: benevaColor.violet.tint // #f1ebf7 on hover (à confirmer)
  },
  // Beneva header nav: matter-regular 18px links (measured), active/hover in
  // brand violet. No tab bar was sampled on the measured pages (à confirmer
  // for the tab anatomy itself; type size and active colour are measured).
  tabs: {
    activeText: benevaColor.violet.primary, // #4b009b
    activeBackground: "transparent",
    inactiveBackground: "transparent",
    activeWeight: "600",
    paddingBlock: "0.625rem", // 10px
    paddingInline: "0.75rem", // 12px
    fontSize: "1.125rem", // 18px (measured nav type)
    lineHeight: "1.5rem", // 24px
    indicatorSide: "bottom",
    indicatorMode: "border"
  },
  // Beneva pagination was not sampled (no specimen on the measured pages);
  // the active page takes the brand fill (violet/white), links are violet —
  // the measured link colour (anatomy à confirmer).
  pagination: {
    background: "transparent",
    border: "transparent",
    borderWidth: "0",
    text: benevaColor.violet.primary, // #4b009b link text (measured link colour)
    activeBackground: benevaColor.violet.primary, // #4b009b filled active page
    activeText: benevaColor.white, // white on violet
    activeBorderWidth: "0",
    paddingBlock: "0.25rem", // 4px
    paddingInline: "0.625rem", // 10px
    minSize: "2rem", // 32px page box
    fontSize: "0.875rem", // 14px
    lineHeight: "1.125rem" // 18px
  },
  // Beneva breadcrumb was not sampled; links/current take the measured violet
  // link colour, trail text the measured field ink (anatomy à confirmer).
  breadcrumb: {
    linkText: benevaColor.violet.primary, // #4b009b
    text: benevaColor.ink.secondary, // #404040 trail text
    currentText: benevaColor.violet.primary, // #4b009b current page
    separator: benevaColor.ink.secondary, // #404040
    fontSize: "0.8125rem", // 13px
    lineHeight: "1.125rem", // 18px
    currentWeight: "500"
  },
  // Beneva notice / alert anatomy was not sampled; soft box with a left filet
  // kept from the previous theme (à confirmer).
  alert: {
    background: "transparent",
    borderTop: "none",
    borderRight: "none",
    borderBottom: "none",
    accentWidth: "0",
    filetWidth: "0.1875rem", // 3px ::before accent bar
    paddingTop: "0.875rem", // 14px
    paddingRight: "1rem", // 16px
    paddingBottom: "0.875rem", // 14px
    paddingLeft: "1.125rem", // 18px (clears the left filet)
    fontSize: "0.875rem", // 14px
    lineHeight: "1.25rem" // 20px
  },
  // Beneva headings are violet matter-semibold (measured h3 28px); accordion
  // summaries take that voice at control size (anatomy à confirmer).
  accordion: {
    text: benevaColor.violet.primary, // #4b009b
    paddingBlock: "0.875rem", // 14px
    paddingInline: "0",
    fontSize: "1.125rem", // 18px
    fontWeight: "600", // matter-semibold voice
    lineHeight: "1.25rem" // 20px
  },
  // Beneva pill shapes (buttons, language pills) are fully rounded (measured);
  // the tag takes the pill radius with the violet tint fill (à confirmer).
  tag: {
    radius: "999px",
    paddingBlock: "0.1875rem", // 3px
    paddingInline: "0.5rem", // 8px
    fontSize: "0.75rem", // 12px
    fontWeight: "500",
    lineHeight: "1rem", // 16px
    minHeight: "1.25rem", // 20px
    neutralBackground: benevaColor.violet.tint, // #f1ebf7 --violet-100
    neutralText: benevaColor.violet.primary // #4b009b
  },
  // Beneva badge: fully rounded pill, violet fill / white text (brand fill
  // roles measured on buttons; badge anatomy à confirmer).
  badge: {
    radius: "999px",
    paddingBlock: "0",
    paddingInline: "0.375rem", // 6px
    fontSize: "0.625rem", // 10px
    fontWeight: "600",
    lineHeight: "1rem", // 16px
    textTransform: "none", // Beneva labels are sentence case
    minHeight: "1.25rem", // 20px
    infoBackground: benevaColor.violet.primary, // #4b009b (Beneva "info" = violet, not blue)
    infoText: benevaColor.white // white on violet
  },
  // Beneva choice labels are measured at 18px matter-medium in #404040.
  choice: {
    labelFontSize: "1.125rem", // 18px (measured label)
    labelLineHeight: "1.25rem", // 20px (measured)
    radioLineHeight: "1.25rem", // 20px
    labelColor: benevaColor.ink.secondary // #404040 (measured label colour)
  },
  // Beneva search/field text is matter-regular 16px (measured inputs).
  search: {
    paddingBlock: "0.5rem", // 8px
    paddingInline: "0.75rem", // 12px
    fontSize: "1rem", // 16px (measured field type)
    lineHeight: "1.25rem" // 20px
  },
  // Beneva toggle label takes the measured label ink (anatomy à confirmer).
  toggle: {
    trackPadding: "0",
    lineHeight: "1.25rem", // 20px
    textColor: benevaColor.ink.secondary // #404040
  }
} as const;

// --- semantic (Beneva-specific role mapping) --------------------------------
const semantic = {
  surface: {
    // Default = the measured white of fields and cards (createComponent fills
    // fields from surface.default); the measured grey page background --gray
    // sits in subtle so pages read grey with white content on top.
    default: benevaColor.white, // #ffffff measured field/card fill
    subtle: benevaColor.grey.subtle, // #f0f0ef --gray measured page background
    raised: benevaColor.white, // #ffffff cards on the grey page
    inverse: benevaColor.violet.primary, // #4b009b measured footer / hero panel surface
    overlay: "rgb(0 0 0 / 0.5)" // modal backdrop — black @50% (à confirmer)
  },
  text: {
    primary: benevaColor.ink.primary, // #4b009b measured prose/heading colour
    secondary: benevaColor.ink.secondary, // #404040 --dark field/label ink
    muted: benevaColor.ink.muted, // #666666 derived text-role assignment of measured --gray-dove; AA on white and page grey (role à confirmer)
    inverse: benevaColor.white, // white on the violet surfaces
    link: benevaColor.violet.primary // #4b009b — Beneva links are brand violet
  },
  border: {
    subtle: benevaColor.grey.border, // #d9d9d9 --gray-light hairline
    strong: benevaColor.grey.strong, // #666666 --gray-dove measured input border
    interactive: benevaColor.violet.primary // #4b009b focus / interactive
  },
  action: {
    primary: benevaColor.violet.primary, // #4b009b primary button (measured)
    primaryHover: benevaColor.violet.primary, // #4b009b — measured hover leaves the fill unchanged (CDP 1.1s hover on button#edit-actions-submit, inner page; same on #menuConnexionTriggerDesktop)
    primaryText: benevaColor.white, // white text on violet (measured)
    secondary: benevaColor.white, // #ffffff outline-pill fill (measured specimen)
    secondaryHover: benevaColor.violet.tint, // #f1ebf7 (à confirmer)
    secondaryText: benevaColor.violet.primary, // #4b009b outline-pill text (measured specimen)
    danger: benevaColor.system.danger // #c6252a --error
  },
  feedback: {
    success: benevaColor.system.success,
    warning: benevaColor.system.warning,
    error: benevaColor.system.danger,
    info: benevaColor.system.info
  },
  status: {
    pending: benevaColor.system.warning,
    processing: benevaColor.system.info,
    completed: benevaColor.system.success,
    failed: benevaColor.system.danger
  },
  // Categorical data-vis palette, arranged from measured Beneva tokens
  // (violet scale first, then the site's yellow/blue/green accents). The
  // arrangement is a coherent proposal, not an official Beneva scale
  // (à confirmer).
  data: {
    category1: benevaColor.violet.primary, // #4b009b --violet
    category2: benevaColor.violet.dark, // #361972 --violet-dark
    category3: benevaColor.violet.mid, // #7840b4 --violet-700
    category4: benevaColor.violet.soft, // #8f60c1 --violet-600
    category5: benevaColor.system.yellow, // #fbcf65 --yellow
    category6: benevaColor.system.blue, // #88bae5 --blue
    category7: benevaColor.system.greenDull, // #69ab65 --green-dull
    category8: benevaColor.system.danger // #c6252a --error
  }
} as const;

/**
 * The Beneva theme as a Sentropic `TenantTheme`. The `tokens` tree is complete:
 * `foundation` and `semantic` carry Beneva-specific (violet Matter) values, and
 * the `component` layer is REBUILT from this theme's own semantic/foundation
 * via `createComponent` — so Beneva's violet-on-grey Matter identity reaches
 * the components (buttons, tabs, pagination, chat bubbles…), not just the
 * elements that read semantic vars directly.
 */
export const benevaTheme: TenantTheme = {
  id: "beneva",
  label: "Beneva",
  mode: "light",
  tokens: {
    foundation,
    semantic,
    component: createComponent(semantic, foundation)
  }
};

export default benevaTheme;


