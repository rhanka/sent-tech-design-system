/**
 * `@sentropic/diagram-codecs` — static string codecs over a resolved diagram
 * scene. Pure-string, DOM-free: the draw.io export and the SVG exports are
 * plain strings composed from the scene model.
 */

import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";

export { toDrawio } from "./toDrawio.js";
export type { ToDrawioOptions } from "./toDrawio.js";

export {
  canonicalSceneJson,
  OFFICE_SVG_PROFILE,
  OFFICE_SVG_SCHEMA,
  officeGroupId,
  resolveCssValue,
  toOfficeSvg,
} from "./toOfficeSvg.js";
export type {
  OfficeBaseline,
  OfficeElementKind,
  OfficeManifest,
  OfficeManifestElement,
  OfficeRect,
  OfficeSvgResult,
  ToOfficeSvgOptions,
} from "./toOfficeSvg.js";
export { fromOfficeSvg, readOfficeElements, readOfficeManifest } from "./fromOfficeSvg.js";
export type {
  OfficeChange,
  OfficeChangeKind,
  OfficeDiff,
  OfficeFoundElement,
  OfficeReadManifest,
} from "./fromOfficeSvg.js";
export { sha256Hex } from "./sha256.js";

export {
  assertOfficeSvgImportable,
  classifyImportFormat,
  IMPORT_XML_LIMITS,
  isEngramMetadata,
  OfficeImportRefusal,
  parsePresentationXml,
  presentationElements,
  refuseImport,
} from "./svg-import-security.js";
export type {
  OfficeImportRefusalCode,
  PresentationNode,
} from "./svg-import-security.js";

/** Static SVG export, re-exporting `renderSceneSvg` from `@sentropic/diagram-canvas`. */
export const toSvg = renderSceneSvg;
