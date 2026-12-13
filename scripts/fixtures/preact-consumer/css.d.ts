// Stylesheet imports of the packed package: the CSS module specifier is
// resolved by the consumer's bundler, not by TypeScript, so the ambient
// declaration is the consumer's own (this is what a Preact/Vite app ships).
declare module "*.css";
