// @vitest-environment node
import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import DecisionDossier from "./lib/DecisionDossier.svelte";
import KpiCard from "./lib/KpiCard.svelte";
import { sample } from "./decision-dossier.fixture.js";

it("renders on a server without a DOM and without reading the storage", () => {
  expect(typeof window).toBe("undefined");
  const storage = { load: vi.fn(() => null), save: vi.fn() };
  const { body } = render(DecisionDossier, { props: { document: sample(), components: { Kpi: KpiCard }, storage } });
  expect(body).toContain("Choose a queue");
  expect(body).toContain("Platform map");
  expect(body).toContain("commentaire_general");
  expect(body).not.toMatch(/<img src=x|onclick=/);
  expect(storage.load).not.toHaveBeenCalled();
});
