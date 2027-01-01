import { configDefaults, defineConfig } from "vitest/config";

const cachePerformance = "tests/layout/cache-performance.test.ts";
// Wall-time budgets: measured in a serialised fork so that the parallel layout
// sweeps of the `unit` group cannot inflate them (see the DC-2b note below).
const measuredPerformance = "tests/layout/{cache-performance,fold-click-perf}.test.ts";
const labelDetourEquality = "tests/layout/label-detour-equivalence.test.ts";
// Opt in to the original exhaustive oracle sweep in five isolated forks.
const fullEquality = process.env["SENTROPIC_FOLD_EQUALITY_FULL"] === "1";
const equalityProjects = Array.from({ length: fullEquality ? 5 : 1 }, (_, index) => ({
  extends: true as const,
  test: {
    name: fullEquality ? `label-detour-equality-${index + 1}` : "label-detour-equality",
    include: [labelDetourEquality],
    pool: "forks" as const,
    env: { SENTROPIC_FOLD_EQUALITY_BATCH: fullEquality ? String(index) : "" },
    sequence: { groupOrder: 2 },
  },
}));

export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  test: {
    globals: false,
    // The `node` environment is deliberate and asserted: tests/no-dom.test.ts
    // fails if `document` or `window` exists, so a jsdom environment slipped in
    // here would turn that test red instead of hiding a DOM dependency.
    environment: "node",
    // MAJ-1: 30 s leaves room for slow shared runners; the measured-path budget
    // itself is gated by medians in tests/layout/performance.test.ts, not by
    // timeouts. Per-file explicit timeouts cover the 31-view sweeps.
    testTimeout: 30_000,
    // DC-2b measures wall time and forces GC. Running alongside the DC-2a
    // layout sweeps exhausted its 10 s timeout in CI. Ordered project groups
    // finish the measurement in one fork before any other test file starts,
    // while keeping the remaining files parallel in a later group.
    projects: [
      {
        extends: true,
        test: {
          name: "cache-performance",
          include: [measuredPerformance],
          pool: "forks",
          maxWorkers: 1,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/**/*.test.ts"],
          exclude: [...configDefaults.exclude, cachePerformance, "tests/layout/fold-click-perf.test.ts", labelDetourEquality],
          sequence: { groupOrder: 2 },
        },
      },
      ...equalityProjects,
    ],
  },
});
