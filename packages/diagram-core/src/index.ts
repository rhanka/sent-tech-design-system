/**
 * `@sentropic/diagram-core` - the typed semantic core.
 *
 * No runtime dependency, no DOM, no framework, no renderer. The package is
 * public as `@sentropic/diagram-core`.
 *
 * Read `README.md` for the model, its limits and what is not covered yet.
 */

export * from "./refs.js";
export * from "./diagnostics.js";
export * from "./attributes.js";
export * from "./profile.js";
export * from "./bindings.js";
export * from "./multiplicity.js";
export * from "./archimate-cases.js";
export * from "./archimate-fixture.js";
export * from "./diagram-placement.js";
export * from "./project-view-manifest.js";
export * from "./profile-migrations.js";
export * from "./connector-registry.js";
export * from "./presentation.js";
export * from "./presentation-relations.js";
export { type ApplyPresentationInput, type ApplyPresentationOutput } from "./presentation-apply.js";
export { applyPresentation } from "./presentation-profile-compatibility.js";
export * from "./resolver.js";
export * from "./profiles/index.js";
export * from "./document.js";
export * from "./view.js";
export * from "./fold.js";
export * from "./state.js";
export * from "./hash.js";
export * from "./sha256.js";
export * from "./canonical.js";
export * from "./validate.js";
export * from "./commands.js";
export * from "./migrate.js";

export { relationBaseType, relationSchema } from "./relation-types.js";
export { withFlowTypes, validateFlows, flowIndex, type FlowStep, type FlowScenario, type FlowIndex } from "./flows.js";
export * from "./erd.js";
export * from "./layout-hints.js";
export * from "./layout-hints-v2.js";
export * from "./notation.js";
export * from "./notation-v2.js";
export * from "./notation-resolve.js";
export * from "./ontology/index.js";
