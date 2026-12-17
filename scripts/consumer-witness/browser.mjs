/**
 * The Chromium one consumer witness drives: attached or launched.
 *
 * Two ways to get a browser, and the witnesses must accept both because they
 * run in two different places:
 *
 * - **attached** — `ST_CDP_ENDPOINT` names a Chromium already listening on a
 *   debugging port (the owner's 9333 on a workstation). Nothing is started, so
 *   the run reuses a browser the machine already pays for.
 * - **launched** — no endpoint given: start headless Chromium ourselves from
 *   `CHROME_BIN`, then the candidates this repository's other browser tests
 *   already try. CI installs Chrome with `browser-actions/setup-chrome` and
 *   exports only `CHROME_BIN`, so a witness that could only attach could never
 *   be a CI gate; that was the gap PR #449 review r1 raised.
 *
 * Same flags as the repo's other Chromium runs: no sandbox (the CI runner is
 * already isolated), no GPU, a throwaway profile, and a fixed 1440x900 window so
 * a screenshot is comparable across runs.
 */
import { existsSync } from "node:fs";

export const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].filter(Boolean);

export const CHROME_ARGS = [
  "--headless=new",
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--hide-scrollbars",
  "--no-first-run",
  "--window-size=1440,900"
];

export function findChrome() {
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(`no Chromium binary found; set CHROME_BIN. Tried: ${CHROME_CANDIDATES.join(", ")}`);
  }
  return found;
}

/**
 * Open the browser and hand back what the run must report and what it must
 * release. `puppeteer` is passed in: the two witnesses resolve it from their own
 * workspace, and this module must not depend on where it happens to live.
 */
export async function openBrowser(puppeteer, { endpoint = process.env.ST_CDP_ENDPOINT } = {}) {
  if (endpoint) {
    const browser = await puppeteer.connect({ browserURL: endpoint });
    return {
      browser,
      attached: endpoint,
      executablePath: null,
      version: await browser.version(),
      close: async () => {
        await browser.disconnect();
      }
    };
  }
  const executablePath = findChrome();
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: CHROME_ARGS,
    // A fresh profile per run: a cached service worker or an extension from a
    // previous run must not answer for this one.
    userDataDir: undefined
  });
  return {
    browser,
    attached: null,
    executablePath,
    version: await browser.version(),
    close: async () => {
      await browser.close();
    }
  };
}
