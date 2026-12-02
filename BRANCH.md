# Optional corner legend for diagrams

## Scope

- [x] Keep authored category keys, connector styles, and process roles in one optional panel outside the drawing.
- [x] Support all four corners, with top-right as the legacy anchor mapping.
- [x] Support the folded icon in both live hosts and both paint states in static SVG.
- [x] Preserve the camera on opening the icon by reserving the measured panel space.
- [x] Update package versions, workspace pins, contracts, and release notes.
- [x] Capture light Svelte and dark Vue with the Sent Tech theme.

## Verification

- Canvas covers placement, default suppression, and the shared panel.
- Svelte and Vue cover click, focus, Escape, blur, and process role rendering.
- Chromium captures verify a single panel and a stable world transform when opening it.
