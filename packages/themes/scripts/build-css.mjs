import { mkdirSync, writeFileSync } from "node:fs";
import { builtins, stylesheet } from "./builtins.mjs";

const cssDir = new URL("../css/", import.meta.url);
mkdirSync(cssDir, { recursive: true });
for (const theme of builtins) {
  writeFileSync(new URL(`${theme.id}.css`, cssDir), stylesheet(theme));
}
