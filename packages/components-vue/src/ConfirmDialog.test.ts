import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { assertConfirmDialog } from "../../../scripts/confirm-dialog-contract.mjs";
import ConfirmDialog from "./ConfirmDialog.vue";
import Modal from "./Modal.vue";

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

it("centers a message only when requested", async () => {
  const view = mount(Modal, { props: { open: true, title: "Message" } });
  try {
    expect(view.get('[role="dialog"]').classes()).toEqual(["st-modal"]);
    await view.setProps({ alignment: "center" });
    expect(view.get('[role="dialog"]').classes()).toContain("st-modal--center");
  } finally {
    view.unmount();
  }
});
