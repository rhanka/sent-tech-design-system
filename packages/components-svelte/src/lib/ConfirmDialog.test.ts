import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, it } from "vitest";
import { assertConfirmDialog } from "../../../../scripts/confirm-dialog-contract.mjs";
import ConfirmDialog from "./ConfirmDialog.svelte";

afterEach(cleanup);

it("implements the controlled confirmation contract", async () => {
  const children = createRawSnippet(() => ({ render: () => "<span>The contact moves to the archive.</span>" }));
  const view = render(ConfirmDialog, { props: {
    title: "Archive contact",
    open: false,
    children,
    onConfirm: () => {},
    onCancel: () => {},
  } });
  await assertConfirmDialog(async state => {
    await view.rerender({ ...state, children, busy: state.busy ?? false, error: state.error });
  }, "svelte");
});
