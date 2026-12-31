import { cleanup, render } from "@testing-library/react";
import { afterEach, it } from "vitest";
import { assertDeletionDialog } from "../../../../scripts/diagram-view/deletion-dialog-contract.mjs";
import { Tools } from "./Tools.js";

afterEach(cleanup);

it("uses ConfirmDialog for diagram editor deletion questions", async () => {
  const view = render(null);
  await assertDeletionDialog(panel => {
    view.rerender(panel ? <Tools panel={panel} /> : null);
  }, "react");
});
