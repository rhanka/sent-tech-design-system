import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { createLocalSource, type StudioConfig, type StudioDataSource } from "@sentropic/graph/studio/navigator";
import { expect, test } from "vitest";
import StudioNavigator from "./StudioNavigator.svelte";

const config: StudioConfig = {
  schema: "studio-config/1", entry: "types", fields: {}, links: {}, views: [],
  types: { plot: { label: "Plot", plural: "Plots", sign: "map", record: [], columns: [] } },
};
const markup = '<img src="garden.png">';
const dataSource = createLocalSource({
  schema: "studio-data/0", version: "garden-1", made: "2026-01-01", audience: "Garden",
  filters: [], leftOut: [], evidence: [],
  objects: [{ head: { id: "plot", name: markup, types: ["plot"], state: "written" }, fields: {}, groups: [] }],
});

test("mounts, displays names as text, updates its props, and aborts a read on unmount", async () => {
  const app = render(StudioNavigator, { dataSource, config, locale: "en" });
  await app.findByRole("heading", { name: "Types" });
  await fireEvent.input(app.getByRole("searchbox"), { target: { value: "<img" } });
  await app.findByRole("button", { name: markup });
  expect(app.container.textContent).toContain(markup);
  expect(app.container.querySelector("img")).toBeNull();

  await app.rerender({ locale: "fr" });
  await app.findByRole("heading", { name: "Résultats" });

  let signal: AbortSignal | undefined;
  const replacement: StudioDataSource = {
    ...dataSource,
    open(next) {
      signal = next;
      return new Promise((_resolve, reject) => next?.addEventListener("abort", () => reject(next.reason), { once: true }));
    },
  };
  await app.rerender({ dataSource: replacement });
  await waitFor(() => expect(signal).toBeDefined());
  expect(app.queryByRole("button", { name: markup })).toBeNull();
  app.unmount();
  expect(signal?.aborted).toBe(true);
});
