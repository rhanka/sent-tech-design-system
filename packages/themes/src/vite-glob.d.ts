// Minimal ambient shape for import.meta.glob (provided by vitest at test
// time). Kept local so the package build does not depend on vite/client
// types.
interface ImportMeta {
  glob(pattern: string, options?: unknown): Record<string, () => Promise<Record<string, unknown>>>;
}
