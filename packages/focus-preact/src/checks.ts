/**
 * Relational validators (spec §7.1, §7.2), evaluated over a component instance.
 *
 * WHY THIS IS NOT IN `validate/index.ts`
 * The gate and the runtime must apply the SAME predicate, and the runtime is
 * bundled into a browser artifact: importing the gate there would drag the whole
 * Node-facing half (filesystem, snapshot admission) into a document that must
 * open offline. One pure function, two callers — the gate against the initial
 * instance, the dispatcher against the prospective state (§7.2: "Checks MUST be
 * evaluated against initial instances and prospective runtime state").
 *
 * WHAT A POINTER MAY REACH
 * Own object properties only. `resolvePointer` never indexes an array, so
 * `/slots/panels` reads the array a check needs and `/props/values/rows/0`
 * finds nothing — which is the refusal §7.2 asks for, not a lookup.
 */

import { canonicalize } from "./canonical.js";
import type { JsonValue } from "./canonical.js";
import type { Refusal } from "./codes.js";
import { resolvePointer } from "./pointer.js";
import type { Check, ComponentSection, Contract } from "./types.js";

function refusal(code: Refusal["code"], path: string, detail: string): Refusal {
  return { code, path, detail };
}

export function evaluateChecks(section: ComponentSection, contract: Contract, at: string, refusals: Refusal[]): void {
  const root = section as unknown as JsonValue;
  const read = (pointer: string): JsonValue | undefined => {
    const resolved = resolvePointer(root, pointer);
    if (!resolved.found) {
      refusals.push(refusal("CHECK_VALUE_ABSENT", at, `pointer ${pointer} resolves to nothing`));
      return undefined;
    }
    return resolved.value;
  };
  for (const [index, check] of (contract.checks ?? []).entries()) {
    const path = `${at}/checks/${index}`;
    const kind = (check as Check).kind;
    if (kind === "unique") {
      const value = read((check as { path: string }).path);
      if (value === undefined) continue;
      if (!Array.isArray(value)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "unique expects an array"));
        continue;
      }
      const seen = new Set<string>();
      for (const item of value) {
        const key = canonicalize(item);
        if (seen.has(key)) {
          refusals.push(refusal("CHECK_FAILED", path, `duplicate member ${key}`));
          break;
        }
        seen.add(key);
      }
    } else if (kind === "rowWidth") {
      const rows = read((check as { rows: string }).rows);
      const columns = read((check as { columns: string }).columns);
      if (rows === undefined || columns === undefined) continue;
      if (!Array.isArray(rows) || !Array.isArray(columns)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "rowWidth expects two arrays"));
        continue;
      }
      for (const [rowIndex, row] of rows.entries()) {
        if (!Array.isArray(row)) {
          refusals.push(refusal("CHECK_TYPE_MISMATCH", path, `row ${rowIndex} is not an array`));
          break;
        }
        if (row.length !== columns.length) {
          refusals.push(refusal("CHECK_FAILED", path, `row ${rowIndex} has ${row.length} cells for ${columns.length} columns`));
          break;
        }
      }
    } else if (kind === "member") {
      const value = read((check as { value: string }).value);
      const array = read((check as { array: string }).array);
      if (value === undefined || array === undefined) continue;
      if (!Array.isArray(array)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "member expects an array"));
        continue;
      }
      const key = canonicalize(value);
      if (!array.some((item) => canonicalize(item) === key)) {
        refusals.push(refusal("CHECK_FAILED", path, `${key} is not a member of the declared array`));
      }
    } else if (kind === "sameLength") {
      const left = read((check as { left: string }).left);
      const right = read((check as { right: string }).right);
      if (left === undefined || right === undefined) continue;
      if (!Array.isArray(left) || !Array.isArray(right)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "sameLength expects two arrays"));
        continue;
      }
      if (left.length !== right.length) refusals.push(refusal("CHECK_FAILED", path, `${left.length} vs ${right.length}`));
    } else if (kind === "index") {
      const value = read((check as { value: string }).value);
      const array = read((check as { array: string }).array);
      if (value === undefined || array === undefined) continue;
      if (typeof value !== "number" || !Number.isInteger(value) || !Array.isArray(array)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "index expects an integer and an array"));
        continue;
      }
      if (value < 0 || value >= array.length) refusals.push(refusal("CHECK_FAILED", path, `${value} is outside 0..${array.length - 1}`));
    } else {
      refusals.push(refusal("CHECK_INVALID_PATH", path, "unknown check kind"));
    }
  }
}
