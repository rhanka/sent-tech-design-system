/**
 * Readiness of every DS contract for Focus (P1-6 / OD1).
 *
 * WHY NOT AN EXCLUSION LIST
 * The owner decided that every DS component must become A2UI-ready: a code prop
 * is not a permanent exclusion, it is a migration item that receives a typed
 * declarative equivalent. This report therefore classifies each of the 222
 * contracts three ways and lists the exact props that need a descriptor, so the
 * backlog is measurable instead of implied.
 *
 * CLASSIFICATION (contract shape, not availability)
 * - `admissible`            complete Preact cell, no code prop, no URL prop;
 * - `admissible-with-actions` complete cell whose code props are callbacks or
 *                            renderable nodes: they map to action or content
 *                            descriptors (listed in `actionProps`);
 * - `needs-work`            incomplete cell, open-ended map, or a remote/URL
 *                            prop that needs a typed local reference.
 *
 * The five F1 components carry an approved Focus contract in the snapshot; the
 * report shows both the derived-cell verdict and the approved one, and the
 * final `verdict` prefers the approved contract.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ContractSnapshot } from "../types.js";
import { compareOrdinal } from "../json-schema.js";
import type { GenerateContext } from "./index.js";

export const READINESS_FORMAT = "focus-readiness/v1";

export type ReadinessVerdict = "admissible" | "admissible-with-actions" | "needs-work";

/**
 * How much the row's verdict is actually worth.
 * - `verified`  the verdict comes from an approved Focus contract, admitted in
 *                the snapshot and pinned by its `contractDigest`;
 * - `estimated` the verdict is derived from the react index cell: no admitted
 *                declaration, no adapter digest, no declared slots. It is a
 *                migration estimate, never a claim that the component is
 *                available to a conforming renderer today.
 */
export type ReadinessEvidence = "verified" | "estimated";

export interface ReadinessRow {
  componentId: string;
  contractDigest: string;
  verdict: ReadinessVerdict;
  evidence: ReadinessEvidence;
  reason: string;
  generated: {
    completeness: "complete" | "partial" | "none";
    verdict: ReadinessVerdict;
    actionProps: string[];
    blockingProps: string[];
    reasons: string[];
  };
  focusSnapshot: { status: ReadinessVerdict; contractDigest: string } | null;
  slots: { declared: number; bound: number };
}

export interface ReadinessReport {
  format: typeof READINESS_FORMAT;
  basis: {
    index: "component-contract-index.json";
    revision: string;
    frameworkCell: "react";
    /** What `verified` and `estimated` rows each rest on. */
    evidence: string;
    mapping: string;
  };
  counts: {
    total: number;
    /** `verified + estimated === total`: readiness never mixes the two. */
    evidence: Record<ReadinessEvidence, number>;
    verdict: Record<ReadinessVerdict, number>;
    eligible: number;
    generatedVerdict: Record<ReadinessVerdict, number>;
    needsWorkReasons: Record<string, number>;
  };
  rows: ReadinessRow[];
}

const REMOTE_URL_PROP = /^(href|src|url|poster|srcset|action|formAction|download)$/;
const SLOT_BOUND = 64;

interface GeneratedContractCell {
  status: "complete" | "partial" | "none";
  reason?: string;
  props?: { properties?: { [key: string]: unknown } };
  events?: { name: string }[];
  dropped?: { kind: string; name: string; reason: string }[];
  replaced?: { name: string; reason: string }[];
  unresolved?: { name: string; reason: string }[];
  slots?: { name: string }[];
}

interface GeneratedContract {
  componentId: string;
  digest: string;
  frameworks: { react: GeneratedContractCell };
}

function classify(cell: GeneratedContractCell): {
  verdict: ReadinessVerdict;
  reasons: string[];
  actionProps: string[];
  blockingProps: string[];
} {
  if (cell.status === "none") {
    return {
      verdict: "needs-work",
      reasons: [`no Preact contract: ${cell.reason ?? "absent from the Preact barrel"}`],
      actionProps: [],
      blockingProps: [],
    };
  }
  if (cell.status === "partial") {
    const dropped = (cell.dropped ?? []).map((item) => item.name);
    const replaced = (cell.replaced ?? []).map((item) => item.name);
    const unresolved = (cell.unresolved ?? []).map((item) => item.name);
    const detail = [
      dropped.length > 0 ? `dropped ${dropped.slice(0, 4).join(", ")}` : "",
      replaced.length > 0 ? `open map ${replaced.slice(0, 4).join(", ")}` : "",
      unresolved.length > 0 ? `unresolved ${unresolved.slice(0, 4).join(", ")}` : "",
    ].filter((item) => item !== "");
    return {
      verdict: "needs-work",
      reasons: [`contract incomplete for Preact${detail.length > 0 ? `: ${detail.join("; ")}` : ""}`],
      actionProps: (cell.events ?? []).map((event) => event.name),
      blockingProps: replaced,
    };
  }
  const propertyNames = Object.keys(cell.props?.properties ?? {}).sort(compareOrdinal);
  const urlProps = propertyNames.filter((name) => REMOTE_URL_PROP.test(name));
  const openMaps = (cell.replaced ?? []).map((item) => item.name);
  const events = (cell.events ?? []).map((event) => event.name);
  const dropped = (cell.dropped ?? [])
    .filter((item) => item.kind === "function" || item.kind === "node")
    .map((item) => item.name);
  if (urlProps.length > 0) {
    return {
      verdict: "needs-work",
      reasons: [`remote or local resource prop needs a typed asset or anchor reference: ${urlProps.join(", ")}`],
      actionProps: [...events, ...dropped].sort(compareOrdinal),
      blockingProps: urlProps,
    };
  }
  if (openMaps.length > 0) {
    return {
      verdict: "needs-work",
      reasons: [`open-ended map has no closed schema: ${openMaps.join(", ")}`],
      actionProps: [...events, ...dropped].sort(compareOrdinal),
      blockingProps: openMaps,
    };
  }
  const codeProps = [...events, ...dropped].sort(compareOrdinal);
  if (codeProps.length > 0) {
    return {
      verdict: "admissible-with-actions",
      reasons: [`code props receive declarative descriptors: ${codeProps.join(", ")}`],
      actionProps: codeProps,
      blockingProps: [],
    };
  }
  return { verdict: "admissible", reasons: ["declarative props only, closed and bounded"], actionProps: [], blockingProps: [] };
}

function readIndex(context: GenerateContext): { revision: string; entries: { componentId: string; path: string }[] } {
  const dir = join(context.repoRoot, "packages", "component-index", "generated");
  const index = JSON.parse(readFileSync(join(dir, "component-contract-index.json"), "utf8")) as {
    contractsRevision: string;
    entries: { componentId: string; path: string }[];
  };
  const files = readdirSync(join(dir, "contracts")).filter((file) => file.endsWith(".json"));
  if (files.length !== index.entries.length) {
    throw new Error(`component-contract-index lists ${index.entries.length} contracts but ${files.length} files exist`);
  }
  return { revision: index.contractsRevision, entries: index.entries };
}

export function buildReadiness(context: GenerateContext, snapshot: ContractSnapshot): ReadinessReport {
  const index = readIndex(context);
  const approved = new Map(snapshot.contracts.map((contract) => [contract.id, contract]));
  const rows: ReadinessRow[] = [];
  const needsWorkReasons: Record<string, number> = {};
  const counts = {
    total: 0,
    verdict: { admissible: 0, "admissible-with-actions": 0, "needs-work": 0 } as Record<ReadinessVerdict, number>,
    eligible: 0,
    evidence: { verified: 0, estimated: 0 },
    generatedVerdict: { admissible: 0, "admissible-with-actions": 0, "needs-work": 0 } as Record<ReadinessVerdict, number>,
    needsWorkReasons,
  };

  for (const entry of index.entries) {
    const contract = JSON.parse(readFileSync(join(context.repoRoot, "packages", "component-index", "generated", entry.path), "utf8")) as GeneratedContract;
    const cell = contract.frameworks.react;
    const generated = classify(cell);
    // Focus contract ids are the DS component names; the index uses kebab-case.
    const focusId = [...approved.values()].find((candidate) => slugOf(candidate.id) === contract.componentId)?.id ?? null;
    const focusContract = focusId === null ? undefined : approved.get(focusId);
    const verdict: ReadinessVerdict = (focusContract?.status as ReadinessVerdict | undefined) ?? generated.verdict;
    const evidence: ReadinessEvidence = focusContract === undefined ? "estimated" : "verified";
    const reason = focusContract?.reason ?? generated.reasons.join("; ");
    if (generated.verdict === "needs-work" && focusContract !== undefined) {
      needsWorkReasons["approved F1 contract supersedes the derived cell"] = (needsWorkReasons["approved F1 contract supersedes the derived cell"] ?? 0) + 1;
    } else if (generated.verdict === "needs-work") {
      const key = generated.reasons[0]?.split(":")[0] ?? "unspecified";
      needsWorkReasons[key] = (needsWorkReasons[key] ?? 0) + 1;
    }
    counts.total += 1;
    counts.evidence[evidence] += 1;
    counts.verdict[verdict] += 1;
    counts.generatedVerdict[generated.verdict] += 1;
    rows.push({
      componentId: focusId ?? contract.componentId,
      contractDigest: contract.digest,
      verdict,
      evidence,
      reason,
      generated: {
        completeness: cell.status,
        verdict: generated.verdict,
        actionProps: generated.actionProps,
        blockingProps: generated.blockingProps,
        reasons: generated.reasons,
      },
      focusSnapshot: focusContract === undefined ? null : { status: focusContract.status as ReadinessVerdict, contractDigest: focusContract.contractDigest },
      slots: { declared: (cell.slots ?? []).length, bound: SLOT_BOUND },
    });
  }

  rows.sort((left, right) => compareOrdinal(left.componentId, right.componentId));
  counts.eligible = counts.verdict.admissible + counts.verdict["admissible-with-actions"];
  const sortedReasons: Record<string, number> = {};
  for (const key of Object.keys(needsWorkReasons).sort(compareOrdinal)) sortedReasons[key] = needsWorkReasons[key] as number;

  return {
    format: READINESS_FORMAT,
    basis: {
      index: "component-contract-index.json",
      revision: index.revision,
      frameworkCell: "react",
      evidence:
        "`verified` rows carry an approved Focus contract admitted in the snapshot, with a pinned contractDigest; `estimated` rows are " +
        "derived from the react contract cell and claim no adapter availability. The two are counted apart so a migration estimate is " +
        "never read as a shipped adapter.",
      mapping:
        "@sentropic/design-system-react is emitted from the Preact source of truth (packages/components-preact), so the react contract " +
        "cell is the Preact cell until the index gains a preact framework key. Slot declarations are absent from that cell, so every slot " +
        "is bounded by the protocol limit (64 children per slot) until a Focus contract declares it.",
    },
    counts: { ...counts, needsWorkReasons: sortedReasons },
    rows,
  };
}

function slugOf(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();
}
