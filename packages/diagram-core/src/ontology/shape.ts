import explorer from "../../schemas/ontology-explorer-1.json" with { type: "json" };
import companion from "../../schemas/ontology-gaps-1.json" with { type: "json" };
import { canonicalBytes, sha256Hex } from "../sha256.js";
import { pointer, reporter, type ExplorerDiagnostic } from "./diagnostics.js";
import type { ExplorerCompanion, NormalizedExplorerDocument } from "./types.generated.js";

// The two pinned schemas use this small subset of 2020-12. No dynamic schema,
// code generation, remote resolution or runtime Ajv dependency in core.
interface Rule {
  $ref?: string;
  type?: string | string[];
  const?: unknown;
  enum?: string[];
  pattern?: string;
  format?: string;
  minLength?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minItems?: number;
  maxItems?: number;
  items?: Rule;
  required?: string[];
  properties?: Record<string, Rule>;
  propertyNames?: Rule;
  additionalProperties?: boolean | Rule;
  default?: unknown;
  allOf?: Array<{ if: { properties: Record<string, Rule> }; then: { required: string[] } }>;
}
type Schema = Rule & { $defs: Record<string, Rule> };
export const utf8Size = (s: string) => {
  let size = 0;
  for (const c of s) {
    const n = c.codePointAt(0)!;
    size += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
  }
  return size;
};

function dateTime(s: string) {
  const match = /^(\d{4})-(\d\d)-(\d\d)[Tt]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day > 0 && day <= ([0,31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][month] ?? 0);
}

export interface ExplorerReadOptions {
  /** Only the static export opts into retaining readable rows after a shape error. */
  recover?: boolean;
  /** Optional host limit on the source's canonical UTF-8 bytes. */
  maxBytes?: number;
}

function read<T>(input: unknown, schema: Schema, options: ExplorerReadOptions) {
  const diagnostics: ExplorerDiagnostic[] = [];
  const gaps = schema === companion;
  const report = reporter(diagnostics, gaps ? "gaps" : "schema");
  const origins = new WeakMap<object,string>();
  let sha256: string | undefined;
  let gapsSha256: string | undefined;
  const gapRefs = new Set<string>(), ambiguousGapRefs = new Set<string>();
  function visit(rule: Rule, value: unknown, path: string, depth: number): unknown {
    function invalid() {
      if (gaps) report("bad-gap",path,"Check the companion header, required gap fields and status.");
      else if (path.endsWith("/href")) report("link-blocked",path,"Link blocked. Supply a valid source address.");
      else if (path === "/$contract" && typeof value === "string")
        report("unknown-contract-major",path,"Cannot read document. Supply ontology-explorer@1.");
      else if (path.startsWith("/hover/")) report("hover-invalid",path,"Description omitted. Check the key and display text.");
      else report("invalid-shape",path,"Check the required fields, type and allowed values.");
      return undefined;
    }
    if (depth > 256) {
      report("limit-exceeded",path,"Reduce the nesting depth.");
      return undefined;
    }
    if (rule.$ref) rule = schema.$defs[rule.$ref.slice("#/$defs/".length)]!;
    if (rule.const !== undefined) return rule.const === value ? value : invalid();
    if (rule.enum) return typeof value === "string" && rule.enum.includes(value) ? value : invalid();
    if (value === null && Array.isArray(rule.type) && rule.type.includes("null")) return null;
    switch (Array.isArray(rule.type) ? rule.type[0] : rule.type) {
      case "boolean": return typeof value === "boolean" ? value : invalid();
      case "integer":
      case "number":
        return typeof value === "number" && (rule.type !== "integer" || Number.isInteger(value)) &&
          (rule.minimum === undefined || value >= rule.minimum) &&
          (rule.maximum === undefined || value <= rule.maximum) &&
          (rule.exclusiveMinimum === undefined || value > rule.exclusiveMinimum) ? value : invalid();
      case "string":
        return typeof value === "string" &&
          (!rule.minLength || value.length >= rule.minLength) && (!rule.pattern || new RegExp(rule.pattern,"u").test(value)) &&
          (!rule.format || dateTime(value)) ? value : invalid();
      case "array": {
        if (!Array.isArray(value) || value.length < (rule.minItems ?? 0) || value.length > (rule.maxItems ?? Infinity)) return invalid();
        // Bind to the original rows before recovery can drop or change any of them.
        if (path === "/gaps") gapsSha256 = sha256Hex(canonicalBytes(value));
        if (path === "/entities" || path === "/lineage/links") {
          for (const row of value) {
            if (typeof row?.id !== "string") continue;
            if (gapRefs.has(row.id)) ambiguousGapRefs.add(row.id);
            gapRefs.add(row.id);
          }
        }
        const rows = value.map((v,i) => {
          const before = diagnostics.length;
          const item = visit(rule.items!,v,path+"/"+i,depth+1);
          // A malformed optional field also invalidates its entire declaration.
          return gaps && diagnostics.length !== before ? undefined : item;
        }).filter(v => v !== undefined);
        return rows.length < (rule.minItems ?? 0) ? invalid() : rows;
      }
      case "object": {
        if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
        const row = value as Record<string,unknown>;
        if (!rule.properties && !rule.additionalProperties) return row; // inert metadata
        const result: Record<string,unknown> = Object.create(null);
        origins.set(result,path);
        const props = rule.properties ?? {};
        const required = new Set(rule.required);
        for (const condition of rule.allOf ?? []) {
          if (Object.entries(condition.if.properties).every(([k,r]) => row[k] === r.const))
            for (const k of condition.then.required) required.add(k);
        }
        let complete = true;
        for (const key of Object.keys(props)) {
          const field = props[key]!;
          const here = path+"/"+key;
          const present = Object.hasOwn(row,key);
          const item = present ? visit(field,row[key],here,depth+1) : undefined;
          if (item !== undefined) result[key] = item;
          else if ("default" in field) result[key] = Array.isArray(field.default) ? [] : field.default;
          else if (required.has(key)) {
            if (!present) report(gaps ? "bad-gap" : "invalid-shape",here,"Supply the required field.");
            complete = false;
          }
        }
        for (const key of Object.keys(row).sort()) {
          if (Object.hasOwn(props,key)) continue;
          const here = path+"/"+pointer(key);
          if (typeof rule.additionalProperties !== "object") {
            if (!gaps && ["geometry","x","y"].includes(key))
              report("unsupported-layout",here,"Custom geometry is unsupported. Read the expanded records below.");
            else report(gaps ? "bad-gap" : "invalid-shape",here,"Remove this unsupported field.");
          } else if (rule.propertyNames?.pattern && !new RegExp(rule.propertyNames.pattern,"u").test(key)) {
            report("hover-invalid",here,"Check the view, kind and description target.");
          } else {
            const item = visit(rule.additionalProperties,row[key],here,depth+1);
            if (item !== undefined) result[key] = item;
          }
        }
        return complete ? result : undefined;
      }
      default: return invalid();
    }
  }
  let value: T | undefined;
  try {
    // Reject cycles, non-data properties, sparse arrays and malformed Unicode
    // before reading any field or invoking an input accessor. Hash before defaults.
    const bytes = canonicalBytes(input);
    if (options.maxBytes !== undefined && utf8Size(bytes) > options.maxBytes)
      report("limit-exceeded","","Reduce the source size for this host.");
    else {
      sha256 = sha256Hex(bytes);
      value = visit(schema,JSON.parse(bytes),"",0) as T | undefined;
    }
  } catch {
    report(gaps ? "bad-gap" : "bad-document","","Supply finite, acyclic JSON data.");
  }
  if (!value && !gaps && !diagnostics.some(d => d.code === "unknown-contract-major" || d.code === "bad-document"))
    report("bad-document","","Cannot read document. Supply ontology-explorer@1, an ID, title and entities.");
  if (!options.recover && diagnostics.length) value = undefined;
  return { value, diagnostics, sha256, origins, gapsSha256, ambiguousGapRefs };
}

export const readDocument = (input: unknown, options: ExplorerReadOptions) =>
  read<NormalizedExplorerDocument>(input, explorer, options);
export const readCompanion = (input: unknown, recover = false) => {
  const result = read<ExplorerCompanion>(input, companion, {recover});
  // Recovery is local to array items. Never repair a header or an envelope.
  if (result.diagnostics.length && (!result.value?.gaps.length ||
      result.diagnostics.some(d => !/^\/gaps\/\d+(?:\/|$)/.test(d.path)))) result.value = undefined;
  return result;
};
