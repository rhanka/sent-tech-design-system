/** @deprecated Retained for callers that reset the former alias warnings. */
export function clearEngramEnvWarningsForTests(): void {}

/** Read an Engram setting from the process environment or an injected map. */
export function engramEnv(
  newKey: string,
  _legacyKey?: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env[newKey];
}

/**
 * Numeric read: `Number(engramEnv(...))` or `fallback` when unset or
 * non-numeric (mirrors the previous ignore-invalid posture).
 */
export function engramEnvNumber(
  newKey: string,
  legacyKey: string | undefined,
  fallback: number,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = engramEnv(newKey, legacyKey, env);
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Boolean read: false for `0/false/no/off` (case-insensitive),
 * true for any other set value, `fallback` when unset.
 */
export function engramEnvBoolean(
  newKey: string,
  legacyKey: string | undefined,
  fallback: boolean,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = engramEnv(newKey, legacyKey, env);
  if (!raw) return fallback;
  return !["0", "false", "no", "off"].includes(raw.toLowerCase());
}

/** Temporarily override an Engram key, preserving the secret-key guard. */
const SECRET_LIKE_KEY = /(KEY|TOKEN|SECRET|PASSWORD|DSN|URL)/;
export function pushEngramEnv(
  newKey: string,
  legacyKey: string | undefined,
  value: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): () => void {
  if (SECRET_LIKE_KEY.test(newKey) || (legacyKey !== undefined && SECRET_LIKE_KEY.test(legacyKey))) {
    throw new Error(
      `pushEngramEnv refuses secret-carrying keys (${newKey}); write the single exact key instead`,
    );
  }
  const prevNew = env[newKey];
  const restore = (): void => {
    if (prevNew === undefined) delete env[newKey];
    else env[newKey] = prevNew;
  };
  if (value === undefined) {
    delete env[newKey];
  } else {
    env[newKey] = value;
  }
  return restore;
}
