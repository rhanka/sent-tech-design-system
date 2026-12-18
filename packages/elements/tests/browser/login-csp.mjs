import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";

const csp = "default-src 'self'; style-src 'self'; script-src 'self'";
const asset = (name) => readFileSync(new URL(import.meta.resolve("@sentropic/design-system-elements/" + name)));

export async function verifyLoginCsp(browser) {
  const routes = new Map([
    ["/", ["text/html", `<!doctype html>
      <link rel="stylesheet" href="/theme.css">
      <script type="module" src="/login.js"></script>
      <st-login-screen stylesheet-href="/assets/login.css"></st-login-screen>`]],
    ["/theme.css", ["text/css", ":root { --st-component-button-primaryBackground: rgb(12, 34, 56) }"]],
    ["/login.js", ["text/javascript", asset("login")]],
    ["/assets/login.css", ["text/css", asset("login.css")]],
  ]);
  const server = createServer((request, response) => {
    const route = routes.get(request.url);
    if (!route) return response.writeHead(404).end();
    const [type, body] = route;
    response.writeHead(200, { "Content-Type": type, "Content-Security-Policy": csp }).end(body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    for (const fallback of [false, true]) {
      const page = await browser.newPage();
      try {
        await page.evaluateOnNewDocument((fallback) => {
          window.violations = [];
          document.addEventListener("securitypolicyviolation", event => {
            window.violations.push([event.violatedDirective, event.blockedURI]);
          });
          if (fallback) delete CSSStyleSheet.prototype.replaceSync;
        }, fallback);
        const response = await page.goto(`http://127.0.0.1:${server.address().port}/`);
        assert.equal(response.headers()["content-security-policy"], csp);
        await page.waitForFunction(() => {
          const root = document.querySelector("st-login-screen").shadowRoot;
          // Loading the linked sheet can start the button's background transition.
          return root && (root.adoptedStyleSheets.length || root.querySelector("link")?.sheet)
            && root.querySelector(".st-button--primary").getAnimations().length === 0;
        }, { timeout: 5000 });
        const result = await page.evaluate(() => {
          const root = document.querySelector("st-login-screen").shadowRoot;
          return {
            violations: window.violations,
            inline: root.querySelectorAll("style, [style]").length,
            adopted: root.adoptedStyleSheets.length,
            linked: root.querySelector('link[rel="stylesheet"]')?.getAttribute("href") ?? null,
            background: getComputedStyle(root.querySelector(".st-button--primary")).backgroundColor,
          };
        });
        assert.deepEqual(result, {
          violations: [], inline: 0, adopted: fallback ? 0 : 1,
          linked: fallback ? new URL("/assets/login.css", response.url()).href : null, background: "rgb(12, 34, 56)",
        });
      } finally {
        await page.close();
      }
    }
  } finally {
    server.close();
  }
}
