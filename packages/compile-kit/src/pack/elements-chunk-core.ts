// Private pack Elements core chunk (L1b preview). Shared envelope runtime
// for the four registered elements. Logical module only: sources import this
// chunk through the stable pack-local mapping, never a hashed name.

export type ElementState = "idle" | "rendered" | "refused";

export interface ElementDiagnostic {
  code: string;
  message: string;
}

export interface BarEnvelope {
  contract: "1.0";
  root: {
    component: "BarChart" | "TimeSeriesChart";
    id: string;
    label?: string;
    data: ReadonlyArray<{ label: string; value: number }>;
  };
}

export interface BpmnEnvelope {
  contract: "1.0";
  root: {
    component: "BpmnCanvas";
    id: string;
    document: unknown;
  };
}

export interface DossierEnvelope {
  contract: "1.0";
  root: {
    component: "DecisionDossier";
    id: string;
    title?: string;
  };
}

export type AnyEnvelope = BarEnvelope | BpmnEnvelope | DossierEnvelope | { contract: unknown; root: unknown };

const runtimes = new WeakMap<HTMLElement, ElementRuntime>();
const readyDeferreds = new WeakMap<HTMLElement, { promise: Promise<void>; resolve: () => void }>();

export class ElementRuntime {
  state: ElementState = "idle";
  diagnostics: ElementDiagnostic[] = [];
  private settles: Array<() => void> = [];

  onSettle(resolve: () => void): void {
    if (this.state === "rendered" || this.state === "refused") resolve();
    else this.settles.push(resolve);
  }

  ingest(envelope: unknown, component: string): boolean {
    const record = envelope as AnyEnvelope | null | undefined;
    const root = record !== null && typeof record === "object" ? (record as AnyEnvelope).root : undefined;
    const ok =
      record !== null &&
      typeof record === "object" &&
      (record as AnyEnvelope).contract === "1.0" &&
      root !== undefined &&
      root !== null &&
      typeof root === "object" &&
      (root as { component?: unknown }).component === component;
    if (!ok) {
      this.state = "refused";
      this.diagnostics = [{ code: "envelope-refused", message: `expected contract 1.0 ${component}` }];
      this.flush();
      return false;
    }
    this.state = "rendered";
    this.diagnostics = [];
    this.flush();
    return true;
  }

  private flush(): void {
    const pending = this.settles.splice(0);
    for (const resolve of pending) resolve();
  }
}

/** The wrapper API every element exposes: state, diagnostics, ready. */
export function registerRuntime(element: HTMLElement, runtime: ElementRuntime): void {
  runtimes.set(element, runtime);
  const pending = readyDeferreds.get(element);
  if (pending !== undefined) runtime.onSettle(pending.resolve);
}

export function patchElementApi(tag: string): void {
  const constructor = customElements.get(tag);
  if (constructor === undefined) throw new Error(`the ${tag} element is not registered`);
  const prototype = constructor.prototype as HTMLElement;
  Object.defineProperty(prototype, "state", {
    get(this: HTMLElement): ElementState {
      return runtimes.get(this)?.state ?? "idle";
    },
  });
  Object.defineProperty(prototype, "diagnostics", {
    get(this: HTMLElement): readonly ElementDiagnostic[] {
      return runtimes.get(this)?.diagnostics ?? [];
    },
  });
  Object.defineProperty(prototype, "ready", {
    get(this: HTMLElement): Promise<void> {
      let existing = readyDeferreds.get(this);
      if (existing === undefined) {
        let resolve!: () => void;
        const promise = new Promise<void>((settle) => {
          resolve = settle;
        });
        existing = { promise, resolve };
        readyDeferreds.set(this, existing);
        runtimes.get(this)?.onSettle(resolve);
      }
      return existing.promise;
    },
  });
}

/** Typed §4.6 intent detail (closed shape). */
export interface IntentDetail {
  event: "intent";
  name: "select" | "choose-option";
  target: string;
  context: Record<string, unknown>;
}

export function dispatchIntent(
  element: HTMLElement,
  name: IntentDetail["name"],
  target: string,
  context: Record<string, unknown> = {},
): void {
  const detail: IntentDetail = { event: "intent", name, target, context };
  element.dispatchEvent(new CustomEvent<IntentDetail>("st-intent", { detail, bubbles: true, composed: true }));
}

export function isIntentDetail(value: unknown): value is IntentDetail {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (record["event"] !== "intent") return false;
  if (record["name"] !== "select" && record["name"] !== "choose-option") return false;
  if (typeof record["target"] !== "string") return false;
  if (typeof record["context"] !== "object" || record["context"] === null) return false;
  return true;
}
