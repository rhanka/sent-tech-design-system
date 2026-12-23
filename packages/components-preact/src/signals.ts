/**
 * Signals adapter, Preact implementation (decision K4: signals at the edges,
 * hooks inside). This is the only module allowed to import `@preact/signals`.
 *
 * A prop typed `MaybeSignal<T>` accepts a plain value or a signal. Components
 * read it once at the edge with `useValue` and keep ordinary hooks inside.
 * Props spread onto an intrinsic element need nothing: Preact's JSX types
 * already accept a signal for a DOM attribute and `@preact/signals` binds it
 * to the DOM without re-rendering the component.
 *
 * React twin: `react/signals.ts`, where `MaybeSignal<T>` is `T`, so the emitted
 * React props are the ones `@sentropic/design-system-react` publishes today.
 */
import { Signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";

export type MaybeSignal<T> = T | ReadonlySignal<T>;

export function isSignal<T>(input: MaybeSignal<T>): input is ReadonlySignal<T> {
  return input instanceof Signal;
}

/**
 * Whether the host signal can be written back to. A writable `Signal`
 * defines a `value` setter; a `Computed` (read-only) defines only the
 * getter, so assigning through it throws. `instanceof Signal` alone
 * cannot tell them apart: `Computed` extends `Signal`.
 */
export function isWritableSignal<T>(input: MaybeSignal<T>): input is Signal<T> {
  if (!isSignal(input)) return false;
  let proto: object | null = input;
  while (proto !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor !== undefined) return typeof descriptor.set === "function";
    proto = Object.getPrototypeOf(proto);
  }
  return false;
}

/**
 * Write back to a host signal when it is writable. A plain value or a
 * read-only (computed) signal is left untouched: assigning to a
 * computed's getter-only `value` throws.
 */
export function writeSignalValue<T>(input: MaybeSignal<T>, value: T): void {
  if (isWritableSignal(input)) input.value = value;
}

/**
 * Tracked read, for the render body: the component re-renders when the signal
 * changes (importing `@preact/signals` installs that tracking).
 */
export function useValue<T>(input: MaybeSignal<T>): T {
  return isSignal(input) ? input.value : input;
}

/** Untracked read, for event handlers and effects. */
export function unwrap<T>(input: MaybeSignal<T>): T {
  return isSignal(input) ? input.peek() : input;
}
