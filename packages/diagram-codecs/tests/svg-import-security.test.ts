/**
 * Namespace-aware import security tests (`CE-22`, DESIGN r7 §4.6 item 3 and 4,
 * §4.5 item 4): an untrusted presentation file is resolved lexically to
 * `(namespaceURI, localName)` before anything else looks at it, and a file that
 * carries markup the closed presentation allowlist does not name is refused
 * deterministically instead of being half-read.
 */
import { describe, expect, it } from "vitest";

import {
  assertOfficeSvgImportable,
  classifyImportFormat,
  IMPORT_XML_LIMITS,
  OfficeImportRefusal,
  parsePresentationXml,
  refuseImport,
} from "../src/svg-import-security.js";

const SVG = 'xmlns="http://www.w3.org/2000/svg"';

/** Assert a refusal by code, and that the message names the offending name. */
function refused(source: string, code: string, mention?: string): OfficeImportRefusal {
  let caught: unknown;
  try {
    assertOfficeSvgImportable(source);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(OfficeImportRefusal);
  const refusal = caught as OfficeImportRefusal;
  expect(refusal.code).toBe(code);
  if (mention !== undefined) expect(refusal.message).toContain(mention);
  return refusal;
}

describe("presentation XML namespace policy", () => {
  it("resolves the prefix declared on the root to the SVG namespace", () => {
    const root = parsePresentationXml('<svg:svg xmlns:svg="http://www.w3.org/2000/svg"><svg:g/></svg:svg>');
    expect(root.qname).toBe("svg:svg");
    expect(root.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(root.localName).toBe("svg");
  });

  it("accepts our own export and the Inkscape/ODF aliases LibreOffice writes", () => {
    expect(() =>
      assertOfficeSvgImportable(
        `<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd">` +
          '<sodipodi:namedview pagecolor="#fff"/><g><rect width="10" height="10"/>' +
          '<a xlink:href="#legende"><text>lien</text></a></g></svg>',
      ),
    ).not.toThrow();
  });

  it("refuses a prefixed script even when the prefix is redefined on the element", () => {
    refused(
      `<svg ${SVG}><g><x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script></g></svg>`,
      "import-xml-executable-element",
      "script",
    );
  });

  it("refuses a foreignObject reached through a prefix alias", () => {
    refused(
      `<svg ${SVG}><svg:foreignObject xmlns:svg="http://www.w3.org/2000/svg"><div>x</div></svg:foreignObject></svg>`,
      "import-xml-executable-element",
      "foreignObject",
    );
  });

  it("refuses a default namespace switch to XHTML", () => {
    refused(
      `<svg ${SVG}><g xmlns="http://www.w3.org/1999/xhtml"><p>bonjour</p></g></svg>`,
      "import-xml-namespace-forbidden",
      "http://www.w3.org/1999/xhtml",
    );
  });

  it("refuses an unknown vendor namespace outside the presentation allowlist", () => {
    refused(`<svg ${SVG}><acme:card xmlns:acme="http://acme.test/ns">x</acme:card></svg>`, "import-xml-namespace-forbidden", "acme");
  });

  it("refuses an undeclared prefix", () => {
    refused(`<svg ${SVG}><wrap:g>a</wrap:g></svg>`, "xmlns-prefix-undeclared", "wrap");
  });

  it("refuses an event handler attribute in any namespace", () => {
    refused(`<svg ${SVG}><g ns1:onclick="alert(1)" xmlns:ns1="http://acme.test/ns"/></svg>`, "import-xml-executable-attribute", "onclick");
  });

  it("refuses event handlers hidden after a quoted '>' in a prior attribute", () => {
    refused(`<svg ${SVG}><g data-note="a>b" onclick="alert(1)"/></svg>`, "import-xml-executable-attribute", "onclick");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><g data-note="a>b"/></svg>`)).not.toThrow();
  });

  it("refuses blocked elements regardless of ASCII casing", () => {
    refused(`<svg ${SVG}><SCRIPT>alert(1)</SCRIPT></svg>`, "import-xml-executable-element", "SCRIPT");
    refused(`<svg ${SVG}><ForeignObject><div/></ForeignObject></svg>`, "import-xml-executable-element", "ForeignObject");
  });
});

describe("active references", () => {
  it("refuses a javascript: href carried by a prefixed xlink attribute", () => {
    refused(
      `<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink"><a ns1:href="javascript:alert(1)" xmlns:ns1="http://www.w3.org/1999/xlink">x</a></svg>`,
      "import-external-reference-forbidden",
      "javascript:",
    );
  });

  it("refuses vbscript:, uppercase HREF, formaction, and <style> external urls/@import", () => {
    refused(`<svg ${SVG}><a HREF="vbscript:msgbox(1)">x</a></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g formaction="https://evil.test/submit"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>@import "https://evil.test/x.css";</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>rect { fill: url(https://evil.test/x.svg#p); }</style></svg>`, "import-external-reference-forbidden");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><style>rect { fill: url(#grad); }</style></svg>`)).not.toThrow();
  });

  it("refuses an external image rather than fetching it", () => {
    refused(`<svg ${SVG}><image href="https://evil.test/a.png" width="1" height="1"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><image href="//evil.test/a.png" width="1" height="1"/></svg>`, "import-external-reference-forbidden");
  });

  it("refuses a CSS url() and a data:text/html payload", () => {
    refused(`<svg ${SVG}><g style="fill:url(https://evil.test/x.svg#p)"><rect/></g></svg>`, "import-external-reference-forbidden", "url(");
    refused(`<svg ${SVG}><a href="data:text/html;base64,PHNjcmlwdD4=">x</a></svg>`, "import-external-reference-forbidden", "data:text/html");
  });

  it("refuses the data:image/svg+xml nesting vector but keeps data:image/png", () => {
    refused(`<svg ${SVG}><image href="data:image/svg+xml;base64,PHN2Zy8+" width="1" height="1"/></svg>`, "import-external-reference-forbidden");
    expect(() =>
      assertOfficeSvgImportable(
        `<svg ${SVG}><image href="data:image/png;base64,iVBORw0KGgo=" width="1" height="1"/></svg>`,
      ),
    ).not.toThrow();
  });
});

describe("O(N) framing guards", () => {
  it("refuses a document past the depth cap and accepts one at the cap", () => {
    const nested = (depth: number): string => `<svg ${SVG}>${"<g>".repeat(depth)}${"</g>".repeat(depth)}</svg>`;
    refused(nested(IMPORT_XML_LIMITS.maxDepth + 1), "import-xml-too-deep");
    expect(() => assertOfficeSvgImportable(nested(IMPORT_XML_LIMITS.maxDepth - 1))).not.toThrow();
  });

  it("refuses a document past the element or attribute cap", () => {
    refused(`<svg ${SVG}>${"<rect/>".repeat(IMPORT_XML_LIMITS.maxElements + 1)}</svg>`, "import-xml-too-many-elements");
    const attrs = Array.from({ length: IMPORT_XML_LIMITS.maxAttributes + 1 }, (_all, index) => `a${index}="1"`).join(" ");
    refused(`<svg ${SVG}><rect ${attrs}/></svg>`, "import-xml-too-many-attributes");
  });

  it("refuses a document past the byte cap before it scans it", () => {
    refused(`<svg ${SVG}>${" ".repeat(IMPORT_XML_LIMITS.maxBytes + 1)}</svg>`, "import-xml-too-large");
  });

  it("refuses an entity declaration and an external DTD, while allowing the standard W3C SVG 1.1 PUBLIC doctype", () => {
    refused(
      '<!DOCTYPE svg [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]><svg xmlns="http://www.w3.org/2000/svg"/>',
      "import-xml-entity-forbidden",
      "ENTITY",
    );
    refused(
      '<!DOCTYPE svg SYSTEM "http://evil.test/svg.dtd"><svg xmlns="http://www.w3.org/2000/svg"/>',
      "import-xml-entity-forbidden",
      "SYSTEM",
    );
    refused(
      '<!DOCTYPE svg PUBLIC "-//Evil//DTD SVG//EN" "http://evil.test/svg.dtd"><svg xmlns="http://www.w3.org/2000/svg"/>',
      "import-xml-entity-forbidden",
      "PUBLIC",
    );
    expect(() =>
      assertOfficeSvgImportable(
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg"/>',
      ),
    ).not.toThrow();
  });

  it("refuses an attribute exceeding the text byte cap and keeps CDATA un-decoded", () => {
    const big = "a".repeat(IMPORT_XML_LIMITS.maxTextBytes + 1);
    refused(`<svg ${SVG}><g data-big="${big}"/></svg>`, "import-xml-too-much-text");
    const doc = parsePresentationXml(`<svg ${SVG}><desc><![CDATA[&lt;script&gt;]]></desc></svg>`);
    expect(doc.children[0]!.text).toBe("&lt;script&gt;");
  });

  it("refuses out-of-range numeric character references and NUL bytes cleanly", () => {
    refused(`<svg ${SVG}><text>&#99999999;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>&#x110000;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>&#0;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}>\u0000</svg>`, "import-xml-syntax");
  });

  it("refuses a duplicate element id, xml:id, and a duplicate data-engram-id", () => {
    refused(`<svg ${SVG}><g id="engram-a"/><g id="engram-a"/></svg>`, "import-duplicate-id", "engram-a");
    refused(`<svg ${SVG}><g xml:id="engram-a"/><g xml:id="engram-a"/></svg>`, "import-duplicate-id", "engram-a");
    refused(`<svg ${SVG}><g data-engram-id="occurrence:e.parser"/><g data-engram-id="occurrence:e.parser"/></svg>`, "import-duplicate-id");
  });
});

describe("untrusted <metadata> manifest", () => {
  const withMetadata = (json: string): string => `<svg ${SVG}><metadata id="sentropic-engram">${json}</metadata></svg>`;

  it("accepts the manifest our own export writes", () => {
    expect(() =>
      assertOfficeSvgImportable(
        withMetadata('{"schema":"sentropic.diagram-vector/1","documentDigest":"a","revision":3,' +
          '"elements":[{"id":"engram-a","kind":"card","bbox":{"x":1,"y":2,"width":3,"height":4}}]}'),
      ),
    ).not.toThrow();
  });

  it("refuses a prototype key wherever it sits in the manifest", () => {
    refused(withMetadata('{"__proto__":{"polluted":true}}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"constructor":"x"}}]}'), "import-metadata-invalid");
  });

  it("refuses a non-finite or out-of-range coordinate instead of trusting it", () => {
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"x":1e9,"y":0,"width":1,"height":1}}]}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"x":0,"y":0,"width":1,"height":1e7}}]}'), "import-metadata-invalid");
  });

  it("refuses a manifest that is not JSON at all", () => {
    refused(withMetadata("{not json"), "import-metadata-invalid");
    refused(withMetadata("not-json"), "import-metadata-invalid");
  });
});

describe("import format gate", () => {
  it("refuses .emf and .wmf as export-only rather than reading them", () => {
    expect(classifyImportFormat("plan.emf")).toEqual({ kind: "refused", code: "emf-is-export-only" });
    expect(classifyImportFormat("Plan.WMF")).toEqual({ kind: "refused", code: "emf-is-export-only" });
  });

  it("names the format of the files a presentation importer does read", () => {
    expect(classifyImportFormat("plan.svg")).toEqual({ kind: "svg" });
    expect(classifyImportFormat("plan.odg")).toEqual({ kind: "archive" });
    expect(classifyImportFormat("plan.pptx")).toEqual({ kind: "archive" });
  });

  it("refuses any other extension or extensionless name with unsupported-import-format", () => {
    expect(classifyImportFormat("plan.pdf")).toEqual({ kind: "refused", code: "unsupported-import-format" });
    expect(classifyImportFormat("plan")).toEqual({ kind: "refused", code: "unsupported-import-format" });
    expect(classifyImportFormat("svg")).toEqual({ kind: "refused", code: "unsupported-import-format" });
  });

  it("builds one refusal with its code in the message", () => {
    const refusal = refuseImport("emf-is-export-only", "plan.emf");
    expect(refusal).toBeInstanceOf(OfficeImportRefusal);
    expect(refusal.message).toContain("emf-is-export-only");
    expect(refusal.message).toContain("plan.emf");
  });
});
