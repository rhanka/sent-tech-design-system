// Chromium resolution for the bench runner: no workstation path is baked in.
// Order: explicit --browser=<path>, then PLAYWRIGHT_CHROMIUM_EXECUTABLE or
// CHROMIUM_EXECUTABLE, then the Playwright registry path from the lockfile
// install, then the newest compatible build found in the browser cache.
// Returns undefined when nothing resolves, letting playwright-core apply its
// own default (and its own error when absent). Playwright itself is imported
// lazily so control mode runs on a clean checkout with zero dependencies.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

async function registryExecutable() {
  try {
    const { chromium } = await import("playwright-core");
    const registered = chromium.executablePath();
    if (existsSync(registered)) return registered;
  } catch {
    // Fall through to the cache scan below.
  }
  return undefined;
}

function buildNumber(name, prefix) {
  const rest = name.slice(prefix.length);
  const n = Number.parseInt(rest, 10);
  return Number.isInteger(n) ? n : -1;
}

function scanCache() {
  const cache = process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? join(homedir(), ".cache", "ms-playwright");
  let entries = [];
  try {
    entries = readdirSync(cache, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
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

export async function resolveChromiumExecutable(argv = process.argv) {
  const flag = argv.find((arg) => arg.startsWith("--browser="))?.slice("--browser=".length);
  if (flag !== undefined) {
    if (flag.length === 0 || !existsSync(flag)) throw new Error(`--browser executable not found: ${flag}`);
    return flag;
  }
  for (const key of ["PLAYWRIGHT_CHROMIUM_EXECUTABLE", "CHROMIUM_EXECUTABLE"]) {
    const candidate = process.env[key];
    if (candidate !== undefined && candidate.length > 0) {
      if (!existsSync(candidate)) throw new Error(`${key} executable not found: ${candidate}`);
      return candidate;
    }
  }
  return (await registryExecutable()) ?? scanCache();
}

export async function launchChromium(argv = process.argv) {
  const { chromium } = await import("playwright-core");
  const executablePath = await resolveChromiumExecutable(argv);
  if (executablePath !== undefined) console.log(`chromium: ${executablePath}`);
  return chromium.launch({ ...(executablePath === undefined ? {} : { executablePath }), args: ["--no-sandbox"] });
}
