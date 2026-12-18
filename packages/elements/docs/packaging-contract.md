# Packaging contract for standalone custom elements

New standalone entries, including `/chat-code`, follow the same CSP rules as
`/login`. Hosts must be able to serve them with the following HTTP header.

```http
Content-Security-Policy: default-src 'self'; style-src 'self'; script-src 'self'
```

- Never emit an inline `<style>` node or a `style` attribute. This includes
  framework-generated styles and assigning CSS through `textContent`.
- Use classes and inherit theme tokens from the host. For a shadow root,
  adopt a constructable `CSSStyleSheet` through `adoptedStyleSheets` or
  load a same-origin `<link rel="stylesheet">` inside the root.
- Export a static CSS asset for the linked path. If the entry constructs a
  sheet, build both forms from the same CSS and fall back to the link when
  construction or adoption is unavailable. Document the URL attribute,
  its default and the same-origin restriction.
- Check the built module for inline styles. Exercise each delivery path in
  Chromium with the header above. Capture `securitypolicyviolation` before
  registration, require zero events and verify a computed token value.

For `/login`, the package exports `/login.css`. The element reads
`stylesheet-href` on connection and when the attribute changes. The default
is `/login.css` on the host origin. See the [host example](../README.md#login-screen).
