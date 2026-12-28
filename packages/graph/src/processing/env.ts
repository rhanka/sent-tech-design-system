/** Read the Engram setting from the process environment or an injected map. */
export function engramEnv(
  key: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env[key];
}
