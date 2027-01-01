/**
 * Runtime mapping of declarative actions (P1-6 / OD1).
 *
 * The document never carries code: an ACTION descriptor names an event and a
 * declared signal, and this dispatcher — trusted DS code — validates the
 * payload, checks the permission and writes the local state. The test drives it
 * with a plain map, exactly as the Signals islands do with signals.
 */

import { describe, expect, it } from "vitest";
import type { JsonValue } from "../src/canonical.js";
import { dispatchEvent, initialState } from "../src/runtime/dispatch.js";
import type { RuntimeState } from "../src/runtime/dispatch.js";
import type { ComponentSection, Contract } from "../src/types.js";
import { contract, fixture } from "./helpers.js";

function memory(initial: readonly { name: string; value: JsonValue }[] = []): RuntimeState & { snapshot: () => Record<string, JsonValue> } {
  const map = new Map<string, JsonValue>(initial.map((entry) => [entry.name, entry.value]));
  return {
    get: (name) => map.get(name),
    names: () => [...map.keys()].sort(),
    set: (name, value) => void map.set(name, value),
    snapshot: () => Object.fromEntries([...map.entries()].sort(([left], [right]) => (left < right ? -1 : 1))),
  };
}

/** The admitted seed values, or the refusal that prevented them (review P2-6). */
function seed(component: string): { name: string; value: JsonValue }[] {
  const verdict = initialState(contract(component), section(component));
  if (!verdict.ok) throw new Error(`${verdict.code}: ${verdict.detail}`);
  return verdict.values as { name: string; value: JsonValue }[];
}

function section(name: string): ComponentSection {
  const dossier = fixture("dossier.demo.json");
  if (name === "DataTable") return dossier.sections[4] as unknown as ComponentSection;
  if (name === "Tabs") return dossier.sections[5] as unknown as ComponentSection;
  throw new Error(`no section for ${name}`);
}

describe("declarative actions reach local state", () => {
  it("seeds every declared signal and nothing else", () => {
    expect(initialState(contract("DataTable"), section("DataTable"))).toEqual({
      ok: true,
      values: [
        { name: "query", value: "" },
        { name: "sortOrder", value: { column: "Option", direction: "asc" } },
      ],
    });
    expect(initialState(contract("Tabs"), section("Tabs"))).toEqual({ ok: true, values: [{ name: "active", value: 0 }] });
    expect(initialState(contract("Card"), fixture("dossier.demo.json").sections[0] as unknown as ComponentSection)).toEqual({
      ok: true,
      values: [],
    });
  });

  it("applies a sort descriptor to the sortOrder signal", () => {
    const state = memory(seed("DataTable"));
    const outcome = dispatchEvent({
      contract: contract("DataTable"),
      section: section("DataTable"),
      event: "sort",
      payload: { column: "Coût", direction: "desc" },
      state,
    });
    expect(outcome).toEqual({ ok: true, applied: ["sort sortOrder"] });
    expect(state.snapshot()).toEqual({ query: "", sortOrder: { column: "Coût", direction: "desc" } });
  });

  it("applies a filter descriptor to the query signal", () => {
    const state = memory(seed("DataTable"));
    const outcome = dispatchEvent({
      contract: contract("DataTable"),
      section: section("DataTable"),
      event: "filter",
      payload: "pdf",
      state,
    });
    expect(outcome).toEqual({ ok: true, applied: ["filter query"] });
    expect(state.get("query")).toBe("pdf");
  });

  it("applies a tab change to the active signal", () => {
    const state = memory(seed("Tabs"));
    expect(
      dispatchEvent({ contract: contract("Tabs"), section: section("Tabs"), event: "tab-change", payload: 1, state }),
    ).toEqual({ ok: true, applied: ["set active"] });
    expect(state.get("active")).toBe(1);
  });
});

describe("the dispatcher refuses what the gate would refuse", () => {
  function refuse(overrides: Partial<{ event: string; payload: JsonValue }>): { code: string; detail: string } {
    const asContract: Contract = contract("DataTable");
    const outcome = dispatchEvent({
      contract: asContract,
      section: section("DataTable"),
      event: overrides.event ?? "sort",
      payload: overrides.payload ?? { column: "Coût", direction: "desc" },
      state: memory(seed("DataTable")),
    });
    if (outcome.ok) throw new Error("expected a refusal");
    return { code: outcome.code, detail: outcome.detail };
  }

  it("refuses an undeclared event", () => {
    expect(refuse({ event: "click" }).code).toBe("EVENT_UNKNOWN");
  });

  it("refuses a payload that does not match the declared event schema", () => {
    expect(refuse({ payload: { column: "Coût" } }).code).toBe("ACTION_VALUE_SOURCE_INVALID");
    expect(refuse({ payload: "asc" }).code).toBe("ACTION_VALUE_SOURCE_INVALID");
    expect(refuse({ event: "filter", payload: 12 }).code).toBe("ACTION_VALUE_SOURCE_INVALID");
    expect(refuse({ event: "filter", payload: "x".repeat(300) }).code).toBe("ACTION_VALUE_SOURCE_INVALID");
  });

  it("refuses an event the document never wired", () => {
    const state = memory([{ name: "query", value: "" }, { name: "sortOrder", value: { column: "Option", direction: "asc" } }]);
    const unwired: ComponentSection = { ...section("DataTable"), props: { values: { columns: ["A"], rows: [] } } } as unknown as ComponentSection;
    const outcome = dispatchEvent({ contract: contract("DataTable"), section: unwired, event: "sort", payload: { column: "A", direction: "asc" }, state });
    expect(outcome).toEqual({ ok: false, code: "ACTION_FORBIDDEN", detail: "this instance declares no action for sort" });
  });
});
