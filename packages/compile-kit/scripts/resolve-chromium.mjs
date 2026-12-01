// Portable Chromium resolution for the L1a worker scripts: no workstation
// path is hardcoded. Order: --browser=<path> flag, then
// PLAYWRIGHT_CHROMIUM_EXECUTABLE/CHROMIUM_EXECUTABLE, then the installed
// Playwright Chromium (registry path when present, else newest build found in
// the browser cache). Returns undefined when nothing resolves, letting
// playwright-core apply its own default (and its own error when absent).
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

function buildNumber(name, prefix) {
  const rest = name.slice(prefix.length);
  const n = Number.parseInt(rest, 10);
  return Number.isInteger(n) ? n : -1;
}

function scanCache() {
  const cache = process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? join(homedir(), ".cache", "ms-playwright");
  let entries = [];
  try {
    entries = readdirSync(cache, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return undefined;
  }
  let bestShell;
  let bestFull;
  for (const name of entries) {
    if (name.startsWith("chromium_headless_shell-")) {
      const candidate = join(cache, name, "chrome-headless-shell-linux64", "chrome-headless-shell");
      if (existsSync(candidate) && (bestShell === undefined || buildNumber(name, "chromium_headless_shell-") > buildNumber(bestShell[0], "chromium_headless_shell-"))) {
        bestShell = [name, candidate];
      }
    } else if (name.startsWith("chromium-") && !name.startsWith("chromium_headless_shell-")) {
      const candidate = join(cache, name, "chrome-linux64", "chrome");
      if (existsSync(candidate) && (bestFull === undefined || buildNumber(name, "chromium-") > buildNumber(bestFull[0], "chromium-"))) {
        bestFull = [name, candidate];
      }
    }
  }
  return bestShell?.[1] ?? bestFull?.[1];
}

export function resolveChromiumExecutable(argv = process.argv) {
  const joined = argv.find((arg) => arg.startsWith("--browser="))?.slice("--browser=".length);
  const separate = argv[argv.indexOf("--browser") + 1];
  const flag = joined ?? (argv.includes("--browser") && separate !== undefined && !separate.startsWith("--") ? separate : undefined);
  if (flag !== undefined) {
    if (!existsSync(flag)) throw new Error(`--browser executable not found: ${flag}`);
    return flag;
  }
  for (const key of ["PLAYWRIGHT_CHROMIUM_EXECUTABLE", "CHROMIUM_EXECUTABLE"]) {
    const candidate = process.env[key];
    if (candidate !== undefined && candidate.length > 0) {
      if (!existsSync(candidate)) throw new Error(`${key} executable not found: ${candidate}`);
      return candidate;
    }
  }
  try {
    const registered = chromium.executablePath();
    if (existsSync(registered)) return registered;
  } catch {
    // Fall through to the cache scan below.
  }
  return scanCache();
}
