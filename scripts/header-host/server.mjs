import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { compile } from "svelte/compiler";

const theme = readFileSync(new URL("../../packages/themes/css/sent-tech.css", import.meta.url), "utf8");
const pendingSnippet = 'if(parent!==self&&parent===top){const r=document.documentElement;r.dataset.stHostPending="";setTimeout(()=>delete r.dataset.stHostPending,2500)}';
const pageCss = `
* { box-sizing: border-box }
html { color-scheme: light dark; }
body { margin: 0; background: var(--st-semantic-surface-default); color: var(--st-semantic-text-primary); font: 16px/1.55 system-ui, sans-serif }
a { color: var(--st-semantic-text-link); }
.st-header__navigation { flex-wrap: wrap; gap: .25rem .85rem }
.st-header__navigation a { font-size: .875rem; text-decoration: none; }
.st-header__actions input { max-width: 9rem; }
.st-header [data-open-dialog] { white-space: nowrap; }
.brand, .st-header__logo { font-weight: 750; text-decoration: none; }
input, button { font: inherit; }
input, [data-open-dialog] {
  min-height: 2rem;
  padding: 0 .55rem;
  border: 1px solid var(--st-semantic-border-subtle);
  border-radius: .375rem;
  background: var(--st-semantic-surface-raised);
  color: var(--st-semantic-text-primary);
}
[data-open-dialog] { cursor: pointer; }
main { max-width: 860px; margin: auto; padding: clamp(1.25rem, 6vw, 4rem) clamp(1.25rem, 5vw, 3rem) 0; }
h1 { font-size: clamp(2.2rem, 5vw, 3.65rem); line-height: 1.1; margin: .2em 0; letter-spacing: -.045em; }
.intro { max-width: 36rem; color: var(--st-semantic-text-secondary); font-size: 1.18rem; }
section { margin-block: 2.75rem; }
section p { max-width: 40rem; }
#last { margin: 0; }
dialog { border: 1px solid GrayText; border-radius: .5rem; max-width: 70vw; }
@media screen and (width < 1024px) {
  header.st-header:not([data-st-header-view="sheet"]) { height: auto; min-height: 3.5rem; flex-wrap: wrap; }
}
@media screen and (width < 480px) {
  header.st-header:not([data-st-header-view]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: .5rem;
    padding-block: .5rem;
  }
  header.st-header:not([data-st-header-view]) .st-header__navigation {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  header.st-header:not([data-st-header-view]) .st-header__actions { grid-column: 2; grid-row: 1; }
  .st-header:not([data-st-header-view="sheet"]) .st-header__actions input { max-width: 6.25rem; }
}
`;

async function listen(handle) {
  const server = createServer(handle);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

export async function fixtureServers(name, bundle) {
  const styles = name === "svelte"
    ? compile(readFileSync(new URL("../../packages/components-svelte/src/lib/Header.svelte", import.meta.url), "utf8"),
      { filename: "Header.svelte", css: "external" }).css.code
    : readFileSync(new URL(`../../packages/components-${name}/src/styles.css`, import.meta.url), "utf8");
  const scope = styles.match(/\.st-header\.(svelte-[^\s:{]+)/)?.[1] ?? "";

  const child = await listen((req, res) => {
    const url = new URL(req.url, "http://fixture");
    const mode = url.searchParams.get("mode") === "dark" ? "dark" : "light";
    if (url.pathname === "/entry.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(bundle);
      return;
    }
    res.setHeader("Content-Type", "text/html");
    if (url.pathname === "/third") { res.end("<!doctype html><body></body>"); return; }
    const isServed = url.searchParams.has("served");
    const preserve = url.searchParams.has("preserve");
    const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
    res.end(`<!doctype html><html lang="${lang}" data-st-theme="sent-tech" data-color-mode="${mode}">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
      <title>Field guide</title>
      ${isServed ? `<script>${pendingSnippet}</script>` : ""}
      <style>${theme}\n${styles}\n${pageCss}</style>
      ${url.searchParams.has("print-rules") ? `<style>
        @media (width < 1024px) {
          #page-header { padding: 25px !important; border: 5px solid red !important; box-shadow: 0 0 12px red !important; flex-flow: column wrap !important; }
        }
      </style>` : ""}
      <script>
        window.hellos = 0;
        window.addEventListener("message", event => { if (event.data?.type === "page.hello") window.hellos++; });
        ${url.searchParams.has("hold-reveal") ? `const nativeTimeout = window.setTimeout;
          window.setTimeout = (callback, time, ...args) => nativeTimeout(callback, time === 120 ? 20000 : time, ...args);` : ""}
      </script></head>
      <body>
      <div id="header-mount">${isServed ?
        `<header id="page-header" class="st-header ${scope} ${preserve ? "st-header--preserve" : ""}">
          <div class="st-header__leading ${scope}"><span class="st-header__logo ${scope}">DS</span>
            <span class="st-header__title ${scope}">Field guide</span></div>
          <nav class="st-header__navigation ${scope}">NAVIGATION</nav>
        </header>` : ""}</div>
      <div id="second-mount"></div>
      <main><h1>Design field guide</h1>
        <p class="intro">Practical patterns for building clear, accessible interfaces across frameworks.</p>
        <section id="section-1"><h2 id="outside-heading" tabindex="-1">Start with structure</h2>
          <p>Keep navigation, actions, and reading order consistent as a page moves between layouts.</p>
          <label>Notes <input id="outside-field" /></label>
        </section>
        ${Array.from({ length: url.searchParams.has("short") ? 0 : 16 }, (_, i) => `<section><h2 id="line-${i}">${[
          "Navigation and actions", "Reading order", "Space and alignment", "Reusable patterns",
          "Color and contrast", "Focus and interaction", "Responsive layouts", "Document structure",
        ][i % 8]}</h2><p>Use the same labels for the same actions. Keep controls within reach where readers expect to find them.</p></section>`).join("")}
        <p id="last">End of the field guide.</p>
      </main>
      <dialog><p>Page settings</p><label>Preference <input id="modal-field"></label> <button data-close-dialog>Close</button></dialog>
      ${!isServed ? '<script type="module" src="/entry.js"></script>' : ""}
      </body></html>`);
  });
  const host = await listen((req, res) => {
    const url = new URL(req.url, "http://host");
    const params = url.searchParams;
    const state = params.get("state") ?? "pinned";
    const mode = params.get("mode") === "dark" ? "dark" : "light";
    const iframePath = `${child.origin}/?${params.toString()}`;
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" data-st-theme="sent-tech" data-color-mode="${mode}">
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <style>${theme}
      html, body { margin: 0; height: 100%; overflow: hidden; }
      body { display: flex; flex-direction: column; font: 15px system-ui, sans-serif; background: var(--st-semantic-surface-default); color: var(--st-semantic-text-primary); }
      #host-bar { box-sizing: border-box; height: 56px; flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between;
        padding: 0 20px; border-bottom: 1px solid var(--st-semantic-border-subtle); background: var(--st-semantic-surface-subtle); }
      #host-bar[hidden] { display: none; }
      iframe { border: 0; width: 100%; flex: 1 1 auto; }
      @media print { #host-bar { display: none !important; } }
      </style>
      <script>
        let pinned = ${state === "pinned"};
        let silent = ${state === "silent"};
        window.hellos = 0;
        window.sent = 0;
        window.send = (data, ports = []) => {
          window.sent++;
          document.getElementById("page").contentWindow.postMessage(data, "${child.origin}", ports);
        };
        function tell() { window.send({ ns: "sentropic.host.v2", type: "host.state", pinned }); }
        window.setPinned = value => {
          pinned = value;
          silent = false;
          document.getElementById("host-bar").hidden = !pinned;
          tell();
        };
        window.addEventListener("message", event => {
          if (event.source !== document.getElementById("page").contentWindow || event.origin !== "${child.origin}" ||
              event.data?.ns !== "sentropic.host.v2" || event.data?.type !== "page.hello") return;
          window.hellos++;
          if (!silent) tell();
        });
      </script>
      <header id="host-bar" ${state === "pinned" ? "" : "hidden"}><b>Reader</b><span>Field guide</span></header>
      <iframe id="page" title="Field guide" src="${iframePath.replaceAll("&", "&amp;")}"></iframe>
      <iframe hidden src="${child.origin}/third" title="Unrelated frame"></iframe>
    </html>`);
  });
  return { host, child, close() { host.close(); child.close(); } };
}
