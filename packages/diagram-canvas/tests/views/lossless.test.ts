import { expect, it } from "vitest";
import { readBpmn } from "../../src/views/index.js";

// R.DataObject, R.DataRoundTrip, F.bpmn.DataAssociation.sourceRef / targetRef
it("keeps the ordered data mapping even when the visible arrow uses proxies", async () => {
  const source = `<definitions><process id="p"><dataObject id="o"/>
    <dataObjectReference id="r" dataObjectRef="o"/><task id="t" name="First">
    <ioSpecification><dataInput id="in"/><dataOutput id="out"/></ioSpecification>
    <dataInputAssociation id="a"><sourceRef>o</sourceRef><sourceRef>r</sourceRef><targetRef>in</targetRef></dataInputAssociation>
    <dataOutputAssociation id="b"><sourceRef>out</sourceRef><targetRef>o</targetRef></dataOutputAssociation>
    </task></process></definitions>`;
  for (const xml of [source, source.replace("First", "Second")]) {
    const file = await readBpmn(xml);
    expect(file.dataAssociations).toMatchObject([
      { id: "a", owner: "t", sources: ["o", "r"], target: "in" },
      { id: "b", owner: "t", sources: ["out"], target: "o" },
    ]);
    expect(file.graph.links).toMatchObject([{ from: "r", to: "t" }, { from: "t", to: "r" }]);
  }
});
