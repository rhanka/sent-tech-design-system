import type { ResolvedCitation, SourcePayload, SourceProvenance, ValidatorEntity } from "./contract.js";

/** Outcome of a guard over untrusted bundle JSON: bad data is listed, never thrown. */
export type GuardResult<T> = { ok: true; value: T; problems: [] } | { ok: false; problems: string[] };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isNat = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isSha256 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const isFieldValue = (v: unknown): boolean => v === null || typeof v === "string";
const isValueRef = (v: unknown): boolean =>
  isRec(v) && isNat(v.revision) && (v.digest === undefined || isSha256(v.digest));
const isValuedRef = (v: unknown): v is Rec => isRec(v) && isFieldValue(v.value) && isValueRef(v.valueRef);
const isStreamRef = (v: unknown): boolean =>
  isRec(v) && Object.keys(v).length === 3 && isText(v.scopeRef) && isText(v.subjectRef) && isText(v.slot);
const KINDS: unknown[] = ["pdf", "markdown", "text", "html", "docx"];
const CARRIERS: unknown[] = ["prep-json", "ocr-json", "frontmatter", "origin-json"];
const RASTER: unknown[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const ACTIONS: unknown[] = ["confirm", "correct", "reject", "enter-value", "uncertain", "ask"];
const FIELD_STATUSES: unknown[] = ["undecided", "decided", "open-inquiry", "stale"];
/** Absolute (POSIX, Windows drive, UNC, URL scheme) or holding a ".." segment. */
const escapes = (locator: string): boolean =>
  /^(?:[\\/]|[A-Za-z][A-Za-z0-9+.-]*:)/.test(locator) || locator.split(/[\\/]/).includes("..");
const result = <T>(value: unknown, problems: string[]): GuardResult<T> =>
  problems.length > 0 ? { ok: false, problems } : { ok: true, value: value as T, problems: [] };

function artifact(a: unknown, at: string, problems: string[]): unknown {
  if (!isRec(a) || !isText(a.artifactId)) return void problems.push(`${at}: not a SourceArtifact`);
  const say = (problem: string) => problems.push(`${at}: ${problem}`);
  if (a.linkKind !== "file" && a.linkKind !== "url") say("unknown linkKind");
  if (a.kind !== null && !KINDS.includes(a.kind)) say("unknown kind");
  if (a.linkKind === "file" && (a.kind === null || !isText(a.mediaType))) say("a file rung needs kind and mediaType");
  if (a.locator !== null && (!isText(a.locator) || escapes(a.locator))) say("locator is not bundle-relative");
  if (a.available === true && a.locator === null) say("available without a locator");
  const { carrier, ...rest } = a;
  const openHref = a.kind !== "html" && a.available === true && isText(a.openHref) ? a.openHref : null;
  return { ...rest, ...(CARRIERS.includes(carrier) ? { carrier } : {}), openHref };
}
/** §2.1. Normalises as it checks: openHref forced to null (html, unavailable), unknown carrier dropped. */
export function guardSources(input: unknown): GuardResult<SourceProvenance[]> {
  if (!Array.isArray(input)) return result(null, ["sources: not an array"]);
  const problems: string[] = [];
  const value = input.map((s: unknown, i) => {
    const at = `sources[${i}]`;
    if (!isRec(s) || !isText(s.sourceId) || !Array.isArray(s.chain)) return void problems.push(`${at}: not a SourceProvenance`);
    return { ...s, chain: s.chain.map((a: unknown, j) => artifact(a, `${at}.chain[${j}]`, problems)) };
  });
  return result(value, problems);
}

function span(anchor: unknown, at: string, problems: string[]): void {
  const s = isRec(anchor) ? anchor.span : undefined;
  if (s === undefined) return;
  const p = isRec(s) && isRec(s.projection) ? s.projection : {};
  const named = isText(p.name) && isText(p.version) && isSha256(p.artifactSha256);
  if (!(named && isRec(s) && isNat(s.start) && isNat(s.end) && s.end >= s.start)) problems.push(`${at}: malformed span`);
}
/** §2.3 and §2.4: unique citationId, sourceId string or null, well-formed spans. */
export function guardCitations(input: unknown): GuardResult<ResolvedCitation[]> {
  if (!Array.isArray(input)) return result(null, ["citations: not an array"]);
  const problems: string[] = [];
  const seen = new Set<string>();
  input.forEach((c: unknown, i) => {
    const at = `citations[${i}]`;
    if (!isRec(c) || !isText(c.citationId)) return void problems.push(`${at}: not a ResolvedCitation`);
    if (seen.has(c.citationId)) problems.push(`${at}: duplicate citationId`);
    seen.add(c.citationId);
    if (c.sourceId !== null && !isText(c.sourceId)) problems.push(`${at}: sourceId is neither a string nor null`);
    span(c.citedAnchor, `${at}.citedAnchor`, problems);
    span(c.displayAnchor, `${at}.displayAnchor`, problems);
  });
  return result(input, problems);
}
/** §2.2: known kind; for html, the frozen projection name and raster-only assets. */
export function guardSourcePayload(input: unknown): GuardResult<SourcePayload> {
  if (!isRec(input) || !KINDS.includes(input.kind)) return result(null, ["payload: unknown kind"]);
  const problems: string[] = [];
  const { projection: p, assets } = input.kind === "html" ? input : {};
  if (p !== undefined && !(isRec(p) && p.name === "engram.html.sanitized" && p.version === "1")) problems.push("payload: unknown projection");
  for (const [url, asset] of Object.entries(isRec(assets) ? assets : {})) {
    if (!isRec(asset) || !RASTER.includes(asset.mediaType)) problems.push(`payload.assets[${url}]: not a raster media type`);
  }
  return result(input, problems);
}

function validatorField(f: unknown, at: string, problems: string[]): void {
  if (!isRec(f) || !isText(f.fieldKey)) return void problems.push(`${at}: not a ValidatorField`);
  const say = (problem: string) => problems.push(`${at}: ${problem}`);
  if (!isStreamRef(f.stream)) say("stream is not the three-key object");
  if (f.groupRole !== undefined && f.groupRole !== "presence" && f.groupRole !== "member") say("unknown groupRole");
  if (f.proposed !== null && f.proposed !== "not-shown" && !isValuedRef(f.proposed)) say("malformed proposed");
  if (f.effective !== null && (!isValuedRef(f.effective) || (f.effective.by !== "ai" && f.effective.by !== "human"))) {
    say("malformed effective");
  }
  if (f.humanDecisionRevision !== null && !isNat(f.humanDecisionRevision)) say("malformed humanDecisionRevision");
  if (f.humanSelectedValueRef !== null && !isValueRef(f.humanSelectedValueRef)) say("malformed humanSelectedValueRef");
  if (!Array.isArray(f.allowedActions) || f.allowedActions.some((a) => !ACTIONS.includes(a))) say("unknown allowedActions entry");
  if (!Array.isArray(f.rejectReasons) || f.rejectReasons.some((r) => !isRec(r) || !isText(r.code) || !isText(r.label))) {
    say("malformed rejectReasons");
  }
  if (!FIELD_STATUSES.includes(f.status)) say("unknown status");
  if (!isNat(f.expectedRevision)) say("malformed expectedRevision");
  if (typeof f.readOnly !== "boolean") say("malformed readOnly");
}

/** §2.6: validates an untrusted ValidatorEntity without throwing. */
export function guardValidatorEntity(input: unknown): GuardResult<ValidatorEntity> {
  if (!isRec(input) || !isText(input.entityId) || !Array.isArray(input.groups)) {
    return result(null, ["entity: not a ValidatorEntity"]);
  }
  const problems: string[] = [];
  if (!Array.isArray(input.sourceIds) || input.sourceIds.some((s) => !isText(s))) problems.push("entity.sourceIds: must be strings");
  if (input.addGroup !== undefined && (!isRec(input.addGroup) || !isText(input.addGroup.schemaKey) || !isNat(input.addGroup.remaining))) {
    problems.push("entity.addGroup: malformed addGroup");
  }
  input.groups.forEach((g: unknown, i) => {
    const at = `entity.groups[${i}]`;
    if (!isRec(g) || !isText(g.groupId) || !Array.isArray(g.fields)) return void problems.push(`${at}: not a ValidatorGroup`);
    g.fields.forEach((f: unknown, j) => validatorField(f, `${at}.fields[${j}]`, problems));
  });
  return result(input, problems);
}
