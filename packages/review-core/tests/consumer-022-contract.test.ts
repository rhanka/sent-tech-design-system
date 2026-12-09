// Consumer compilation fixture (P2-5): a consumer that wrote its code
// against the supported 0.2.2 contract must compile it unchanged against
// the shipped 0.3.0 declarations. The fixture under
// tests/fixtures/consumer-022 is 0.2.2-era source — the `kind`
// discriminator read directly on `WindowBridgeMessage`, the
// `WindowReadyMessage` interface extended, the 0.2.2 literals, the
// historical starter, options and handle — and this suite compiles it
// with the real `tsc` against the built `dist/*.d.ts`, never against the
// sources (run after `npm run build`, like the agent-asset suite).
//
// The negative control (broken.ts) violates the contract and must fail
// the same driver, so a green pass above can never be vacuous.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const fixtureDir = join(packageDir, "tests", "fixtures", "consumer-022");

/** The same `tsc` the package's own build runs: local `.bin` first, then PATH. */
function tscBinary(): string {
  const candidates = [
    join(packageDir, "node_modules", ".bin", "tsc"),
    join(packageDir, "..", "..", "node_modules", ".bin", "tsc"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return "tsc";
}

interface CompileResult {
  status: number;
  output: string;
}

function compile(project: string): CompileResult {
  try {
    const stdout = execFileSync(tscBinary(), ["-p", project], {
      cwd: packageDir,
      encoding: "utf8",
    });
    return { status: 0, output: stdout };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failure.status ?? 1,
      output: `${failure.stdout ?? ""}${failure.stderr ?? ""}`,
    };
  }
}

describe("0.2.2 consumer contract (P2-5)", () => {
  // Each test spawns a full `tsc` over the shipped declarations; on a cold
  // or loaded machine that exceeds the 10 s default, so both compilations
  // carry their own budget.
  const COMPILE_TIMEOUT_MS = 120_000;

  it(
    "compiles the 0.2.2-consumer fixture against the shipped declarations",
    () => {
      // The fixture compiles against the built declarations, so the build
      // must have run — the same prerequisite the shipped-asset suites have.
      for (const declaration of [
        join(packageDir, "dist", "index.d.ts"),
        join(packageDir, "dist", "agent.d.ts"),
        join(packageDir, "dist", "frame-agent.d.ts"),
      ]) {
        expect(existsSync(declaration), `${declaration} (run npm run build first)`).toBe(true);
      }
      const result = compile(join(fixtureDir, "tsconfig.json"));
      expect(result.status, `the 0.2.2 consumer no longer compiles:\n${result.output}`).toBe(0);
    },
    COMPILE_TIMEOUT_MS,
  );

  it(
    "refuses to compile a contract violation, so the pass above is not vacuous",
    () => {
      const result = compile(join(fixtureDir, "tsconfig.broken.json"));
      expect(result.status, "the broken consumer compiled; the fixture driver is inert").not.toBe(0);
      expect(result.output).toMatch(/docToken|pickTimeoutMs/);
    },
    COMPILE_TIMEOUT_MS,
  );
});
