import type {
  Evidence, LocalAssertion, LocalField, LocalLink, LocalStudioData, StudioConfig,
} from "../../src/studio/navigator/index.js";
import type { Garden } from "./garden.js";

export type GardenAudience = "garden" | "partner";

/** Build the export before any file is written or any query is answered. */
export function cutGarden(
  garden: Garden,
  audience: GardenAudience,
  kind: "local" | "service" = "local",
): { data: LocalStudioData; config: StudioConfig } {
  const { data, config } = structuredClone(garden);
  const partner = audience === "partner";
  const deniedObjects = new Set(partner ? garden.privateObjects.map(object => object.id) : []);
  const deniedLinks = new Set(data.objects
    .filter(object => deniedObjects.has(object.head.id))
    .flatMap(object => object.groups.flatMap(group => group.links.map(link => link.id))));
  const allowedObjects = new Set(data.objects.map(object => object.head.id).filter(id => !deniedObjects.has(id)));

  function canReceiveLinkValue(assertion: LocalAssertion<string>): boolean {
    return (assertion.value === null || allowedObjects.has(assertion.value))
      && !assertion.computed?.inputs.some(id => !allowedObjects.has(id))
      && (assertion.others?.every(canReceiveLinkValue) ?? true);
  }
  for (const object of data.objects) {
    for (const group of object.groups) {
      for (const link of group.links) {
        if ((link.endpoint !== undefined && !allowedObjects.has(link.endpoint))
          || !canReceiveLinkValue(link)
          || (link.state === "contested" && (link.others?.length ?? 0) < 2)) deniedLinks.add(link.id);
      }
    }
  }

  function canReceiveValue(value: unknown): boolean {
    return typeof value !== "object" || value === null || !("object" in value)
      || (typeof value.object === "string" && allowedObjects.has(value.object));
  }

  function unknown<T>(): LocalAssertion<T> {
    return { value: null, state: "unknown", evidence: [], gap: { reason: "not-supplied" } };
  }

  function cutAssertion<T>(
    input: LocalAssertion<T>,
    canReceive: (value: T | null) => boolean,
  ): LocalAssertion<T> | undefined {
    if (!canReceive(input.value) || input.computed?.inputs.some(id => !allowedObjects.has(id))) return undefined;
    if (input.others) {
      input.others = input.others.flatMap(other => {
        const allowed = cutAssertion(other, canReceive);
        return allowed ? [allowed] : [];
      });
      if (input.state === "contested" && input.others.length < 2) return undefined;
    }
    if (partner && input.gap?.to === garden.privatePerson) delete input.gap.to;
    if (input.decision && (kind === "local" || partner)) delete input.decision.by;
    return input;
  }

  function cutField(field: LocalField): LocalField {
    if (field.assertion) return { assertion: cutAssertion(field.assertion, canReceiveValue) ?? unknown() };
    return canReceiveValue(field.value) ? field : { assertion: unknown() };
  }

  function withhold(item: Evidence, place = item.place): Evidence {
    return { id: item.id, precision: item.precision, ...(place !== undefined && { place }), excerpt: "withheld" };
  }

  data.evidence = data.evidence.map(item => {
    if (partner && item.id === garden.passages.restricted.id) return withhold(item, garden.restrictedPlace);
    return kind === "local" && item.excerpt === "from-host" ? withhold(item) : item;
  });

  data.objects = data.objects.filter(object => allowedObjects.has(object.head.id));
  for (const object of data.objects) {
    if (partner) delete object.fields[garden.privateField];
    for (const [key, field] of Object.entries(object.fields)) object.fields[key] = cutField(field);
    for (const group of object.groups) {
      group.links = group.links.flatMap((link): LocalLink[] => {
        if (deniedLinks.has(link.id)) return [];
        const allowed = cutAssertion(link, id => id === null || allowedObjects.has(id));
        return allowed ? [{ ...allowed, id: link.id }] : [];
      });
    }
    object.groups = object.groups.filter(group => group.links.length > 0);
  }

  const referenced = new Set<string>();
  function recordEvidence(assertion: LocalAssertion<unknown>) {
    for (const id of assertion.evidence) referenced.add(id);
    assertion.others?.forEach(recordEvidence);
  }
  for (const object of data.objects) {
    for (const id of object.evidence ?? []) referenced.add(id);
    for (const field of Object.values(object.fields)) {
      if (field.assertion) recordEvidence(field.assertion);
    }
    for (const group of object.groups) group.links.forEach(recordEvidence);
  }
  data.evidence = data.evidence.filter(item => referenced.has(item.id));

  const allowedTypes = new Set(data.objects.flatMap(object => object.head.types));
  const allowedKinds = new Set(data.objects.flatMap(object => object.groups.map(group => group.kind)));
  const allowedFields = new Set(data.objects.flatMap(object => Object.keys(object.fields)));
  data.filters = data.filters.filter(field => allowedFields.has(field));
  data.leftOut = kind === "local" ? [{ fr: "Sans les documents d’origine", en: "Without original documents" }] : [];
  if (partner) data.audience = { fr: "Partenaire", en: "Partner" };

  for (const [id, type] of Object.entries(config.types)) {
    if (!allowedTypes.has(id)) {
      delete config.types[id];
      continue;
    }
    type.record = type.record.filter(field => allowedFields.has(field));
    type.columns = type.columns.filter(column => allowedFields.has(column) || allowedKinds.has(column));
    if (type.folded) type.folded = type.folded.filter(field => allowedFields.has(field));
  }
  for (const id of Object.keys(config.fields)) if (!allowedFields.has(id)) delete config.fields[id];
  for (const id of Object.keys(config.links)) if (!allowedKinds.has(id)) delete config.links[id];
  config.families = config.families
    ?.map(family => ({ ...family, types: family.types.filter(type => allowedTypes.has(type)) }))
    .filter(family => family.types.length > 0);
  config.toReview = config.toReview?.filter(review =>
    (!review.type || allowedTypes.has(review.type))
    && (review.filters?.every(filter => allowedFields.has(filter.by) || allowedKinds.has(filter.by) || filter.by === "state") ?? true));

  return { data, config };
}
