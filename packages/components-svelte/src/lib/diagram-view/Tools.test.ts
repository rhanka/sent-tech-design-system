import { cleanup, render } from "@testing-library/svelte";
import { afterEach, it } from "vitest";
import { assertDeletionDialog } from "../../../../../scripts/diagram-view/deletion-dialog-contract.mjs";
import Tools from "./Tools.svelte";

afterEach(cleanup);

it("uses ConfirmDialog for diagram editor deletion questions", async () => {
  let view: ReturnType<typeof render> | undefined;
  try {
    await assertDeletionDialog(async panel => {
      if (!panel) {
        view?.unmount();
        view = undefined;
      } else if (!view) {
        view = render(Tools, { props: { panel } });
      } else {
        await view.rerender({ panel });
      }
    }, "svelte");
  } finally {
    view?.unmount();
  }
});
