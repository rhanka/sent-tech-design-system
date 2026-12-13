// Stylesheet imports (`import "./icon.css"`) are resolved by the consumer's
// bundler, not by TypeScript, which only needs to know the module exists.
declare module "*.css" {
  const css: string;
  export default css;
}
