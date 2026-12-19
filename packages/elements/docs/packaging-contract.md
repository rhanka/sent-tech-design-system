# Packaging contract for standalone custom elements

New standalone entries, including `/chat-code`, follow the same CSP rules as
`/login`. Hosts must be able to serve them with the following HTTP header.

```http
Content-Security-Policy: default-src 'self'; style-src 'self'; script-src 'self'
```

## Deliver styles inside the shadow root

- Use classes and inherit theme tokens from the host. Never emit inline
  `<style>` nodes or `style` attributes, including through `textContent`.
  The catalogue bundle's Svelte `css: "injected"` setting violates this contract.
- A same-origin `<link rel="stylesheet">` inside the shadow root is sufficient.
  If you adopt a constructable `CSSStyleSheet`, you must also fall back to the
  link when construction, `replaceSync` or adoption is unavailable or fails.
- Document the URL attribute, its default and the same-origin restriction.
  For `/login`, the element reads `stylesheet-href` on connection and when the
  attribute changes. The default is `/login.css` on the host origin. Serve the
  asset as `text/css` before the SPA fallback. See the [host example](../README.md#login-screen).

## Build and package each entry

1. Extract component styles (use `css: "external"` when compiling Svelte).
   Follow [build-login.mjs](../scripts/build-login.mjs) to concatenate the
   rules with PostCSS. Write the result to `dist/<entry>.css`. For adoption,
   pass that same string to the module via a JSON-encoded Vite `define`
   constant such as `LOGIN_CSS`.
2. Map `./<entry>.css` to `./dist/<entry>.css` in `package.json#exports`.
   Keep `**/*.css` and the self-registering JS entry in `sideEffects`.
   Require the CSS file in the Elements tarball list in `scripts/smoke-pack.mjs`
   at the repository root.
3. Run [assertNoInlineStyles](../scripts/assert-no-inline-styles.mjs) on the
   emitted JS. It deliberately rejects all `.style` access, even CSP-safe
   `el.style.setProperty` calls, to keep styling in classes and sheets.

## Verify in a browser

[CSP3 §6.1.13](https://www.w3.org/TR/CSP3/#directive-style-src) leaves the
CSSOM rules for `replaceSync` underspecified. We verify this behavior
empirically in Chromium. The suite does not cover Firefox or WebKit.

Exercise every delivery path under the header above. Capture
`securitypolicyviolation` before registration, require zero events and verify
a computed theme token value. As a negative control, append a `<style>` filled
via `textContent` and require an inline style violation under the same policy.
See [the login test](../tests/browser/login-csp.mjs).
