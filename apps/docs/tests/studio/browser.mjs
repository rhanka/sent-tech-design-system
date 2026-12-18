import { chromium } from "playwright-core";

// One disposable page per run. A developer can also supply an existing CDP browser.
export async function openBrowser() {
  const browser = process.env.STUDIO_CDP
    ? await chromium.connectOverCDP(process.env.STUDIO_CDP)
    : await chromium.launch({ executablePath: process.env.CHROME_BIN });
  const context = browser.contexts()[0] ?? await browser.newContext();
  const page = await context.newPage();
  return { browser, page };
}

// The full docs site starts in French on each fresh navigation. Wait for the
// client-side mount before switching, including after a deep link reload.
export async function visitStudio(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".studio-demo .st-studio").waitFor();
  const tools = page.locator(".studio-tools");
  if (await tools.getByText("Lecture seule", { exact: true }).isVisible()) {
    await page.getByRole("button", { name: "Changer la langue", exact: true }).first().click();
    await page.getByText("English", { exact: true }).filter({ visible: true }).first().click();
  }
  await tools.getByText("Read only", { exact: true }).waitFor();
  await page.locator(".studio-demo .st-studio").waitFor();
}
