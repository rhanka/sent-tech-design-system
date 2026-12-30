const retryByCode = {
  "not-found": false,
  refused: false,
  "version-changed": true,
  unavailable: true,
  invalid: false,
} as const;

export type StudioDataErrorCode = keyof typeof retryByCode;

export class StudioDataError extends Error {
  readonly retry: boolean;

  constructor(readonly code: StudioDataErrorCode) {
    super(code);
    this.name = "StudioDataError";
    this.retry = retryByCode[code];
  }
}
