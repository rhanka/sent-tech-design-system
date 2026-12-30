import type { StudioDataSource } from "./contract.js";
import { StudioDataError, type StudioDataErrorCode } from "./errors.js";
import * as wire from "./wire.js";

export type StudioFetch = (url: string, init: {
  method: "POST";
  headers: { "Content-Type": "application/json" };
  body: string;
  signal?: AbortSignal;
}) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface StudioServiceOptions { base: string; fetch: StudioFetch }

const codes = new Set<string>(["not-found", "refused", "version-changed", "unavailable", "invalid"]);

function statusCode(status: number): StudioDataErrorCode {
  if (status === 404) return "not-found";
  if (status === 401 || status === 403) return "refused";
  if (status === 409) return "version-changed";
  return status === 429 || status >= 500 ? "unavailable" : "invalid";
}

export function createServiceSource({ base, fetch }: StudioServiceOptions): StudioDataSource {
  async function ask<T>(call: string, question: object, decode: (value: unknown) => T, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    let response: Awaited<ReturnType<StudioFetch>>;
    try {
      response = await fetch(`${base.replace(/\/+$/u, "")}/${call}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(question), signal,
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") throw error;
      throw new StudioDataError("unavailable");
    }
    signal?.throwIfAborted();
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") throw error;
      throw new StudioDataError(statusCode(response.status));
    }
    signal?.throwIfAborted();
    if (typeof body === "object" && body !== null && "code" in body
      && typeof body.code === "string" && codes.has(body.code)) throw new StudioDataError(body.code as StudioDataErrorCode);
    if (response.status < 200 || response.status >= 300) throw new StudioDataError(statusCode(response.status));
    return decode(body);
  }

  return {
    open: signal => ask("open", {}, wire.start, signal),
    search: (query, page, signal) => ask("search", { query, page }, wire.page(wire.head), signal),
    table: (query, page, signal) => ask("table", { query, page }, wire.page(wire.row), signal),
    read: (id, signal) => ask("read", { id }, wire.record, signal),
    neighbours: (query, page, signal) => ask("neighbours", { query, page }, wire.page(wire.link), signal),
    evidence: (ids, signal) => ask("evidence", { ids }, wire.list(wire.evidence), signal),
    passage: (id, signal) => ask("passage", { id }, wire.passage, signal),
    view: (id, focus, signal) => ask("view", { id, focus }, value => {
      const result = wire.dictionary(value);
      if (!Object.hasOwn(result, "data")) return wire.invalid();
      return { version: wire.string(result.version), data: result.data };
    }, signal),
  };
}
