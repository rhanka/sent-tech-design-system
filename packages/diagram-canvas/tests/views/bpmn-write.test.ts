import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { writeBpmn } from "../../src/editor/index.js";
import { createBpmnProject, detachBpmnSource, readBpmn, type BpmnProject } from "../../src/views/index.js";

const source = `\uFEFF<?xml version="1.0" encoding = 'UTF-8'?>\r\n<!-- Example -->
<b:definitions xmlns:b="http://www.omg.org/spec/BPMN/20100524/MODEL"><b:process id='p'>
  <b:task id='t' name = 'Draft'  />
  <b:task id='u' />
  <b:textAnnotation id='n'><b:text><!-- keep -->Draft</b:text></b:textAnnotation>
</b:process></b:definitions>`;
const readProject = async (xml: string) => createBpmnProject(await readBpmn(xml));
const rename = (project: BpmnProject, id: string, value: string, field = "name"): BpmnProject => {
  const collection = id.startsWith("relation:") ? "relations" : "entities";
  const item = project.document[collection][id]!;
  return { ...project, document: { ...project.document, revision: 1, [collection]: {
    ...project.document[collection], [id]: { ...item, attributes: { ...item.attributes, [field]: { kind: "text", value } } },
  } } };
};

// I.Export, I.RoundTrip, I.Prefix, F.bpmn.FlowElement.name, F.bpmn.TextAnnotation.text
it("returns identical UTF-8 bytes for an untouched and detached project", async () => {
  const { project } = detachBpmnSource(await readProject(source));
  const result = await writeBpmn(project, { source });
  expect(Buffer.from(result.xml)).toEqual(Buffer.from(source));
  expect(result.encodingChanged).toBeUndefined();
});

const value = `A & < > " ' é 🌱\n\r\tB`;
const escaped = "A &amp; &lt; &gt; &quot; &apos; é 🌱&#10;&#13;&#9;B";
it.each([
  ["entity:t", "name", "name = 'Draft'", "name = '" + escaped + "'"],
  ["entity:u", "name", "id='u' />", 'id=\'u\' name="' + escaped + '" />'],
  ["entity:n", "text", "<!-- keep -->Draft", "<!-- keep -->" + escaped],
])("changes just the requested text of %s and preserves the other bytes", async (id, field, before, after) => {
  const project = rename(await readProject(source), id, value, field);
  const result = await writeBpmn(project);
  expect(result.xml).toBe(source.replace(before, after));
  expect((await readProject(result.xml)).document.entities[id]?.attributes[field]).toEqual({ kind: "text", value });
});

it("updates just the encoding value and reports the conversion", async () => {
  const legacy = source.replace("UTF-8", "windows-1252");
  const result = await writeBpmn(await readProject(legacy));
  expect(result).toEqual({ xml: source, encodingChanged: { from: "windows-1252", to: "UTF-8" } });
});

it("retains CDATA and comments when renaming an annotation", async () => {
  const xml = source.replace("<!-- keep -->Draft", "<!-- keep --><![CDATA[Draft]]>");
  const result = await writeBpmn(rename(await readProject(xml), "entity:n", "A < B ]]>", "text"));
  expect(result.xml).toBe(xml.replace("CDATA[Draft]]>", "CDATA[A < B ]]]]><![CDATA[>]]>"));
});

it("retains a nested extension when renaming the direct text of an annotation", async () => {
  const xml = source.replace("<!-- keep -->Draft", '<!-- keep --><ext:item xmlns:ext="urn:example">Note</ext:item>Draft');
  const result = await writeBpmn(rename(await readProject(xml), "entity:n", "Review", "text"));
  expect(result.xml).toBe(xml.replace("item>Draft", "item>Review"));
});

it("preserves the spelling of a named connector's attribute", async () => {
  const link = "<b:sequenceFlow id='f' sourceRef='t' targetRef='u' name='Draft'/>";
  const xml = source.replace("</b:process>", link + "</b:process>");
  const result = await writeBpmn(rename(await readProject(xml), "relation:f", "Review"));
  expect(result.xml).toBe(xml.replace(link, link.replace("Draft", "Review")));
});

it.each([["en", "Cannot save"], ["fr-CA", "Impossible d’enregistrer"]])(
  "refuses an unrepresentable edit and identifies the item in %s",
  async (locale, message) => {
    const project = await readProject(source);
    await expect(writeBpmn(rename(project, "entity:t", "Review", "custom"), { locale }))
      .rejects.toThrow(new RegExp(message + ".*entity:t.*custom"));
  },
);

interface ModdleElement {
  set(property: string, value: string): void;
}
interface Moddle {
  fromXML(xml: string): Promise<{ rootElement: ModdleElement; elementsById: Record<string, ModdleElement> }>;
  toXML(element: ModdleElement): Promise<{ xml: string }>;
}
const kit = process.env.BPMN_CONFORMITY_DIR;
const oracle = process.env.BPMN_MODDLE_ENTRY;

// BPMN Model Interchange Working Group reference files, CC BY 3.0 Unported.
it.skipIf(!kit)("preserves every readable kit file and independently verifies one rename per file", async () => {
  if (!oracle) throw new Error("Set BPMN_MODDLE_ENTRY to the local bpmn-moddle entry file.");
  const { BpmnModdle } = await import(pathToFileURL(oracle).href) as { BpmnModdle: new () => Moddle };
  const moddle = new BpmnModdle();
  for (const directory of ["miwg/reference", "synthetic"]) {
    const folder = join(kit!, directory);
    const files = readdirSync(folder).filter(name => name.endsWith(".bpmn")).sort();
    let checked = 0, converted = 0;
    for (const filename of files) {
      const xml = readFileSync(join(folder, filename), "utf8");
      const file = await readBpmn(xml).catch((error: unknown) => {
        if (filename === "case.badMetric.bpmn" && error instanceof Error && error.message === "Invalid DI x") return undefined;
        throw error;
      });
      if (!file) continue;
      const project = await createBpmnProject(file);
      const normalised = xml.replace(/^(\uFEFF?<\?xml[^?]+encoding\s*=\s*)(["'])([^"']+)\2/iu,
        (match, start: string, quote: string, encoding: string) => {
          if (encoding.toLowerCase() === "utf-8") return match;
          converted++;
          return start + quote + "UTF-8" + quote;
        });
      expect((await writeBpmn(project)).xml, filename).toBe(normalised);
      // This probe puts an extension element inside a scalar text body.
      // Moddle cannot parse that body. Compare the same markup as text in
      // both oracle inputs and assert that its original bytes survive below.
      const oracleXml = (input: string) => filename === "field.bpmn.Text.any.0.bpmn"
        ? input.replace(/<probe:custom>[^<]*<\/probe:custom>/u,
          markup => markup.replaceAll("<", "&lt;").replaceAll(">", "&gt;"))
        : input;
      const before = await moddle.fromXML(oracleXml(xml));
      const node = file.elements.find(element =>
        element.attributes.id && Object.hasOwn(element.attributes, "name") &&
        project.document.entities["entity:" + element.attributes.id]?.attributes.name?.kind === "text" &&
        before.elementsById[element.attributes.id]) ??
        file.elements.find(element => /(?:^|:)(?:process|choreography|collaboration)$/u.test(element.name) &&
          element.attributes.id && before.elementsById[element.attributes.id] &&
          project.document.entities["entity:" + element.attributes.id]) ??
        file.elements[0];
      expect(node, filename).toBeDefined();
      const id = node!.attributes.id!;
      expect(before.elementsById[id], filename).toBeDefined();
      const changed = await writeBpmn(rename(project, "entity:" + id, "Review example"));
      const tag = /^(?:[^"'<>]|"[^"]*"|'[^']*')*>/u.exec(xml.slice(node!.start + 1))![0];
      const expectedTag = Object.hasOwn(node!.attributes, "name")
        ? tag.replace(/(\sname\s*=\s*)(?:"[^"]*"|'[^']*')/u, (match, prefix: string) =>
          prefix + match[prefix.length] + "Review example" + match[prefix.length])
        : tag.replace(/(\s*\/?>)$/u, ' name="Review example"$1');
      const declarationDelta = normalised.length - xml.length;
      expect(changed.xml, filename).toBe(normalised.slice(0, node!.start + 1 + declarationDelta) +
        expectedTag + normalised.slice(node!.start + 1 + tag.length + declarationDelta));
      before.elementsById[id]!.set("name", "Review example");
      const after = await moddle.fromXML(oracleXml(changed.xml));
      expect((await moddle.toXML(after.rootElement)).xml, filename).toBe((await moddle.toXML(before.rootElement)).xml);
      checked++;
    }
    expect(checked).toBe(directory.startsWith("miwg") ? 22 : 1066);
    console.info(`${directory}: ${checked} unchanged projects and independent rename checks, ${converted} encoding conversions`);
  }
}, 500_000);

it("writes an annotation's first text and clears both annotation text and the task name", async () => {
  const xml = '<definitions><process id="p"><task id="t" name="Review"/><textAnnotation id="a"/></process></definitions>';
  const original = await createBpmnProject(await readBpmn(xml));
  const annotation = original.document.entities["entity:a"]!;
  const withText = { ...original, document: { ...original.document, entities: {
    ...original.document.entities, [annotation.id]: { ...annotation, attributes: { text: { kind: "text" as const, value: "Check & confirm" } } },
  } } };
  const result = await writeBpmn(withText);
  expect(result.xml).toBe(xml.replace('<textAnnotation id="a"/>', '<textAnnotation id="a"><text>Check &amp; confirm</text></textAnnotation>'));
  const reopened = await createBpmnProject(await readBpmn(result.xml));
  const renamed = { ...reopened, document: { ...reopened.document, entities: {
    ...reopened.document.entities, "entity:a": { ...reopened.document.entities["entity:a"]!, attributes: {} },
    "entity:t": { ...reopened.document.entities["entity:t"]!, attributes: { name: { kind: "text" as const, value: "" } } },
  } } };
  expect((await writeBpmn(renamed)).xml).toBe(
    '<definitions><process id="p"><task id="t"/><textAnnotation id="a"></textAnnotation></process></definitions>');
});

it("refuses the source at reading when attributes lack a separator", async () => {
  await expect(readBpmn('<definitions><process id="p"name="Review"/></definitions>')).rejects.toThrow("Invalid XML attributes");
});
