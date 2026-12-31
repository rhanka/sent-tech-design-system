import { cleanup, render } from "@testing-library/preact";
import { afterEach, it } from "vitest";
import { assertConfirmDialog } from "../../../scripts/confirm-dialog-contract.mjs";
import { ConfirmDialog } from "./ConfirmDialog.js";

afterEach(cleanup);

it("implements the controlled confirmation contract", async () => {
  const view = render(<div />);
  await assertConfirmDialog(state => {
    view.rerender(<ConfirmDialog {...state}>The contact moves to the archive.</ConfirmDialog>);
  }, "preact");
});
