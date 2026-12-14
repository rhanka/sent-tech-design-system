# `@sentropic/design-system-angular`

Angular implementation of the Sentropic design-system component catalog. The package ships ESM JavaScript, TypeScript declarations, the shared component CSS, and **partial** compilation: the components are linked by the consumer's own `ng build`, which is what an Angular library is expected to ship.

## Installation

```bash
npm install @sentropic/design-system-angular @sentropic/design-system-themes
```

Angular is a peer dependency (`@angular/core` and `@angular/common`, 20, 21 or 22):

```bash
npm install @angular/core @angular/common
```

## Usage

Every component is `standalone`, so it is imported in the `imports` of the component that uses it. Import the package CSS once at the application boundary, then render components inside `ThemeProvider`.

```ts
import { Component } from "@angular/core";
import { Button, Card, ThemeProvider } from "@sentropic/design-system-angular";

@Component({
  selector: "app-example",
  standalone: true,
  imports: [Card, Button, ThemeProvider],
  template: `
    <st-theme-provider>
      <st-card>
        <strong>Release plan</strong>
        <st-button>Open plan</st-button>
      </st-card>
    </st-theme-provider>
  `,
})
export class ExampleComponent {}
```

The stylesheet is shipped as the `@sentropic/design-system-angular/styles.css` subpath. Angular applications usually declare global styles in `angular.json`, and that is the recommended place:

```json
{
  "styles": [
    "node_modules/@sentropic/design-system-angular/styles.css",
    "src/styles.css"
  ]
}
```

It can equally be imported from a global stylesheet, or from the application entry point:

```css
/* src/styles.css */
@import "@sentropic/design-system-angular/styles.css";
```

```ts
// src/main.ts
import "@sentropic/design-system-angular/styles.css";
```

`ThemeProvider` defaults to the Sent Tech theme. Tenant themes can be supplied from `@sentropic/design-system-themes`, `@sentropic/design-system-theme-dsfr`, `@sentropic/design-system-theme-canada`, or `@sentropic/design-system-theme-quebec`.

```ts
import { ThemeProvider } from "@sentropic/design-system-angular";
import { dsfrTheme } from "@sentropic/design-system-theme-dsfr";

@Component({
  selector: "app-carbon-preview",
  standalone: true,
  imports: [ThemeProvider],
  template: `<st-theme-provider [theme]="theme"><ng-content></ng-content></st-theme-provider>`,
})
export class CarbonPreviewComponent {
  readonly theme = dsfrTheme;
}
```

Inputs take the Svelte-canonical names, hyphenated as Angular requires (`[openIds]`, `[allowMultiple]`, `[strokeWidth]`), and `class` is available as `[class]` where the Svelte component accepts it. Icons are `st-icon`, addressed by the DS names (`name="chevron-down"`, `name="settings"`): this package carries the glyph data inline and has no lucide dependency.

## Exports

- `@sentropic/design-system-angular`: all public Angular components and TypeScript props.
- `@sentropic/design-system-angular/styles.css`: component CSS consumed by every theme.

The package includes declarations through `dist/index.d.ts` and marks `dist/styles.css` as a side effect so bundlers keep the stylesheet import. The shipped build is partial (`ɵɵngDeclare*`), so a consumer's Angular compiler links it as it would any library built with `compilationMode: "partial"`; `tests/packaging/dist-consumable.test.mjs` runs Angular's linker over the whole `dist/` to prove it.

## Build

```bash
npm --workspace @sentropic/design-system-angular run build
npm --workspace @sentropic/design-system-angular run test
npm --workspace @sentropic/design-system-angular run test:dist
```

`src/styles.css` is **byte-identical** to the React package's stylesheet — the four ports share one component stylesheet, so a rule fixed for one is fixed for all of them — and `src/styles.test.ts` fails if the two drift. `scripts/copy-styles.mjs` then copies it to `dist/styles.css` byte for byte.

Publishing is handled by `.github/workflows/angular-publish.yml` with an `angular-v*` tag.
