import type { AttributeValue } from "./attributes.js";
import { type Diagnostic, diagnostic } from "./diagnostics.js";
import type { Entity, Relation, SemanticDocument } from "./document.js";
import {
  DIAGRAM_NOTATION_ENCODINGS,
  DIAGRAM_NOTATION_MODES,
  DIAGRAM_NOTATION_ROLES,
  DIAGRAM_NOTATION_RULES,
  DIAGRAM_NOTATION_VOCABULARY,
  type NotationBlock,
  type NotationEncoding,
  type NotationEnds,
  type NotationNature,
  type NotationNode,
  type NotationRelation,
  type NotationRole,
  type NotationSlot,
  type NotationVariant,
} from "./notation.js";
import {
  DIAGRAM_NOTATION_V2_ENCODINGS,
  DIAGRAM_NOTATION_V2_ENDS,
  DIAGRAM_NOTATION_V2_LAYER_TOKENS,
  DIAGRAM_NOTATION_V2_MODES,
  DIAGRAM_NOTATION_V2_ROLES,
  DIAGRAM_NOTATION_V2_RULES,
  DIAGRAM_NOTATION_V2_SHAPES,
  DIAGRAM_NOTATION_V2_STROKE_STYLES,
  DIAGRAM_NOTATION_V2_VOCABULARY,
  type NotationBlockV2,
  type NotationNodeV2,
  type NotationRelationV2,
  type NotationTypedSlot,
  type NotationV2Ends,
  type NotationV2LayerToken,
  type NotationV2Nature,
  type NotationV2Role,
  type NotationV2Shape,
  type NotationV2StrokeStyle,
  type NotationV2Variant,
} from "./notation-v2.js";
import { entityTypeOf, relationTypeOf, type Profile, type ProfileId } from "./profile.js";
import { ARCHIMATE2_PROFILE_ID } from "./profiles/archimate2.js";
import { archimate2Notation } from "./profiles/archimate2-notation.js";
import { PROCESS_PROFILE_ID, processNotation } from "./profiles/process.js";
import { relationBaseType } from "./relation-types.js";
import { createTypeResolver, type TypeResolver } from "./resolver.js";
import type { ViewDocument } from "./view.js";

export type AnyNotationBlock = NotationBlock | NotationBlockV2;

export interface ResolvedNotationEntity {
  readonly role: NotationRole;
  readonly nature: NotationNature;
  readonly variant?: NotationVariant;
  readonly icon?: string;
  readonly kicker?: string;
}

export interface ResolvedNotationRelation {
  readonly encoding: NotationEncoding;
  readonly ends?: NotationEnds;
  readonly provisional: boolean;
  readonly on?: string;
  readonly label?: string;
}

export interface ResolvedNotation {
  readonly entities: Readonly<Record<string, ResolvedNotationEntity>>;
  readonly relations: Readonly<Record<string, ResolvedNotationRelation>>;
}

export interface ResolvedNotationEntityV2 {
  readonly role: NotationV2Role;
  readonly nature: NotationV2Nature;
  readonly variant?: NotationV2Variant;
  readonly icon?: string;
  readonly kicker?: string;
  readonly shape?: NotationV2Shape;
  readonly layerToken?: NotationV2LayerToken;
  readonly holds?: readonly NotationV2Role[];
}

export interface ResolvedNotationRelationV2 {
  readonly encoding: NotationEncoding;
  readonly ends?: NotationV2Ends;
  readonly strokeStyle?: NotationV2StrokeStyle;
  readonly startEnd?: NotationV2Ends;
  readonly endEnd?: NotationV2Ends;
  readonly endLabelAttribute?: string;
  readonly endLabel?: string;
  readonly nestable?: boolean;
  readonly provisional: boolean;
  readonly on?: string;
  readonly label?: string;
}

export interface ResolvedNotationV2 {
  readonly entities: Readonly<Record<string, ResolvedNotationEntityV2>>;
  readonly relations: Readonly<Record<string, ResolvedNotationRelationV2>>;
}

function isV2Block(block: AnyNotationBlock): block is NotationBlockV2 {
  return block.vocabulary === DIAGRAM_NOTATION_V2_VOCABULARY;
}

function slotValues(slot: NotationSlot): readonly string[] {
  return typeof slot === "string" ? [slot] : [...Object.values(slot.values), slot.default];
}

function evaluateSlot(
  slot: NotationSlot | undefined,
  attributes: Readonly<Record<string, AttributeValue>>,
): string | undefined {
  if (slot === undefined) return undefined;
  if (typeof slot === "string") return slot;
  const raw = attributes[slot.attribute];
  if (raw !== undefined && "value" in raw) {
    const key = String(raw.value);
    if (Object.prototype.hasOwnProperty.call(slot.values, key)) return slot.values[key];
  }
  return slot.default;
}

function evaluateEndLabel(
  attributeName: string | undefined,
  attributes: Readonly<Record<string, AttributeValue>>,
): string | undefined {
  if (attributeName === undefined) return undefined;
  const raw = attributes[attributeName];
  if (raw === undefined || !("value" in raw)) return undefined;
  const value = String(raw.value);
  return value === "" ? undefined : value;
}

function validateClosedSlot<T extends string>(
  slot: NotationTypedSlot<T>,
  allowed: readonly string[],
  path: string,
  label: string,
  pushError: (path: string, message: string) => void,
): void {
  for (const candidate of slotValues(slot)) {
    if (!allowed.includes(candidate)) {
      pushError(path, `${label} ${candidate} is not in closed vocabulary`);
    }
  }
}

/** Validate a `diagram-notation@1` or `diagram-notation@2` block against its profile and rules. */
export function validateNotation(block: AnyNotationBlock, profile: Profile): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const basePath = `notation.${profile.id}`;
  const pushError = (path: string, message: string) =>
    diagnostics.push(diagnostic({ code: "type-definition-conflict", path, message }));

  const v2 = isV2Block(block);
  if (!v2 && block.vocabulary !== DIAGRAM_NOTATION_VOCABULARY) {
    pushError(
      `${basePath}.vocabulary`,
      `expected ${DIAGRAM_NOTATION_VOCABULARY} or ${DIAGRAM_NOTATION_V2_VOCABULARY}, got ${String((block as { readonly vocabulary?: unknown }).vocabulary)}`,
    );
  }

  const rules = v2 ? DIAGRAM_NOTATION_V2_RULES : DIAGRAM_NOTATION_RULES;
  const allowedModes: readonly string[] = v2 ? DIAGRAM_NOTATION_V2_MODES : DIAGRAM_NOTATION_MODES;
  const allowedRoles: readonly string[] = v2 ? DIAGRAM_NOTATION_V2_ROLES : DIAGRAM_NOTATION_ROLES;
  const allowedEncodings: readonly string[] = v2 ? DIAGRAM_NOTATION_V2_ENCODINGS : DIAGRAM_NOTATION_ENCODINGS;

  const mode = block.mode ?? rules.defaultMode;
  if (!allowedModes.includes(mode)) {
    pushError(`${basePath}.mode`, `unknown notation mode ${String(mode)}`);
  }

  const iconRegex = new RegExp(rules.iconPattern);

  for (const [typeId, rawNode] of Object.entries(block.entityTypes)) {
    const entityPath = `${basePath}.entityTypes.${typeId}`;
    const declared = entityTypeOf(profile, typeId);
    if (declared === undefined) {
      pushError(entityPath, `entity type ${typeId} is not declared by profile ${profile.id}`);
      continue;
    }
    if (!allowedRoles.includes(rawNode.role)) {
      pushError(`${entityPath}.role`, `unknown notation role ${String(rawNode.role)}`);
      continue;
    }

    const roleRule = (rules.roles as Readonly<Record<string, {
      readonly natures: readonly string[];
      readonly icon: string;
      readonly kicker: string;
      readonly variant: string;
      readonly holds: readonly string[];
      readonly shape?: string;
      readonly layerToken?: string;
    }>>)[rawNode.role]!;

    if (!roleRule.natures.includes(rawNode.nature)) {
      pushError(`${entityPath}.nature`, `role ${rawNode.role} does not admit nature ${String(rawNode.nature)}`);
    }

    const allowedVariants = (rules.variants as Readonly<Record<string, readonly string[]>>)[rawNode.nature] ?? [];
    if (roleRule.variant === "refused") {
      if (rawNode.variant !== undefined) {
        pushError(`${entityPath}.variant`, `role ${rawNode.role} refuses variant`);
      }
    } else if (rawNode.variant !== undefined) {
      for (const candidate of slotValues(rawNode.variant)) {
        if (!allowedVariants.includes(candidate)) {
          pushError(
            `${entityPath}.variant`,
            `variant ${candidate} is not allowed for nature ${rawNode.nature}`,
          );
        }
      }
    }

    const effectiveVariants =
      rawNode.variant !== undefined ? slotValues(rawNode.variant) : allowedVariants.slice(0, 1);

    if (roleRule.icon === "refused" && rawNode.icon !== undefined) {
      pushError(`${entityPath}.icon`, `role ${rawNode.role} refuses icon`);
    } else if (roleRule.icon === "required" && rawNode.icon === undefined) {
      pushError(`${entityPath}.icon`, `role ${rawNode.role} requires icon`);
    } else if (
      roleRule.icon === "participant-only" &&
      rawNode.icon !== undefined &&
      !effectiveVariants.every((variant) => variant === "participant")
    ) {
      pushError(`${entityPath}.icon`, `role ${rawNode.role} admits icon only for variant participant`);
    }
    if (rawNode.icon !== undefined) {
      for (const glyph of slotValues(rawNode.icon)) {
        if (!iconRegex.test(glyph)) {
          pushError(`${entityPath}.icon`, `icon ${glyph} fails pattern ${rules.iconPattern}`);
        }
      }
    }

    if (roleRule.kicker === "refused" && rawNode.kicker !== undefined) {
      pushError(`${entityPath}.kicker`, `role ${rawNode.role} refuses kicker`);
    }

    if (v2) {
      const v2Node = rawNode as NotationNodeV2;
      if (roleRule.shape === "refused" && v2Node.shape !== undefined) {
        pushError(`${entityPath}.shape`, `role ${v2Node.role} refuses shape`);
      } else if (roleRule.shape === "required" && v2Node.shape === undefined) {
        pushError(`${entityPath}.shape`, `role ${v2Node.role} requires shape`);
      } else if (v2Node.shape !== undefined && !(DIAGRAM_NOTATION_V2_SHAPES as readonly string[]).includes(v2Node.shape)) {
        pushError(`${entityPath}.shape`, `unknown shape ${String(v2Node.shape)}`);
      }

      if (roleRule.layerToken === "refused" && v2Node.layerToken !== undefined) {
        pushError(`${entityPath}.layerToken`, `role ${v2Node.role} refuses layerToken`);
      } else if (roleRule.layerToken === "required" && v2Node.layerToken === undefined) {
        pushError(`${entityPath}.layerToken`, `role ${v2Node.role} requires layerToken`);
      } else if (v2Node.layerToken !== undefined) {
        validateClosedSlot(v2Node.layerToken, DIAGRAM_NOTATION_V2_LAYER_TOKENS, `${entityPath}.layerToken`, "layerToken", pushError);
      }
    }

    for (const held of rawNode.holds ?? []) {
      if (!roleRule.holds.includes(held)) {
        pushError(`${entityPath}.holds`, `role ${rawNode.role} cannot hold ${held}`);
      }
    }
  }

  if (mode === "strict") {
    for (const declared of profile.entityTypes) {
      if (declared.abstract === true) continue;
      if (!Object.prototype.hasOwnProperty.call(block.entityTypes, declared.id)) {
        pushError(`${basePath}.entityTypes.${declared.id}`, `strict notation requires entity type ${declared.id}`);
      }
    }
  }

  for (const [relId, rawRel] of Object.entries(block.relationTypes)) {
    const relPath = `${basePath}.relationTypes.${relId}`;
    const declared = relationTypeOf(profile, relId);
    if (declared === undefined) {
      pushError(relPath, `relation type ${relId} is not declared by profile ${profile.id}`);
      continue;
    }
    if (!allowedEncodings.includes(rawRel.encoding)) {
      pushError(`${relPath}.encoding`, `unknown encoding ${String(rawRel.encoding)}`);
      continue;
    }
    const encodingRule = (
      rules.encodings as Readonly<Record<string, { readonly properties: readonly string[]; readonly required: readonly string[] }>>
    )[rawRel.encoding]!;
    for (const key of Object.keys(rawRel)) {
      if ((rawRel as unknown as Record<string, unknown>)[key] !== undefined && !(encodingRule.properties as readonly string[]).includes(key)) {
        pushError(`${relPath}.${key}`, `encoding ${rawRel.encoding} refuses property ${key}`);
      }
    }
    for (const req of encodingRule.required) {
      if ((rawRel as unknown as Record<string, unknown>)[req] === undefined) {
        pushError(`${relPath}.${req}`, `encoding ${rawRel.encoding} requires property ${req}`);
      }
    }
    if (rawRel.encoding === "containment") {
      if (declared.hierarchy?.shape !== rules.containmentHierarchyShape) {
        pushError(
          relPath,
          `containment encoding requires relation type ${relId} to declare a ${rules.containmentHierarchyShape} hierarchy`,
        );
      }
    }
    if (rawRel.encoding === "detail" || rawRel.encoding === "footer") {
      const targetRole = declared.roles.find((role) => role.role === rawRel.on);
      if (targetRole === undefined) {
        pushError(`${relPath}.on`, `relation type ${relId} has no role ${String(rawRel.on)}`);
      } else {
        const owners = (rules.slotOwners as Readonly<Record<string, readonly string[]>>)[rawRel.encoding]!;
        const allowedTypes = targetRole.entityTypes ?? profile.entityTypes.map((t) => t.id);
        for (const entityType of allowedTypes) {
          const mapped = block.entityTypes[entityType];
          if (mapped !== undefined && !(owners as readonly string[]).includes(mapped.role)) {
            pushError(`${relPath}.on`, `encoding ${rawRel.encoding} cannot attach to role ${mapped.role}`);
          }
        }
      }
    }
    if (v2) {
      const v2Rel = rawRel as NotationRelationV2;
      if (v2Rel.strokeStyle !== undefined && !(DIAGRAM_NOTATION_V2_STROKE_STYLES as readonly string[]).includes(v2Rel.strokeStyle)) {
        pushError(`${relPath}.strokeStyle`, `unknown strokeStyle ${String(v2Rel.strokeStyle)}`);
      }
      if (v2Rel.ends !== undefined && !(DIAGRAM_NOTATION_V2_ENDS as readonly string[]).includes(v2Rel.ends)) {
        pushError(`${relPath}.ends`, `unknown ends ${String(v2Rel.ends)}`);
      }
      if (v2Rel.startEnd !== undefined) {
        validateClosedSlot(v2Rel.startEnd, DIAGRAM_NOTATION_V2_ENDS, `${relPath}.startEnd`, "startEnd", pushError);
      }
      if (v2Rel.endEnd !== undefined) {
        validateClosedSlot(v2Rel.endEnd, DIAGRAM_NOTATION_V2_ENDS, `${relPath}.endEnd`, "endEnd", pushError);
      }
      if (v2Rel.endLabelAttribute !== undefined) {
        const declaredAttrs = new Set((declared.attributes ?? []).map((a) => a.name));
        if (!declaredAttrs.has(v2Rel.endLabelAttribute)) {
          pushError(
            `${relPath}.endLabelAttribute`,
            `relation type ${relId} does not declare attribute ${v2Rel.endLabelAttribute}`,
          );
        }
      }
    }
  }

  if (mode === "strict") {
    for (const declared of profile.relationTypes) {
      if (!Object.prototype.hasOwnProperty.call(block.relationTypes, declared.id)) {
        pushError(`${basePath}.relationTypes.${declared.id}`, `strict notation requires relation type ${declared.id}`);
      }
    }
  }

  return diagnostics;
}

/** Resolve one semantic entity against a notation block (with optional profile base type fallback). */
export function resolveNotationEntity(block: NotationBlock, entity: Entity, fallbackType?: string): ResolvedNotationEntity | undefined;
export function resolveNotationEntity(block: NotationBlockV2, entity: Entity, fallbackType?: string): ResolvedNotationEntityV2 | undefined;
export function resolveNotationEntity(block: AnyNotationBlock, entity: Entity, fallbackType?: string): ResolvedNotationEntity | ResolvedNotationEntityV2 | undefined;
export function resolveNotationEntity(
  block: AnyNotationBlock,
  entity: Entity,
  fallbackType?: string,
): ResolvedNotationEntity | ResolvedNotationEntityV2 | undefined {
  const rawNode = block.entityTypes[entity.type] ?? (fallbackType !== undefined ? block.entityTypes[fallbackType] : undefined);
  if (rawNode === undefined) return undefined;

  if (isV2Block(block)) {
    const node = rawNode as NotationNodeV2;
    const variant = evaluateSlot(node.variant, entity.attributes) as NotationV2Variant | undefined;
    const defaultVariant =
      variant ?? (DIAGRAM_NOTATION_V2_RULES.variants[node.nature] as readonly NotationV2Variant[])[0];
    const icon = evaluateSlot(node.icon, entity.attributes);
    const kicker = evaluateSlot(node.kicker, entity.attributes);
    const layerToken = evaluateSlot(node.layerToken, entity.attributes) as NotationV2LayerToken | undefined;
    return {
      role: node.role,
      nature: node.nature,
      ...(defaultVariant === undefined ? {} : { variant: defaultVariant }),
      ...(icon === undefined ? {} : { icon }),
      ...(kicker === undefined ? {} : { kicker }),
      ...(node.shape === undefined ? {} : { shape: node.shape }),
      ...(layerToken === undefined ? {} : { layerToken }),
      ...(node.holds === undefined ? {} : { holds: node.holds }),
    };
  }

  const node = rawNode as NotationNode;
  const variant = evaluateSlot(node.variant, entity.attributes) as NotationVariant | undefined;
  const defaultVariant =
    variant ?? (DIAGRAM_NOTATION_RULES.variants[node.nature] as readonly NotationVariant[])[0];
  const icon = evaluateSlot(node.icon, entity.attributes);
  const kicker = evaluateSlot(node.kicker, entity.attributes);
  return {
    role: node.role,
    nature: node.nature,
    ...(defaultVariant === undefined ? {} : { variant: defaultVariant }),
    ...(icon === undefined ? {} : { icon }),
    ...(kicker === undefined ? {} : { kicker }),
  };
}

/** Resolve one semantic relation against a notation block and its profile. */
export function resolveNotationRelation(block: NotationBlock, profile: Profile, relation: Relation, fallbackType?: string): ResolvedNotationRelation | undefined;
export function resolveNotationRelation(block: NotationBlockV2, profile: Profile, relation: Relation, fallbackType?: string): ResolvedNotationRelationV2 | undefined;
export function resolveNotationRelation(block: AnyNotationBlock, profile: Profile, relation: Relation, fallbackType?: string): ResolvedNotationRelation | ResolvedNotationRelationV2 | undefined;
export function resolveNotationRelation(
  block: AnyNotationBlock,
  profile: Profile,
  relation: Relation,
  fallbackType?: string,
): ResolvedNotationRelation | ResolvedNotationRelationV2 | undefined {
  const effectiveType = block.relationTypes[relation.type] !== undefined ? relation.type : (fallbackType ?? relation.type);
  const rawRel = block.relationTypes[effectiveType];
  if (rawRel === undefined) return undefined;
  const declared = relationTypeOf(profile, effectiveType);

  let provisional = false;
  if (rawRel.provisional !== undefined) {
    const attr = relation.attributes[rawRel.provisional.attribute];
    if (attr !== undefined && "value" in attr && String(attr.value) === rawRel.provisional.equals) {
      provisional = true;
    }
  }

  if (isV2Block(block)) {
    const relNode = rawRel as NotationRelationV2;
    const ends =
      relNode.encoding === "arrow"
        ? relNode.ends ?? (relNode.endEnd !== undefined ? undefined : DIAGRAM_NOTATION_V2_RULES.endsDefault[declared?.direction ?? "directed"])
        : relNode.ends;
    const startEnd = evaluateSlot(relNode.startEnd, relation.attributes) as NotationV2Ends | undefined;
    const endEnd = evaluateSlot(relNode.endEnd, relation.attributes) as NotationV2Ends | undefined;
    const endLabel = evaluateEndLabel(relNode.endLabelAttribute, relation.attributes);
    return {
      encoding: relNode.encoding,
      ...(ends === undefined ? {} : { ends }),
      ...(relNode.strokeStyle === undefined ? {} : { strokeStyle: relNode.strokeStyle }),
      ...(startEnd === undefined ? {} : { startEnd }),
      ...(endEnd === undefined ? {} : { endEnd }),
      ...(relNode.endLabelAttribute === undefined ? {} : { endLabelAttribute: relNode.endLabelAttribute }),
      ...(endLabel === undefined ? {} : { endLabel }),
      ...(relNode.nestable === undefined ? {} : { nestable: relNode.nestable }),
      provisional,
      ...(relNode.on === undefined ? {} : { on: relNode.on }),
      ...(relNode.label === undefined ? {} : { label: relNode.label }),
    };
  }

  const relNode = rawRel as NotationRelation;
  const ends: NotationEnds | undefined =
    relNode.encoding === "arrow"
      ? relNode.ends ?? DIAGRAM_NOTATION_RULES.endsDefault[declared?.direction ?? "directed"]
      : relNode.ends;
  return {
    encoding: relNode.encoding,
    ...(ends === undefined ? {} : { ends }),
    provisional,
    ...(relNode.on === undefined ? {} : { on: relNode.on }),
    ...(relNode.label === undefined ? {} : { label: relNode.label }),
  };
}

/** Resolve all entities and relations in a document for the given profile & notation block. */
export function resolveNotation(block: NotationBlock, profile: Profile, document: SemanticDocument): ResolvedNotation;
export function resolveNotation(block: NotationBlockV2, profile: Profile, document: SemanticDocument): ResolvedNotationV2;
export function resolveNotation(block: AnyNotationBlock, profile: Profile, document: SemanticDocument): ResolvedNotation | ResolvedNotationV2;
export function resolveNotation(
  block: AnyNotationBlock,
  profile: Profile,
  document: SemanticDocument,
): ResolvedNotation | ResolvedNotationV2 {
  const resolver = createTypeResolver(document);
  const entities: Record<string, ResolvedNotationEntity | ResolvedNotationEntityV2> = {};
  for (const [id, entity] of Object.entries(document.entities)) {
    if (entity.profile !== profile.id) continue;
    const resolution = block.entityTypes[entity.type] === undefined ? resolver.resolve(profile, entity.type) : undefined;
    const fallback = resolution?.ok ? resolution.resolved.familyType : undefined;
    const resolved = resolveNotationEntity(block, entity, fallback);
    if (resolved !== undefined) entities[id] = resolved;
  }
  const relations: Record<string, ResolvedNotationRelation | ResolvedNotationRelationV2> = {};
  for (const [id, relation] of Object.entries(document.relations)) {
    if (relation.profile !== profile.id) continue;
    const base = block.relationTypes[relation.type] === undefined ? relationBaseType(document, profile, relation) : undefined;
    const resolved = resolveNotationRelation(block, profile, relation, base);
    if (resolved !== undefined) relations[id] = resolved;
  }
  return { entities, relations } as ResolvedNotation | ResolvedNotationV2;
}

/**
 * Validate a view against a notation block (REQ-R7-02 criterion 2):
 * verifies mapped entity/relation occurrences, group containment `holds`
 * permissions, fold group bindings, and that non-arrow encodings (`containment`,
 * `detail`, `footer`) are not drawn as arrow occurrences.
 */
export function validateViewNotation(
  block: AnyNotationBlock,
  profile: Profile,
  document: SemanticDocument,
  view: ViewDocument,
): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const resolver = createTypeResolver(document);
  const v2 = isV2Block(block);
  const rules = v2 ? DIAGRAM_NOTATION_V2_RULES : DIAGRAM_NOTATION_RULES;
  const mode = block.mode ?? rules.defaultMode;

  const resolveEntitySpec = (entity: Entity) => {
    const direct = block.entityTypes[entity.type];
    let familyType: string | undefined;
    if (direct === undefined) {
      const resolution = resolver.resolve(profile, entity.type);
      if (resolution.ok) familyType = resolution.resolved.familyType;
    }
    const spec = direct ?? (familyType !== undefined ? block.entityTypes[familyType] : undefined);
    const resolved = resolveNotationEntity(block, entity, familyType);
    return { spec, resolved, familyType };
  };

  for (const [occId, occ] of Object.entries(view.entityOccurrences).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const entity = document.entities[occ.entity];
    if (entity === undefined || entity.profile !== profile.id) continue;
    const { spec, resolved } = resolveEntitySpec(entity);
    if (spec === undefined || resolved === undefined) {
      if (mode === "strict") {
        diagnostics.push(
          diagnostic({
            code: "unknown-entity-type",
            path: `entityOccurrences.${occId}`,
            message: `entity ${entity.id} of type ${entity.type} has no notation mapping in ${profile.id}`,
            refs: [occId, entity.id],
          }),
        );
      }
      continue;
    }
    if (occ.group !== undefined) {
      const group = view.groups[occ.group];
      const parentOcc = group?.occurrence !== undefined ? view.entityOccurrences[group.occurrence] : undefined;
      const parentEntity = parentOcc !== undefined ? document.entities[parentOcc.entity] : undefined;
      if (parentEntity !== undefined && parentEntity.profile === profile.id) {
        const parentInfo = resolveEntitySpec(parentEntity);
        const parentHolds = parentInfo.spec?.holds ?? [];
        const roleRule = (rules.roles as Readonly<Record<string, { readonly holdsEffectiveFor?: string }>>)[
          parentInfo.spec?.role ?? ""
        ];
        const holdsActive =
          roleRule?.holdsEffectiveFor === undefined || parentInfo.resolved?.variant === roleRule.holdsEffectiveFor;
        if (!holdsActive || !(parentHolds as readonly string[]).includes(resolved.role)) {
          diagnostics.push(
            diagnostic({
              code: "occurrence-endpoint-mismatch",
              path: `entityOccurrences.${occId}.group`,
              message: `notation role ${parentInfo.spec?.role ?? "unknown"} (${parentEntity.type}) cannot hold ${resolved.role} (${entity.type})`,
              refs: [occId, occ.group],
            }),
          );
        }
      }
    }
  }

  for (const [relOccId, relOcc] of Object.entries(view.relationOccurrences).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const relation = document.relations[relOcc.relation];
    if (relation === undefined || relation.profile !== profile.id) continue;
    const base = block.relationTypes[relation.type] === undefined ? relationBaseType(document, profile, relation) : undefined;
    const resolvedRel = resolveNotationRelation(block, profile, relation, base);
    if (resolvedRel === undefined) {
      if (mode === "strict") {
        diagnostics.push(
          diagnostic({
            code: "unknown-relation-type",
            path: `relationOccurrences.${relOccId}`,
            message: `relation ${relation.id} of type ${relation.type} has no notation mapping in ${profile.id}`,
            refs: [relOccId, relation.id],
          }),
        );
      }
      continue;
    }
    if (resolvedRel.encoding !== "arrow") {
      diagnostics.push(
        diagnostic({
          code: "occurrence-endpoint-mismatch",
          path: `relationOccurrences.${relOccId}`,
          message: `relation ${relation.id} (${relation.type}) uses ${resolvedRel.encoding} encoding and cannot be drawn as a routed arrow occurrence`,
          refs: [relOccId, relation.id],
        }),
      );
    }
  }

  for (const [groupKey, group] of Object.entries(view.groups).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (group.occurrence === undefined) continue;
    const occ = view.entityOccurrences[group.occurrence];
    const entity = occ !== undefined ? document.entities[occ.entity] : undefined;
    if (entity === undefined || entity.profile !== profile.id) continue;
    const { spec } = resolveEntitySpec(entity);
    const resolution = resolver.resolve(profile, entity.type);
    const profileFoldable = resolution.ok && (resolution.resolved.container || resolution.resolved.foldable);
    const holdsCount = spec?.holds?.length ?? 0;
    if (!profileFoldable && (!v2 || holdsCount === 0)) {
      diagnostics.push(
        diagnostic({
          code: "occurrence-endpoint-mismatch",
          path: `groups.${groupKey}.occurrence`,
          message: `fold group ${groupKey} binds ${group.occurrence} (${entity.type}) which declares no notation holds`,
          refs: [group.occurrence, entity.id],
        }),
      );
    }
  }

  return diagnostics;
}

/**
 * True when an entity's `diagram-notation@2` mapping declares non-empty `holds`
 * (allowing non-`container` ArchiMate parents to bind `VisualGroup` folds in
 * `validateView` without mutating `archimate2Profile`).
 *
 * Scoped strictly to `diagram-notation@2` so `@1` profiles (`process@1` lanes)
 * keep their frozen behaviour (`REQ-R7-28`).
 */
export function notationAllowsHolds(
  profile: Profile,
  entity: Entity,
  resolver: TypeResolver,
): boolean {
  const block = notationForProfile(entity.profile);
  if (block === undefined || !isV2Block(block)) return false;
  let node = block.entityTypes[entity.type];
  if (node === undefined) {
    const resolution = resolver.resolve(profile, entity.type);
    if (resolution.ok) node = block.entityTypes[resolution.resolved.familyType];
  }
  return node?.holds !== undefined && node.holds.length > 0;
}

/** Return the embedded notation block (`diagram-notation@1` or `@2`) for a shipped profile, if any. */
export function notationForProfile(profileId: typeof PROCESS_PROFILE_ID): NotationBlock;
export function notationForProfile(profileId: typeof ARCHIMATE2_PROFILE_ID): NotationBlockV2;
export function notationForProfile(profileId: ProfileId): AnyNotationBlock | undefined;
export function notationForProfile(profileId: ProfileId): AnyNotationBlock | undefined {
  if (profileId === PROCESS_PROFILE_ID) return processNotation;
  if (profileId === ARCHIMATE2_PROFILE_ID) return archimate2Notation;
  return undefined;
}
