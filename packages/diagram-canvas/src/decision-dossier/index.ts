/**
 * `@sentropic/diagram-canvas/decision-dossier` - the headless decision dossier.
 *
 * It sits in this package because the package is DOM-free by compiler rule and
 * the framework packages already depend on it. It does not import
 * `@sentropic/focus`: that import would close the h2a / design-system cycle.
 * The scene inputs live in `./scene`, apart: this module loads no diagram code.
 */

export type * from "./types.js";
export * from "./controller.js";
export * from "./labels.js";
export * from "./registry.js";
export * from "./sanitize.js";
export * from "./text.js";
export * from "./validate.js";
export { dossierAnswerYaml, dossierOptionLetter } from "./yaml.js";
