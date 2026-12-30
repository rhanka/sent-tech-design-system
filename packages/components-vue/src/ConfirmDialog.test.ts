import { mount } from "@vue/test-utils";
import { it } from "vitest";
import { assertConfirmDialog } from "../../../scripts/confirm-dialog-contract.mjs";
import ConfirmDialog from "./ConfirmDialog.vue";

it("implements the controlled confirmation contract", async () => {
  const view = mount(ConfirmDialog, {
    attachTo: document.body,
    props: { title: "Archive contact", open: false },
    slots: { default: "The contact moves to the archive." },
  });

  try {
    await assertConfirmDialog(async state => {
      await view.setProps({ ...state, busy: state.busy ?? false, error: state.error });
    }, "vue");
  } finally {
    view.unmount();
  }
});
