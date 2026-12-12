import { Search as SearchIcon, X } from "lucide-preact";
import type { InputHTMLAttributes } from "preact";
import { useId } from "preact/hooks";
import { classNames } from "./classNames.js";
import { textChange } from "./runtime.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type SearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> & {
  label?: ComponentChildren;
  size?: "sm" | "md" | "lg";
  clearLabel?: string;
  onClear?: () => void;
  /** Lift the field max-width cap so it fills a narrow drawer/rail (width 100%). */
  fluid?: boolean;
};

export function Search({ label, size = "md", clearLabel = "Clear search", onClear, fluid = false, className, onChange: onChangeProp, onInput: onInputProp, ...rest }: SearchProps) {
  const reactId = useId();
  const resolvedId = useValue(rest.id as MaybeSignal<string | undefined>);
  const inputId = resolvedId ?? `st-search-${reactId}`;
  // Svelte gates its clear button on the bound value (`{#if value}`), so an
  // empty field shows no button. The same rule here: when the consumer drives
  // the field with `value`, the button appears only once it carries text;
  // an uncontrolled field (no `value` prop, nothing to read) keeps offering it
  // as soon as `onClear` is set.
  const controlledValue = useValue(rest.value as MaybeSignal<string | number | undefined>);
  const showClear = onClear !== undefined && (controlledValue === undefined || controlledValue !== "");
  return (
    // Field anatomy from the Svelte baseline: `.st-field` stacks the label above
    // the box, and the width cap is lifted by `.st-field.st-search--fluid`.
    // The modifier is repeated on the group for the React and Vue contract
    // (`st-search--fluid` on the `.st-search` root), which the emitted React
    // tree must honour; no rule targets it there.
    <div className={classNames("st-field", fluid ? "st-search--fluid" : null, className)}>
      <label className="st-field__control" htmlFor={inputId}>
        {label ? <span className="st-field__label">{label}</span> : null}
        <span className={classNames("st-search", `st-search--${size}`, fluid ? "st-search--fluid" : null)}>
          <span className="st-search__icon" aria-hidden="true"><SearchIcon size={16} strokeWidth={2} aria-hidden="true" /></span>
          <input {...rest} {...(onChangeProp ? textChange<HTMLInputElement>(onChangeProp, onInputProp) : onInputProp ? { onInput: onInputProp } : {})} id={inputId} className="st-search__control st-search__input" type="search" />
          {showClear ? <button type="button" className="st-search__clear" aria-label={clearLabel} onClick={onClear}><X size={16} strokeWidth={2} aria-hidden="true" /></button> : null}
        </span>
      </label>
    </div>
  );
}
