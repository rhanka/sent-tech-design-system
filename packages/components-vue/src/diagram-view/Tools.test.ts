import { mount, type VueWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import { it } from "vitest";
import { assertDeletionDialog } from "../../../../scripts/diagram-view/deletion-dialog-contract.mjs";
import Tools from "./Tools.vue";

it("uses ConfirmDialog for diagram editor deletion questions", async () => {
  let view: VueWrapper | undefined;
  try {
    await assertDeletionDialog(async panel => {
      if (!panel) {
        view?.unmount();
        view = undefined;
      } else if (!view) {
        view = mount(Tools, { attachTo: document.body, props: { panel } });
        await nextTick();
      } else {
        await view.setProps({ panel });
        await nextTick();
      }
    }, "vue");
  } finally {
    view?.unmount();
  }
});
