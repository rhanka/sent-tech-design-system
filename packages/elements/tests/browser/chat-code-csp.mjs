// Strict-CSP check for the vanilla chat-code entry (docs/packaging-contract.md
// on the login CSP branch). Run alone: `npm run test:chat-code-csp -w @sentropic/design-system-elements`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

const csp = "default-src 'self'; style-src 'self'; script-src 'self'";
const dist = (name) => readFileSync(new URL("../../dist/" + name, import.meta.url));

// External module (inline scripts are refused): configure elements before registration,
// then evaluate the entry twice.
const setup = `
const thread = document.querySelector("st-chat-thread");
thread.label = "Session";
thread.messages = [{ id: "a1", role: "assistant", variant: "code", status: "processing", blocks: [
  { type: "text", text: "Running" },
  { type: "tool-call", toolCallId: "t1", toolName: "bash", status: "running", args: { cmd: "npm test" } },
  { type: "terminal", command: "npm test", output: "ok", exitCode: 0 },
  { type: "permission", approvalId: "p1", toolCallId: "t2", toolName: "write",
    choices: [{ value: "allow-once", label: "Allow once", variant: "primary" }, "deny"] },
  { type: "permission", approvalId: "p2", toolCallId: "t3", toolName: "bash", detail: "git push", device: "atelier",
    choices: [{ choiceId: "c-session", label: "Allow for this session", effect: "allow", lifetime: "session",
      subjects: ["git push"], destination: "Session memory" }, { choiceId: "c-deny", label: "Deny", effect: "deny", lifetime: "once" }] },
  { type: "permission", approvalId: "p3", toolCallId: "t4", toolName: "bash", detail: "rm -rf build", choices: [] }
] }];
document.querySelector("st-chat-session-list").sessions = [{ id: "s1", title: "One", status: "working" }];
document.querySelector("st-chat-composer").sendLabel = "Send";
const [form, fallback] = document.querySelectorAll("st-chat-question");
// Plain properties before registration: the element replays them on upgrade.
Object.assign(form, { questionId: "q1", offerRevision: "r1", isBlocking: true,
  fields: [
    { fieldId: "f1", type: "single-choice", prompt: "Suite", required: true,
      options: [{ optionId: "o1", label: "Unit" }, { optionId: "o2", label: "Always" }] },
    { fieldId: "f2", type: "text", prompt: "Other <b>raw</b>", maxLength: 40 },
    { fieldId: "f3", type: "multiple-choice", prompt: "Targets", options: [{ optionId: "a", label: "A" }, { optionId: "b", label: "B" }] }
  ],
  actions: [{ actionId: "c", kind: "cancel", label: "Cancel" }, { actionId: "s", kind: "submit", label: "Send" }] });
Object.assign(fallback, { questionId: "q2", fields: [{ fieldId: "x", type: "date", prompt: "When?" }],
  actions: [{ actionId: "s", kind: "submit", label: "Send" }] });
window.answers = [];
document.addEventListener("st-question-answer", (event) => window.answers.push(event.detail));
await import("/chat-code.js");
await import("/chat-code.js?again");
window.ready = true;`;

export async function verifyChatCodeCsp(browser) {
  const sheet = dist("chat-code.css");
  const routes = new Map([
    ["/", ["text/html", `<!doctype html>
      <link rel="stylesheet" href="/theme.css">
      <st-chat-session-list stylesheet-href="/assets/chat-code.css"></st-chat-session-list>
      <st-chat-thread stylesheet-href="/assets/chat-code.css"></st-chat-thread>
      <st-chat-composer></st-chat-composer>
      <st-chat-question></st-chat-question>
      <st-chat-question></st-chat-question>
      <script type="module" src="/setup.js"></script>`]],
    ["/theme.css", ["text/css", ":root { --st-component-button-primaryBackground: rgb(12, 34, 56) }"]],
    ["/setup.js", ["text/javascript", setup]],
    ["/chat-code.js", ["text/javascript", dist("chat-code.js")]],
    ["/chat-code.js?again", ["text/javascript", dist("chat-code.js")]],
    ["/assets/chat-code.css", ["text/css", sheet]],
    ["/chat-code.css", ["text/css", sheet]]
  ]);
  const server = createServer((request, response) => {
    const route = routes.get(request.url);
    if (!route) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": route[0], "Content-Security-Policy": csp }).end(route[1]);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    for (const fallback of [false, true]) {
      const page = await browser.newPage();
      try {
        await page.evaluateOnNewDocument((fallback) => {
          window.violations = [];
          document.addEventListener("securitypolicyviolation", (event) => {
            window.violations.push([event.violatedDirective, event.blockedURI]);
          });
          if (fallback) delete CSSStyleSheet.prototype.replaceSync;
        }, fallback);
        const response = await page.goto(`http://127.0.0.1:${server.address().port}/`);
        assert.equal(response.headers()["content-security-policy"], csp);
        const probe = () => {
          const deep = (root) => [...root.querySelectorAll("*")].flatMap((n) => [n, ...(n.shadowRoot ? deep(n.shadowRoot) : [])]);
          const all = deep(document);
          const roots = all.filter((n) => n.shadowRoot).map((n) => n.shadowRoot);
          const primary = all.find((n) => n.dataset?.choice === "allow-once");
          return { all, roots, primary };
        };
        await page.waitForFunction(`(${probe})().primary && window.ready && (${probe})().roots.every((r) =>
          r.adoptedStyleSheets.length || r.querySelector("link")?.sheet) && (${probe})().primary.getAnimations().length === 0`,
        { timeout: 10000 });
        const result = await page.evaluate(`(() => {
          const { all, roots, primary } = (${probe})();
          const links = [...new Set(roots.map((r) => r.querySelector('link[rel="stylesheet"]')?.getAttribute("href") ?? null))].sort();
          return {
            violations: window.violations,
            inline: all.filter((n) => n.matches("style, [style]")).length,
            roots: roots.length,
            adopted: roots.filter((r) => r.adoptedStyleSheets.length === 1).length,
            links,
            background: getComputedStyle(primary).backgroundColor,
            defined: customElements.get("st-chat-thread") === document.querySelector("st-chat-thread").constructor,
            replayed: document.querySelector("st-chat-session-list").shadowRoot.querySelector("button").textContent
          };
        })()`);
        const origin = new URL(response.url()).origin;
        assert.deepEqual(result, {
          violations: [], inline: 0, roots: result.roots, adopted: fallback ? 0 : result.roots,
          links: fallback ? [origin + "/assets/chat-code.css", origin + "/chat-code.css"] : [null],
          background: "rgb(12, 34, 56)", defined: true, replayed: "OneWorking"
        });
        assert(result.roots >= 9, "expected every element and nested block to render");

        // The question form answers under the same policy; the fallback renders no input.
        const answer = await page.evaluate(() => {
          const [form, fallback] = document.querySelectorAll("st-chat-question");
          const root = form.shadowRoot;
          root.querySelector('input[data-option-id="o2"]').click();
          root.querySelector('[data-action-id="s"]').click();
          return { answers: window.answers, prompt: root.querySelector("label[for]").textContent,
            fallbackInputs: fallback.shadowRoot.querySelectorAll("input, button").length,
            fallbackText: fallback.shadowRoot.querySelector('[role="note"]').textContent,
            display: getComputedStyle(root.querySelector(".st-chatQuestion")).display,
            inline: root.querySelectorAll("style, [style]").length };
        });
        assert.deepEqual(answer, {
          answers: [{ questionId: "q1", offerRevision: "r1", actionId: "s", kind: "submit",
            answers: [{ fieldId: "f1", type: "selection", optionIds: ["o2"] }] }],
          prompt: "Other <b>raw</b>optional", fallbackInputs: 0,
          fallbackText: "This form cannot be answered here.Answer on the device", display: "grid", inline: 0
        });
        assert.deepEqual(await page.evaluate(() => window.violations), []);

        // Terms review and whole-request fallback render under the same policy, without inline style.
        const reviewed = await page.evaluate(`(() => {
          const before = (${probe})().all;
          before.find((n) => n.dataset?.choice === "c-session").click();
          const after = (${probe})().all;
          return {
            review: after.filter((n) => n.matches(".st-chatPermission__review")).length,
            fallback: after.filter((n) => n.matches(".st-chatPermission__fallback[data-fallback=no-choices]:not([hidden])")).length,
            inline: after.filter((n) => n.matches("style, [style]")).length,
            violations: window.violations
          };
        })()`);
        assert.deepEqual(reviewed, { review: 1, fallback: 1, inline: 0, violations: [] });

        // Negative control: a <style> filled through textContent trips the same policy and listener.
        await page.evaluate(() => {
          const style = document.createElement("style");
          style.textContent = ".st-button { color: red }";
          document.querySelector("st-chat-composer").shadowRoot.append(style);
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

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const candidates = [process.env.CHROME_BIN, "/snap/bin/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].filter(Boolean);
  const executablePath = candidates.find((candidate) => { try { readFileSync(candidate); return true; } catch { return false; } });
  if (!executablePath) throw new Error("No Chromium binary found. Set CHROME_BIN.");
  const puppeteer = await import("puppeteer-core");
  const browser = await puppeteer.default.launch({ executablePath, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    await verifyChatCodeCsp(browser);
    console.log("ok - chat-code: adopted and linked styles under strict CSP, zero violations");
  } finally {
    await browser.close();
  }
}
