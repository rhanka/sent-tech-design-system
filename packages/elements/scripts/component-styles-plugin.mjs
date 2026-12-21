// The R0a component-style plugin of the elements browser build (3D framing
// lot R0a, design.md §13.2): the linked build must not inject style elements
// at run time. Under the linked policies of §13.6 (style-src without
// 'unsafe-inline', connect-src 'none') an injected <style> element is a
// violation and a runtime fetch is refused; a constructable style sheet
// adopted through adoptedStyleSheets is neither.
//
// The build compiles every component — custom-element wrappers AND regular
// components — with css: "injected" (the Svelte default). Under that mode
// both compile to the same pattern: a `const $$css = { hash, code }` payload
// and a `$.append_styles($$anchor, $$css)` call whose helper creates a
// <style> element in the shadow root or the document head. This plugin,
// inserted AFTER the svelte plugin in the browser build only, rewrites every
// such call:
//
//   1. `$.append_styles($$anchor, $$css)` becomes
//      `adoptComponentStyle($$anchor, hash, code)` — the constructable-
//      stylesheet adoption of src/element/dom/component-styles.ts — and the
//      $$css payload is removed. The CSS text rides inline in the call, so
//      the sheet is constructed synchronously at the exact point where
//      Svelte used to inject it, into whatever root the component renders in
//      (a document <link> could not pierce the wrapper's shadow root, and a
//      runtime fetch is refused under connect-src 'none').
//   2. every component's scoped CSS is collected into ONE external
//      stylesheet asset, elements.css, which dist/browser/sri.json lists
//      with its sha384 integrity value (§13.3 rule 3).
//
//      INTENDED CONSUMER USAGE (review r1, clarified): elements.css is a
//      RELEASE-TREE / LIGHT-DOM artifact, not a second delivery of the same
//      CSS. The CSS text rides inline in the JS payloads for shadow-root
//      adoption (a document <link> cannot pierce a shadow root), so a page
//      whose elements all render inside their shadow roots does NOT carry
//      elements.css — carrying it would send the same bytes twice. A page
//      that renders elements in the LIGHT DOM (no shadow root) carries it as
//      an integrity-pinned <link rel="stylesheet">; that is the only case
//      the file exists for. The duplication is deliberate: one build, two
//      packagings (§13.2), and the file is what the release tree serves as
//      an integrity-pinned artifact.
//   3. the build fails when any emitted chunk still carries an
//      append_styles call (fail closed: a silently injecting chunk would
//      ship under a policy that refuses it).
//
// Because the CSS never leaves the JS payloads, no CSS asset is emitted and
// no __vite__mapDeps CSS reference appears in the lazy chunks — the failure
// mode a css: "external" build would introduce (a root-absolute CSS fetch
// that 404s under any subpath mounting and blocks the dynamic import).
//
// The adoption itself (src/element/dom/component-styles.ts) constructs the
// sheet from the CSS text passed at the call site — no fetch, no <style>
// element, synchronous, cached per scoping hash.
//
// The inlined offline packaging (scripts/build-dossier.mjs, the standalone
// Focus kit) does not use this plugin: it keeps its hashed inline styles
// (§13.2). Node only, zero Python.

const APPEND_STYLES_CALL = /\$\.append_styles\(\$\$anchor, \$\$css\);/;
const CSS_PAYLOAD = /const \$\$css = \{\s*hash: '([^']+)',\s*code: '((?:[^'\\]|\\.)*)'\s*\};\n?/;

/**
 * Unescape a single-quoted JS string body (the compiler's css code). Covers
 * the full escape set a JS single-quoted string can carry — \n \t \r \b \f
 * \v \0, \' \" \\, \xXX and \uXXXX — so a CSS escape sequence written as a
 * JS escape never loses its backslash (review r1, non-blocking: the previous
 * table omitted \uXXXX, \xXX, \b, \f and \"). A line continuation
 * (backslash-newline) is dropped, as JS semantics require.
 */
function unescapeJsString(body) {
  return body.replace(/\\(x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]+\}|\r?\n|.)/g, (_, esc) => {
    if (esc === "\n" || esc === "\r\n") return "";
    if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    switch (esc) {
      case "n": return "\n";
      case "t": return "\t";
      case "r": return "\r";
      case "b": return "\b";
      case "f": return "\f";
      case "v": return "\v";
      case "0": return "\0";
      default: return esc; // \' \" \\ \` and any other identity escape
    }
  });
}

export function componentStylesPlugin({ adoptionModule }) {
  // scoped css text per component file, in first-seen order (deterministic)
  const collected = new Map();

  const collect = (key, css) => {
    if (css !== undefined && css.trim().length > 0 && !collected.has(key)) {
      collected.set(key, css);
    }
  };

  const importLine = `import { adoptComponentStyle } from ${JSON.stringify(adoptionModule)};\n`;

  return {
    name: "elements-component-styles",
    enforce: "post",
    transform(code, id) {
      if (!id.includes(".svelte")) return null;
      if (!APPEND_STYLES_CALL.test(code)) return null;

      const payload = code.match(CSS_PAYLOAD);
      if (payload === null) {
        throw new Error(
          `elements-component-styles: ${id} calls $.append_styles but carries no { hash, code } payload the rewrite can read`,
        );
      }
      const [, hash, codeBody] = payload;
      const css = unescapeJsString(codeBody);
      collect(id, css);

      // NB: in a String.replace replacement, "$$" is an escaped literal "$" —
      // the compiled parameter is $$anchor, so the replacement must write
      // "$$$$anchor" to emit "$$anchor".
      const next = code
        .replace(APPEND_STYLES_CALL, `adoptComponentStyle($$$$anchor, ${JSON.stringify(hash)}, ${JSON.stringify(css)});`)
        .replace(CSS_PAYLOAD, "");
      return { code: importLine + next, map: null };
    },
    generateBundle(_options, bundle) {
      // Fail closed: any chunk still carrying an append_styles call would
      // inject a <style> element at run time under a policy that refuses it.
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type !== "chunk") continue;
        if (/\$\.append_styles\(|append_styles\(/.test(item.code)) {
          throw new Error(
            `elements-component-styles: ${fileName} still calls append_styles after the rewrite — the linked build must not inject style elements (§13.2)`,
          );
        }
      }
      // Emit the collected component CSS as one external stylesheet asset.
      const css = [...collected.values()].join("\n");
      if (css.trim().length > 0) {
        this.emitFile({ type: "asset", fileName: "elements.css", source: `${css}\n` });
      }
    },
  };
}
