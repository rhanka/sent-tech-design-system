// Compile against the built public entries in CI.
import type { ComponentProps } from "svelte";
import type { ConfirmDialog as Svelte } from "../../dist/index.js";
import type { ConfirmDialog as Vue, ConfirmDialogProps as VueProps } from "../../../components-vue/dist/index.js";
import type { ConfirmDialogProps as ReactProps } from "../../../components-react/dist/index.js";
import type { ConfirmDialogProps as PreactProps } from "../../../components-preact/dist/index.js";
import type { ConfirmDialog as Angular, ConfirmDialogProps as AngularProps } from "../../../components-angular/dist/index.js";

type Inputs = "open" | "title" | "icon" | "tone" | "busy" | "error" | "locale";
type Callbacks = "onConfirm" | "onCancel";
type Forbidden = "confirmLabel" | "cancelLabel" | "buttonOrder" | "confirmFirst" | "confirmIcon" | "cancelIcon";
type Assert<T extends true> = T;
type ExactKeys<T, Keys> = [keyof T] extends [Keys] ? [Keys] extends [keyof T] ? true : false : false;
type HasNone<T, Keys> = Extract<keyof T, Keys> extends never ? true : false;

export type ConfirmDialogContracts = [
  Assert<ExactKeys<ComponentProps<typeof Svelte>, Inputs | Callbacks | "children">>,
  Assert<ExactKeys<ReactProps, Inputs | Callbacks | "children">>,
  Assert<ExactKeys<PreactProps, Inputs | Callbacks | "children">>,
  Assert<ExactKeys<VueProps, Inputs>>,
  Assert<HasNone<InstanceType<typeof Vue>["$props"], Forbidden>>,
  Assert<ExactKeys<AngularProps, Inputs>>,
  Assert<HasNone<Angular, Forbidden>>,
];
