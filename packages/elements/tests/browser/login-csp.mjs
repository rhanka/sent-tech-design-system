import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";

const csp = "default-src 'self'; style-src 'self'; script-src 'self'";
const asset = (name) => readFileSync(new URL(import.meta.resolve("@sentropic/design-system-elements/" + name)));

export async function verifyLoginCsp(browser) {
  const loginCss = asset("login.css");
  const routes = new Map([
    ["/", ["text/html", `<!doctype html>
      <link rel="stylesheet" href="/theme.css">
      <script type="module" src="/login.js"></script>
      <st-login-screen stylesheet-href="/assets/login.css"></st-login-screen>`]],
    ["/theme.css", ["text/css", ":root { --st-component-button-primaryBackground: rgb(12, 34, 56) }"]],
    ["/login.js", ["text/javascript", asset("login")]],
    ["/assets/login.css", ["text/css", loginCss]],
    ["/login.css", ["text/css", loginCss]],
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
            inline: root.querySelectorAll("style, [style]").length + document.querySelectorAll("style, [style]").length,
            adopted: root.adoptedStyleSheets.length,
            linked: root.querySelector('link[rel="stylesheet"]')?.getAttribute("href") ?? null,
            background: getComputedStyle(root.querySelector(".st-button--primary")).backgroundColor,
          };
        });
        assert.deepEqual(result, {
          violations: [], inline: 0, adopted: fallback ? 0 : 1,
          linked: fallback ? new URL("/assets/login.css", response.url()).href : null, background: "rgb(12, 34, 56)",
        });

        if (fallback) {
          // The init script also disables replaceSync in the child frame.
          await page.evaluate(() => {
            const frame = document.createElement("iframe");
            frame.srcdoc = `<script type="module" src="/login.js"></script><st-login-screen></st-login-screen>`;
            document.body.append(frame);
          });
          await page.waitForFunction(() => {
            const doc = document.querySelector("iframe").contentDocument;
            const root = doc.querySelector("st-login-screen")?.shadowRoot;
            return root?.querySelector("h1").textContent && root.querySelector("link")?.sheet;
          }, { timeout: 5000 });
          const child = await page.evaluate(() => {
            const frame = document.querySelector("iframe").contentWindow;
            const root = frame.document.querySelector("st-login-screen").shadowRoot;
            return { href: root.querySelector("link").href, violations: frame.violations };
          });
          assert.deepEqual(child, { href: new URL("/login.css", response.url()).href, violations: [] });
        }

        // Negative control: the former textContent path must trip the same listener and policy.
        await page.evaluate(() => {
          const style = document.createElement("style");
          style.textContent = ".st-button { color: red }";
          document.querySelector("st-login-screen").shadowRoot.append(style);
        });
        await page.waitForFunction(() => window.violations.length > 0, { timeout: 5000 });
        assert.deepEqual(await page.evaluate(() => window.violations), [["style-src-elem", "inline"]]);
      } finally {
        await page.close();
      }
    }
  } finally {
    server.close();
  }
}
