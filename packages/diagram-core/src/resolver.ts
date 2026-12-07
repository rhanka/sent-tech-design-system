/**
 * The shared type resolver (M3 §5.1).
 *
 * One resolver accepts (document, owning profile context, type id). It
 * resolves profile types or additive document refinements, follows the full
 * base chain with a visited set, and returns the effective schema, the nearest
 * declared family type, the inherited container capability and the ordered
 * ancestry — or a structured refusal (unknown base, cross-owner base without
 * an admitted join, cycle, inherited attribute redeclaration) that the caller
 * reports with the pinned literal for its stage.
 *
 * A concrete document refinement of an abstract profile base remains
 * instantiable; the abstract flag prohibits instantiating the base itself and
 * is not inherited as a blanket prohibition.
 *
 * Cached results are scoped to the document revision and the exact profile
 * context; a cache never crosses pins.
 */

import type { AttributeSchema } from "./attributes.js";
import { digestProfile, stableStringify } from "./bindings.js";
import type { SemanticDocument, TypeDefinition } from "./document.js";
import { type Diagnostic, diagnostic } from "./diagnostics.js";
import {
  deleteSupplantedEntries,
  findSupplantedKeys,
  mergeAttributeOrigins,
  resolveEntityTypeRef,
  type AttributeOriginEntry,
  type EntityTypeDeclaration,
  type Profile,
  type ProfileId,
  type ProfileRegistry,
} from "./profile.js";
import { generic2Profile } from "./profiles/generic2.js";

const GENERIC2_RESOLUTION_DIGEST = digestProfile(generic2Profile);

export interface ResolvedType {
  readonly profileId: ProfileId;
  readonly typeId: string;
  /** Self-first chain: the queried id, then each base up to the root. */
  readonly ancestry: readonly string[];
  /** Nearest chain member declared by the profile (the family root for roles). */
  readonly familyType: string;
  readonly schemas: readonly AttributeSchema[];
  /** Inherited container capability; never acquired by geometry. */
  readonly container: boolean;
  /** Inherited foldability; declarable on abstract types and inherited by concrete subtypes. */
  readonly foldable: boolean;
  /** Whether the queried id itself is an abstract profile type. */
  readonly abstract: boolean;
  /** Declaring profile per effective attribute name, for cross-profile K2/K6 resolution. */
  readonly schemaOwners?: Readonly<Record<string, Profile>>;
}

export type TypeResolution =
  | { readonly ok: true; readonly resolved: ResolvedType }
  | { readonly ok: false; readonly diagnostic: Diagnostic; readonly failedType: string };

export interface TypeResolver {
  resolve(profile: Profile, typeId: string): TypeResolution;
  /** The document revision the cache is currently scoped to. */
  readonly revision: number;
}

type ChainNode =
  | { readonly kind: "profile"; readonly id: string; readonly owner: Profile; readonly decl: EntityTypeDeclaration }
  | { readonly kind: "definition"; readonly definition: TypeDefinition };

class CycleThrown {
  constructor(readonly cycle: readonly string[]) {}
}

class UnknownBaseThrown {
  constructor(
    readonly fromId: string,
    readonly baseId: string,
  ) {}
}

class RedeclarationThrown {
  constructor(
    readonly definitionId: string,
    readonly attribute: string,
    readonly baseType: string,
  ) {}
}

class ProfileConflictThrown {
  constructor(
    readonly typeId: string,
    readonly attribute: string,
  ) {}
}

interface CachedProfileDigest {
  readonly digest: string;
  readonly id: ProfileId;
  readonly version: number;
  readonly name: string;
  readonly completeness: Profile["completeness"];
  readonly entityTypes: Profile["entityTypes"];
  readonly entityTypesLength: number;
  readonly portTypes: Profile["portTypes"];
  readonly portTypesLength: number;
  readonly relationTypes: Profile["relationTypes"];
  readonly relationTypesLength: number;
  readonly constraints: Profile["constraints"];
  readonly constraintsLength: number;
  readonly limits: Profile["limits"];
  readonly notes: Profile["notes"];
  readonly notesLength: number;
}

function sameProfileShape(cached: CachedProfileDigest, profile: Profile): boolean {
  return (
    cached.id === profile.id &&
    cached.version === profile.version &&
    cached.name === profile.name &&
    cached.completeness === profile.completeness &&
    cached.entityTypes === profile.entityTypes &&
    cached.entityTypesLength === profile.entityTypes.length &&
    cached.portTypes === profile.portTypes &&
    cached.portTypesLength === profile.portTypes.length &&
    cached.relationTypes === profile.relationTypes &&
    cached.relationTypesLength === profile.relationTypes.length &&
    cached.constraints === profile.constraints &&
    cached.constraintsLength === profile.constraints.length &&
    cached.limits === profile.limits &&
    cached.notes === profile.notes &&
    cached.notesLength === profile.notes.length
  );
}

export function createTypeResolver(document: SemanticDocument, registry?: ProfileRegistry): TypeResolver {
  let revision = document.revision;
  let cache = new Map<string, TypeResolution>();
  let profileDigests = new Map<Profile, CachedProfileDigest>();

  const memoisedDigestOf = (profile: Profile): string => {
    const cached = profileDigests.get(profile);
    if (cached !== undefined && sameProfileShape(cached, profile)) {
      return cached.digest;
    }
    const digest = digestProfile(profile);
    profileDigests.set(profile, {
      digest,
      id: profile.id,
      version: profile.version,
      name: profile.name,
      completeness: profile.completeness,
      entityTypes: profile.entityTypes,
      entityTypesLength: profile.entityTypes.length,
      portTypes: profile.portTypes,
      portTypesLength: profile.portTypes.length,
      relationTypes: profile.relationTypes,
      relationTypesLength: profile.relationTypes.length,
      constraints: profile.constraints,
      constraintsLength: profile.constraints.length,
      limits: profile.limits,
      notes: profile.notes,
      notesLength: profile.notes.length,
    });
    return digest;
  };

  const nodeOf = (rootProfile: Profile, currentOwner: Profile, id: string): ChainNode | undefined => {
    const resolved = resolveEntityTypeRef(currentOwner, id, registry, rootProfile.id);
    if (resolved !== undefined) {
      return { kind: "profile", id: resolved.canonicalId, owner: resolved.owner, decl: resolved.decl };
    }
    const definition = document.typeDefinitions[id];
    // A refinement belongs to exactly one owning context: a definition filed
    // under another profile is not resolvable here. There is no admitted join
    // in this lot, so a cross-owner base refuses at the use site.
    if (definition !== undefined && definition.profile === currentOwner.id) return { kind: "definition", definition };
    return undefined;
  };

  const resolveInto = (profile: Profile, typeId: string, profileDigest: string): TypeResolution => {
    const rootNode = nodeOf(profile, profile, typeId);
    if (rootNode === undefined) {
      return {
        ok: false,
        diagnostic: diagnostic({
          code: "unknown-entity-type",
          path: `profiles.${profile.id}.entityTypes.${typeId}`,
          message: `neither profile ${profile.id} nor the document declares entity type ${typeId}`,
          details: { type: typeId, profile: profile.id },
        }),
        failedType: typeId,
      };
    }

    // Depth-first walk, base-first, on an explicit stack with visited state:
    // every base resolves before the node that refines it, so a
    // redeclaration sees the full inherited schema set. No frame is ever
    // entered twice and no call recurses, so a 5 000-deep additive chain
    // resolves without a stack overflow (§5.1, §3.4).
    const ancestryPreOrder: string[] = [];
    const nodeResults = new Map<
      string,
      { readonly kind: ChainNode["kind"]; readonly entries: Map<string, AttributeOriginEntry[]>; readonly supplanted: Set<string> }
    >();
    const containerTextDefaults = new Set<string>();
    const seen = new Set<string>();
    const path: string[] = [];
    const onPath = new Set<string>();
    let container = false;
    let foldable = false;

    interface Frame {
      readonly id: string;
      readonly owner: Profile;
      readonly node: ChainNode;
      readonly bases: readonly string[];
      readonly resolvedBases: string[];
      nextBase: number;
    }
    const basesOf = (node: ChainNode): readonly string[] =>
      node.kind === "definition" ? [node.definition.baseType] : (node.decl.supertypes ?? []);
    const processFrame = (frame: Frame): void => {
      const { id, node, owner, resolvedBases } = frame;
      let entries: Map<string, AttributeOriginEntry[]>;
      let supplanted: Set<string>;
      if (resolvedBases.length === 1) {
        const onlyBaseId = resolvedBases[0] as string;
        const baseResult = nodeResults.get(onlyBaseId);
        if (baseResult === undefined) {
          entries = new Map();
          supplanted = new Set();
        } else if (node.kind === "definition" && baseResult.kind === "definition") {
          // Single-parent definition chains transfer ownership in O(1) to keep 5000-deep chains linear.
          entries = baseResult.entries;
          supplanted = baseResult.supplanted;
          nodeResults.delete(onlyBaseId);
        } else {
          supplanted = new Set(baseResult.supplanted);
          entries = new Map();
          mergeAttributeOrigins(entries, baseResult.entries, supplanted);
        }
      } else {
        supplanted = new Set();
        for (const baseId of resolvedBases) {
          const baseResult = nodeResults.get(baseId);
          if (baseResult === undefined) continue;
          for (const key of baseResult.supplanted) supplanted.add(key);
        }
        entries = new Map();
        for (const baseId of resolvedBases) {
          const baseResult = nodeResults.get(baseId);
          if (baseResult !== undefined) mergeAttributeOrigins(entries, baseResult.entries, supplanted);
        }
      }

      if (node.kind === "definition") {
        for (const schema of node.definition.attributes) {
          if (entries.has(schema.name) && !containerTextDefaults.has(schema.name)) {
            throw new RedeclarationThrown(node.definition.id, schema.name, node.definition.baseType);
          }
        }
        for (const schema of node.definition.attributes) {
          containerTextDefaults.delete(schema.name);
          entries.set(schema.name, [
            { originProfileId: owner.id, originTypeId: node.definition.id, owner, schema },
          ]);
        }
      } else {
        if (node.decl.container === true) container = true;
        if (node.decl.foldable === true) foldable = true;
        for (const schema of node.decl.attributes) {
          if (schema.supplants === undefined) continue;
          for (const key of findSupplantedKeys(schema.supplants, owner, entries)) supplanted.add(key);
        }
        deleteSupplantedEntries(entries, supplanted);
        // Detect conflicts among surviving inherited branches before folding own attributes.
        for (const [name, list] of entries) {
          if (list.length > 1 && new Set(list.map((e) => stableStringify(e.schema))).size > 1) {
            throw new ProfileConflictThrown(node.decl.id, name);
          }
        }
        // A profile subtype redeclaring an inherited attribute with an
        // incompatible schema refuses resolution unless it declares `supplants`.
        for (const schema of node.decl.attributes) {
          const existing = entries.get(schema.name);
          if (existing !== undefined) {
            const schemaStr = stableStringify(schema);
            if (existing.some((e) => stableStringify(e.schema) !== schemaStr)) {
              throw new ProfileConflictThrown(node.decl.id, schema.name);
            }
          } else {
            entries.set(schema.name, [
              { originProfileId: owner.id, originTypeId: node.decl.id, owner, schema },
            ]);
          }
        }
      }
      if (node.kind === "profile" && node.decl.id === "container" && profileDigest === GENERIC2_RESOLUTION_DIGEST) {
        containerTextDefaults.add("kicker");
        containerTextDefaults.add("description");
      }
      nodeResults.set(id, { kind: node.kind, entries, supplanted });
      seen.add(id);
    };

    try {
      const rootId = rootNode.kind === "profile" ? rootNode.id : typeId;
      const rootOwner = rootNode.kind === "profile" ? rootNode.owner : profile;
      const stack: Frame[] = [
        { id: rootId, owner: rootOwner, node: rootNode, bases: basesOf(rootNode), resolvedBases: [], nextBase: 0 },
      ];
      path.push(rootId);
      onPath.add(rootId);
      ancestryPreOrder.push(rootId);
      while (stack.length > 0) {
        const frame = stack[stack.length - 1] as Frame;
        if (frame.nextBase < frame.bases.length) {
          const baseId = frame.bases[frame.nextBase] as string;
          frame.nextBase += 1;
          const base = nodeOf(profile, frame.owner, baseId);
          if (base === undefined) {
            if (seen.has(baseId)) continue;
            if (onPath.has(baseId)) throw new CycleThrown([...path.slice(path.indexOf(baseId)), baseId]);
            throw new UnknownBaseThrown(frame.id, baseId);
          }
          const canonicalBaseId = base.kind === "profile" ? base.id : baseId;
          frame.resolvedBases.push(canonicalBaseId);
          if (seen.has(canonicalBaseId)) continue;
          if (onPath.has(canonicalBaseId)) {
            throw new CycleThrown([...path.slice(path.indexOf(canonicalBaseId)), canonicalBaseId]);
          }
          const baseOwner = base.kind === "profile" ? base.owner : frame.owner;
          stack.push({
            id: canonicalBaseId,
            owner: baseOwner,
            node: base,
            bases: basesOf(base),
            resolvedBases: [],
            nextBase: 0,
          });
          path.push(canonicalBaseId);
          onPath.add(canonicalBaseId);
          ancestryPreOrder.push(canonicalBaseId);
        } else {
          processFrame(frame);
          stack.pop();
          path.pop();
          onPath.delete(frame.id);
        }
      }
    } catch (thrown) {
      if (thrown instanceof CycleThrown) {
        const cycle = thrown.cycle.join(">");
        return {
          ok: false,
          diagnostic: diagnostic({
            code: "type-definition-conflict",
            path: `typeDefinitions.${typeId}.baseType`,
            message: `type definition ${typeId} closes base cycle ${cycle}`,
            refs: [],
            details: { check: "resolution-cycle", cycle },
          }),
          failedType: typeId,
        };
      }
      if (thrown instanceof UnknownBaseThrown) {
        return {
          ok: false,
          diagnostic: diagnostic({
            code: "unknown-entity-type",
            path: `typeDefinitions.${thrown.fromId}.baseType`,
            message: `profile ${profile.id} does not declare base type ${thrown.baseId}`,
          }),
          failedType: typeId,
        };
      }
      if (thrown instanceof RedeclarationThrown) {
        return {
          ok: false,
          diagnostic: diagnostic({
            code: "type-definition-conflict",
            path: `typeDefinitions.${thrown.definitionId}.attributes.${thrown.attribute}`,
            message:
              `type definition ${thrown.definitionId} redeclares ${thrown.attribute}, ` +
              `which base type ${thrown.baseType} already declares; refinements are additive only`,
            details: { attribute: thrown.attribute, baseType: thrown.baseType },
          }),
          failedType: typeId,
        };
      }
      if (thrown instanceof ProfileConflictThrown) {
        return {
          ok: false,
          diagnostic: diagnostic({
            code: "attribute-conflict",
            path: `profiles.${profile.id}.entityTypes.${thrown.typeId}.attributes.${thrown.attribute}`,
            message: `inherited attribute ${thrown.attribute} has incompatible schemas on ${thrown.typeId}`,
            refs: [],
            details: { attribute: thrown.attribute, type: thrown.typeId },
          }),
          failedType: typeId,
        };
      }
      throw thrown;
    }

    const rootKey = rootNode.kind === "profile" ? rootNode.id : typeId;
    const rootResult = nodeResults.get(rootKey);
    const schemas: AttributeSchema[] = [];
    const schemaOwners: Record<string, Profile> = {};
    if (rootResult !== undefined) {
      for (const [name, list] of rootResult.entries) {
        const winner = list[0];
        if (winner === undefined) continue;
        schemas.push(winner.schema);
        schemaOwners[name] = winner.owner;
      }
    }
    const ancestry = ancestryPreOrder;
    const familyType =
      ancestry.find((id) => resolveEntityTypeRef(profile, id, registry, profile.id) !== undefined) ?? typeId;
    const startDeclared = rootNode.kind === "profile" ? rootNode.decl : undefined;
    return {
      ok: true,
      resolved: {
        profileId: profile.id,
        typeId,
        ancestry,
        familyType,
        schemas,
        container,
        foldable,
        abstract: startDeclared?.abstract === true,
        schemaOwners,
      },
    };
  };

  return {
    get revision() {
      return revision;
    },
    resolve: (profile: Profile, typeId: string): TypeResolution => {
      if (document.revision !== revision) {
        revision = document.revision;
        cache = new Map<string, TypeResolution>();
        profileDigests = new Map<Profile, CachedProfileDigest>();
      }
      // The entry is keyed by the immutable profile identity (id, version and
      // declaration bytes), never by the id alone: two same-id profiles with
      // different contents resolve from their own entries. Revision scoping
      // below is retained unchanged.
      const profileDigest = memoisedDigestOf(profile);
      const key = `${profile.id}::${profileDigest}::${typeId}`;
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const resolution = resolveInto(profile, typeId, profileDigest);
      cache.set(key, resolution);
      return resolution;
    },
  };
}
