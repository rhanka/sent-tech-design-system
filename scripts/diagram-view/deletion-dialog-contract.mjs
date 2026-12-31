import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeAccessibleName } from "dom-accessibility-api";
import { bundle } from "../../packages/diagram-canvas/dist/editor/controller.js";
import { EDITOR_ACTIONS } from "../../packages/diagram-canvas/dist/editor/core/index.js";
import { DiagramViewHost } from "../../packages/diagram-canvas/dist/views/host.js";
import {
  bpmnEditorProject,
  createBpmnProject,
  readBpmn,
  sourceForView,
} from "../../packages/diagram-canvas/dist/views/index.js";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const bpmnXml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="urn:example"
  xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:c="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:i="http://www.omg.org/spec/DD/20100524/DI">
  <process id="p">
    <task id="prepare" name="Prepare"><documentation>Check the form</documentation></task>
    <subProcess id="review" name="Review"><task id="check" name="Check"/></subProcess>
    <sequenceFlow id="flow" sourceRef="prepare" targetRef="review"/>
  </process>
  <d:BPMNDiagram><d:BPMNPlane bpmnElement="p">
    <d:BPMNShape bpmnElement="prepare"><c:Bounds x="0" y="40" width="100" height="60"/></d:BPMNShape>
    <d:BPMNShape bpmnElement="review" isExpanded="true"><c:Bounds x="160" y="0" width="220" height="140"/></d:BPMNShape>
    <d:BPMNShape bpmnElement="check"><c:Bounds x="200" y="40" width="100" height="60"/></d:BPMNShape>
    <d:BPMNEdge bpmnElement="flow"><i:waypoint x="100" y="70"/><i:waypoint x="160" y="70"/></d:BPMNEdge>
  </d:BPMNPlane></d:BPMNDiagram>
</definitions>`;

function assertMarginRules(framework) {
  const modalSource = readFileSync(
    resolve(
      rootDir,
      `packages/components-${framework}/src`,
      framework === "svelte" ? "lib/Modal.svelte" : "styles.css",
    ),
    "utf8",
  );
  const confirmSource = readFileSync(
    resolve(
      rootDir,
      `packages/components-${framework}/src`,
      framework === "svelte" ? "lib/ConfirmDialog.svelte" : "styles.css",
    ),
    "utf8",
  );
  const controlsSource = readFileSync(
    resolve(rootDir, "packages/diagram-canvas/contracts/controls.css"),
    "utf8",
  );

  const backdrop = modalSource.match(/\.st-modal__backdrop\s*\{([^}]+)\}/);
  assert.ok(backdrop, "The modal backdrop rule exists");
  assert.match(backdrop[1], /padding:\s*var\(--st-spacing-4,\s*1rem\)/);
  assert.match(backdrop[1], /box-sizing:\s*border-box/);
  assert.match(backdrop[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)/);

  const modal = modalSource.match(/(?:^|\n)\s*\.st-modal\s*\{([^}]+)\}/);
  assert.ok(modal, "The modal surface rule exists");
  assert.match(modal[1], /box-sizing:\s*border-box/);
  assert.match(modal[1], /padding:\s*var\(--st-spacing-4,\s*1rem\)/);

  const content = confirmSource.match(/\.st-confirm-dialog__content\)?\s*\{([^}]+)\}/);
  assert.ok(content, "The ConfirmDialog content rule exists");
  assert.match(content[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(content[1], /text-align:\s*center/);

  const choices = controlsSource.match(/\.st-diagramView-deleteChoices\s*\{([^}]+)\}/);
  assert.ok(choices, "The delete choices rule exists");
  assert.match(choices[1], /width:\s*fit-content/);
  assert.match(choices[1], /max-width:\s*100%/);
  assert.match(choices[1], /min-inline-size:\s*0/);
  assert.match(choices[1], /margin:\s*0\s+auto/);
  assert.match(choices[1], /text-align:\s*start/);

  const titleRule = confirmSource.match(
    /\.st-confirm-dialog\s*>\s*\.st-modal__header\s+\.st-modal__title\)?\s*\{([^}]+)\}/,
  );
  assert.ok(titleRule, "The ConfirmDialog title rule exists");
  return `.st-confirm-dialog > .st-modal__header .st-modal__title {${titleRule[1]}}`;
}

function createMemoryStorage() {
  let saved = null;
  return {
    async load() {
      return saved;
    },
    async compareAndSwap(expected, next) {
      if (saved !== expected) return false;
      saved = next;
      return true;
    },
  };
}

/**
 * Exercise both diagram editor deletion questions through the real headless
 * DiagramViewHost + EditorTools controller and each framework's Tools + ConfirmDialog.
 */
// Undo may drop an optional key that was present with an undefined value.
const plain = value => JSON.parse(JSON.stringify(value));

export async function assertDeletionDialog(render, framework) {
  const titleCss = assertMarginRules(framework);
  const stylesheet = document.createElement("style");
  stylesheet.textContent = titleCss;
  const opener = document.createElement("button");
  opener.type = "button";
  opener.textContent = "Opener";
  document.body.append(opener);
  opener.focus();

  const file = await readBpmn(bpmnXml);
  const project = bpmnEditorProject(await createBpmnProject(file));
  const viewId = Object.values(project.views)[0].viewId;
  const placements = new Map(project.bpmnViews[viewId].placements);
  const prepareOcc = placements.get("prepare");
  const reviewOcc = placements.get("review");
  const checkOcc = placements.get("check");
  assert.ok(prepareOcc && reviewOcc && checkOcc, "Fixture occurrences exist");

  const pack = bundle(project.profile).pack;
  const storage = createMemoryStorage();
  const binding = {
    storage,
    project,
    profile: project.profile,
    actor: "editor",
    activeViewId: viewId,
    projectId: project.projectId,
    documentId: project.document.documentId,
    packVersion: pack.version,
    coverage: "complete",
    allowedActions: [...EDITOR_ACTIONS],
  };

  let latestProject = structuredClone(project);
  let latestSequence = 0;
  const rect = { left: 0, top: 0, width: 800, height: 480, right: 800 };
  const stage = {
    clientWidth: 800,
    clientHeight: 480,
    scrollLeft: 0,
    scrollTop: 0,
    style: { setProperty() {} },
    ownerDocument: { defaultView: null },
    parentElement: null,
    hasPointerCapture: () => false,
    setPointerCapture() {},
    releasePointerCapture() {},
    getBoundingClientRect: () => rect,
    querySelector: () => ({ getBoundingClientRect: () => rect }),
  };

  let currentFrame;
  let props = {
    prefix: `${framework}-delete-`,
    locale: "fr-CA",
    scene: sourceForView(project, viewId),
    editing: {
      enabled: true,
      binding,
      load: async profile => bundle(profile),
    },
    onSnapshot(snapshot) {
      latestProject = structuredClone(snapshot.project);
      latestSequence = snapshot.sequence;
    },
  };

  const host = new DiagramViewHost(() => {
    currentFrame = host.render(props);
    host.commit(currentFrame, stage, () => {});
  });

  async function sync() {
    currentFrame = host.render(props);
    host.commit(currentFrame, stage, () => {});
    await render(currentFrame.panel);
    await Promise.resolve();
  }

  const dialog = () => document.querySelector(".st-modal.st-confirm-dialog");
  const dialogButtons = () => [...dialog().querySelectorAll(".st-confirm-dialog__actions button")];
  const removeButton = () => document.querySelector('.st-diagramView-actions [data-action="remove"] button');
  const undoButton = () => document.querySelector('.st-diagramView-tools [data-action="undo"] button');

  function selectOccurrence(id) {
    const field = currentFrame.panel.fields.find(item => item.id === "selection");
    assert.ok(field, "Selection field exists");
    field.set(id);
  }

  async function openDeletion(id) {
    selectOccurrence(id);
    await sync();
    opener.focus();
    const trigger = removeButton();
    assert.ok(trigger, "Delete action button is rendered");
    trigger.click();
    await sync();
    assert.ok(dialog() !== null, "ConfirmDialog is open");
  }

  async function pressEscape() {
    const target = document.activeElement ?? document;
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await sync();
  }

  try {
    document.head.append(stylesheet);
    await sync();
    await host.edit(stage, async () => {});
    await sync();
    assert.ok(currentFrame.panel, "Editor panel is active");

    for (const locale of ["fr-CA", "en-CA"]) {
      const fr = locale.startsWith("fr");
      props = { ...props, locale };
      await sync();

      const expectedButtons = fr ? ["Valider", "Annuler"] : ["Confirm", "Cancel"];
      const itemQuestion = fr ? "Supprimer cet élément ?" : "Delete this item?";
      const itemWarning = fr
        ? "Sa documentation sera supprimée aussi."
        : "Its documentation will be deleted too.";
      const contentsQuestion = fr ? "Supprimer aussi le contenu ?" : "Delete the contents too?";
      const contentsChoices = fr
        ? ["Garder le contenu", "Supprimer le contenu"]
        : ["Keep the content", "Delete the content"];

      // 1. Item deletion question ("Supprimer cet élément ?" / "Delete this item?")
      const beforeItem = structuredClone(latestProject);
      const seqBeforeItem = latestSequence;

      await openDeletion(prepareOcc);
      assert.equal(computeAccessibleName(dialog()), itemQuestion);
      assert.equal(dialog().querySelector(".st-confirm-dialog__title")?.textContent?.trim(), itemQuestion);
      assert.equal(dialog().querySelector('[role="note"] p')?.textContent?.trim(), itemWarning);
      assert.ok(dialog().querySelector("fieldset.st-diagramView-deleteChoices") === null);

      let buttons = dialogButtons();
      assert.deepEqual(buttons.map(button => button.textContent?.trim()), expectedButtons);
      assert.ok(buttons[0].classList.contains("st-button--danger"), "Confirm button uses danger variant on the left");
      assert.ok(buttons[1].classList.contains("st-button--secondary"), "Cancel button uses secondary variant on the right");
      assert.ok(buttons.every(button => button.type === "button" && button.firstElementChild === null), "Buttons are text-only");
      assert.ok(document.activeElement === buttons[1], "First focus is on Cancel");

      // Escape changes nothing.
      await pressEscape();
      assert.ok(dialog() === null, "Escape closes the dialog");
      assert.equal(latestSequence, seqBeforeItem);
      assert.deepEqual(plain(latestProject), plain(beforeItem));

      // Cancel changes nothing.
      await openDeletion(prepareOcc);
      buttons = dialogButtons();
      assert.ok(document.activeElement === buttons[1], "First focus returns to Cancel");
      buttons[1].click();
      await sync();
      assert.ok(dialog() === null, "Cancel closes the dialog");
      assert.equal(latestSequence, seqBeforeItem);
      assert.deepEqual(plain(latestProject), plain(beforeItem));

      // Confirm deletes the item, and one undo restores it.
      await openDeletion(prepareOcc);
      dialogButtons()[0].click();
      await sync();
      assert.ok(dialog() === null, "Confirm closes the dialog");
      assert.equal(latestSequence, seqBeforeItem + 1);
      assert.equal(latestProject.views[viewId].entityOccurrences[prepareOcc], undefined);

      undoButton().click();
      await sync();
      assert.equal(latestSequence, seqBeforeItem + 2);
      assert.deepEqual(plain(latestProject), plain(beforeItem));

      // 2. Container deletion question ("Supprimer aussi le contenu ?" / "Delete the contents too?")
      const beforeContainer = structuredClone(latestProject);
      const seqBeforeContainer = latestSequence;

      await openDeletion(reviewOcc);
      assert.equal(computeAccessibleName(dialog()), contentsQuestion);
      assert.equal(dialog().querySelector(".st-confirm-dialog__title")?.textContent?.trim(), contentsQuestion);

      const fieldset = dialog().querySelector("fieldset.st-diagramView-deleteChoices");
      assert.ok(fieldset !== null, "Choices fieldset is rendered inside ConfirmDialog");
      const choiceLabels = [...fieldset.querySelectorAll("label")].map(label => label.textContent?.trim());
      assert.deepEqual(choiceLabels, contentsChoices);
      const radios = [...fieldset.querySelectorAll('input[type="radio"]')];
      assert.equal(radios.length, 2);
      assert.equal(radios[0].checked, true);
      assert.equal(radios[1].checked, false);

      buttons = dialogButtons();
      assert.deepEqual(buttons.map(button => button.textContent?.trim()), expectedButtons);
      assert.ok(buttons[0].classList.contains("st-button--danger"), "Confirm button uses danger variant on the left");
      assert.ok(buttons[1].classList.contains("st-button--secondary"), "Cancel button uses secondary variant on the right");
      assert.ok(buttons.every(button => button.type === "button" && button.firstElementChild === null), "Buttons are text-only");
      assert.ok(document.activeElement === buttons[1], "First focus is on Cancel when choices are present");

      // Escape changes nothing.
      await pressEscape();
      assert.ok(dialog() === null, "Escape closes the container deletion dialog");
      assert.equal(latestSequence, seqBeforeContainer);
      assert.deepEqual(plain(latestProject), plain(beforeContainer));

      // Cancel changes nothing.
      await openDeletion(reviewOcc);
      dialogButtons()[1].click();
      await sync();
      assert.ok(dialog() === null, "Cancel closes the container deletion dialog");
      assert.equal(latestSequence, seqBeforeContainer);
      assert.deepEqual(plain(latestProject), plain(beforeContainer));

      // Confirm with default keep-content choice deletes container only, and one undo restores it.
      await openDeletion(reviewOcc);
      dialogButtons()[0].click();
      await sync();
      assert.ok(dialog() === null);
      assert.equal(latestProject.views[viewId].entityOccurrences[reviewOcc], undefined);
      assert.ok(latestProject.views[viewId].entityOccurrences[checkOcc] !== undefined, "Child content is kept");

      undoButton().click();
      await sync();
      assert.deepEqual(plain(latestProject), plain(beforeContainer));

      // Confirm after picking delete-content deletes container and child, and one undo restores both.
      const beforeCascade = structuredClone(latestProject);
      await openDeletion(reviewOcc);
      const deleteRadio = dialog().querySelectorAll('fieldset.st-diagramView-deleteChoices input[type="radio"]')[1];
      deleteRadio.click();
      await sync();
      assert.equal(
        dialog().querySelectorAll('fieldset.st-diagramView-deleteChoices input[type="radio"]')[1].checked,
        true,
      );
      dialogButtons()[0].click();
      await sync();
      assert.ok(dialog() === null);
      assert.equal(latestProject.views[viewId].entityOccurrences[reviewOcc], undefined);
      assert.equal(latestProject.views[viewId].entityOccurrences[checkOcc], undefined);

      undoButton().click();
      await sync();
      assert.deepEqual(plain(latestProject), plain(beforeCascade));
    }
  } finally {
    host.dispose();
    await render(undefined);
    stylesheet.remove();
    opener.remove();
  }
}
