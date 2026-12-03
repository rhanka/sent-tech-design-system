import { bindingRowFor } from "./bindings.js";
import {
  applyPresentation as applyGovernedPresentation,
  type ApplyPresentationInput,
  type ApplyPresentationOutput,
} from "./presentation-apply.js";
import { familyPinForProfile, presentationPinsEqual, type PresentationPin } from "./presentation.js";
import type { Profile, ProfileRegistry } from "./profile.js";
import { GENERIC2_PROFILE_ID } from "./profiles/generic2.js";
import type { ValidationOptions } from "./validate.js";

const PUBLISHED_GENERIC2_PIN: PresentationPin = {
  id: "generic",
  version: "2.0.0",
  contentDigest: "cb103606707577720eba48570c0e49aadd209d8e51a9a0bc2c725b7434f79283",
};
const CONTAINER_TEXT_GENERIC2_DIGEST = "dfb08e3109af4da1bc3e6c71859eaa7a686745e078726d920da660f629bf19bc";

function optionsForPublishedProfile(input: ApplyPresentationInput, options: ValidationOptions): ValidationOptions {
  const refs = input?.semanticDocument?.profileRefs;
  if (!Array.isArray(refs) || !Array.isArray(input.familyPins)) return options;
  const supplied = input.familyPins[refs.indexOf(GENERIC2_PROFILE_ID)];
  if (supplied == null || !presentationPinsEqual(supplied, PUBLISHED_GENERIC2_PIN)) return options;

  const { registry, bindings } = options;
  if (typeof registry?.get !== "function" || typeof registry.list !== "function") return options;
  const profile = registry.get(GENERIC2_PROFILE_ID);
  if (profile?.id !== GENERIC2_PROFILE_ID) return options;
  const current = familyPinForProfile(profile);
  if (current.contentDigest !== CONTAINER_TEXT_GENERIC2_DIGEST) return options;

  // Recover the published declaration, including for documents that defined
  // their own container text attributes before the profile added them.
  const retained: Profile = {
    ...profile,
    entityTypes: profile.entityTypes.map((type) => type.id === "container"
      ? { ...type, attributes: type.attributes.filter(({ name }) => name !== "kicker" && name !== "description") }
      : type),
  };
  if (!presentationPinsEqual(familyPinForProfile(retained), PUBLISHED_GENERIC2_PIN)) return options;

  const retainedRegistry: ProfileRegistry = {
    get: (id) => id === profile.id ? retained : registry.get(id),
    has: (id) => registry.has(id),
    list: () => registry.list(),
  };
  if (bindings === undefined) return { ...options, registry: retainedRegistry };

  // Retarget only rows whose pins verify the registered declaration.
  const rows = bindings.rows.map((row) => (
    row.profileId === profile.id &&
    row.profilePin.id === profile.id &&
    row.profilePin.version === profile.version &&
    row.profilePin.contentDigest === current.contentDigest
  ) ? bindingRowFor(retained, row.declarationAdapter) : row);
  return { ...options, registry: retainedRegistry, bindings: { ...bindings, rows } };
}

/** Apply against the declared profile revision through the pinned presentation join. */
export function applyPresentation(
  input: ApplyPresentationInput,
  options: ValidationOptions,
): ApplyPresentationOutput {
  return applyGovernedPresentation(input, optionsForPublishedProfile(input, options));
}
