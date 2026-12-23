/**
 * Namespace-aware import security tests (`CE-22`, DESIGN r7 §4.6 item 3 and 4,
 * §4.5 item 4): an untrusted presentation file is resolved lexically to
 * `(namespaceURI, localName)` before anything else looks at it, and a file that
 * carries markup the closed presentation allowlist does not name is refused
 * deterministically instead of being half-read.
 */
import { describe, expect, it, vi } from "vitest";

import {
  assertOfficeSvgImportable,
  classifyImportFormat,
  IMPORT_XML_LIMITS,
  OfficeImportRefusal,
  parseEngramManifest,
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

  it("accepts our own export, LibreOffice/Inkscape data attributes, and non-SVG elements only inside <metadata>", () => {
    expect(() =>
      assertOfficeSvgImportable(
        `<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:ooo="http://xml.openoffice.org/svg/export" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">` +
          '<metadata><rdf:RDF><cc:Work rdf:about=""><dc:title>Schema</dc:title></cc:Work></rdf:RDF></metadata>' +
          '<g ooo:slide="page1" inkscape:label="layer1" sodipodi:insensitive="true"><rect width="10" height="10"/>' +
          '<a xlink:href="#legende"><text>lien</text></a></g></svg>',
      ),
    ).not.toThrow();
    refused(
      `<svg ${SVG} xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd"><sodipodi:namedview pagecolor="#fff"/></svg>`,
      "import-xml-namespace-forbidden",
    );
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

  it("refuses blocked elements regardless of ASCII casing and animation sinks", () => {
    refused(`<svg ${SVG}><SCRIPT>alert(1)</SCRIPT></svg>`, "import-xml-executable-element", "SCRIPT");
    refused(`<svg ${SVG}><ForeignObject><div/></ForeignObject></svg>`, "import-xml-executable-element", "ForeignObject");
    refused(`<svg ${SVG}><rect><animate attributeName="x" to="10"/></rect></svg>`, "import-xml-executable-element", "animate");
    refused(`<svg ${SVG}><rect><animateTransform attributeName="transform"/></rect></svg>`, "import-xml-executable-element", "animateTransform");
    refused(`<svg ${SVG}><rect><set attributeName="href" to="x"/></rect></svg>`, "import-xml-executable-element", "set");
  });

  it("refuses valid Unicode XML prefixes resolving to blocked elements and unknown namespaced attributes", () => {
    refused(`<svg ${SVG} xmlns:é="http://www.w3.org/2000/svg"><é:script>alert(1)</é:script></svg>`, "import-xml-executable-element", "script");
    refused(`<svg ${SVG} xmlns:xé="http://www.w3.org/2000/svg"><xé:script>alert(1)</xé:script></svg>`, "import-xml-executable-element", "script");
    refused(`<svg ${SVG}><g xhtml:href="https://evil.test" xmlns:xhtml="http://www.w3.org/1999/xhtml"/></svg>`, "import-xml-namespace-forbidden");
    refused(`<svg ${SVG}><g acme:foo="bar" xmlns:acme="http://acme.test/ns"/></svg>`, "import-xml-namespace-forbidden");
  });

  it("refuses comment/CDATA/PI masking and xml-stylesheet PI in document order", () => {
    refused(`<svg ${SVG}><desc><![CDATA[<!--]]></desc><script>alert(1)</script><desc><![CDATA[-->]]></desc></svg>`, "import-xml-executable-element", "script");
    refused(`<svg ${SVG}><?pi <!-- ?><script>alert(1)</script><?pi --> ?></svg>`, "import-xml-syntax");
    refused(`<?xml-stylesheet href="https://evil.test/x.xsl" type="text/xsl"?><svg ${SVG}/>`, "import-external-reference-forbidden");
  });

  it("refuses unquoted/duplicate attributes, unclosed constructs, and multiple root elements", () => {
    refused(`<svg ${SVG}><g onclick=alert(1)/></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><a href="javascript:alert(1)" href="#ok">x</a></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG} xmlns:a="http://www.w3.org/1999/xlink" xmlns:b="http://www.w3.org/1999/xlink"><a a:href="javascript:alert(1)" b:href="#ok">x</a></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><!-- unclosed`, "import-xml-syntax");
    refused(`<svg ${SVG}><desc><![CDATA[unclosed`, "import-xml-syntax");
    refused(`<svg ${SVG}><g>`, "import-xml-syntax");
    refused(`<svg ${SVG}/><svg ${SVG}><style>@import "https://evil.test/x.css";</style></svg>`, "import-xml-syntax");
  });

  it("refuses XML 1.0 §2.5 invalid comments including '--' and HTML5 abrupt/bang closures", () => {
    refused(`<svg ${SVG}><!---><script>alert(1)</script>--></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!-- --!><script>alert(1)</script>--></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!--><script>alert(1)</script>--></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!-- bad -- comment --></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!-- bad ---></svg>`, "import-xml-syntax");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><!-- ok --><!----></svg>`)).not.toThrow();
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

  it("refuses CSS escapes and comments hiding url(), @import, expression, behavior, plus xml:base and ping", () => {
    refused(`<svg ${SVG}><g style="fill:\\75rl(https://evil.test/x.svg#p)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="fill:\\000075 rl(https://evil.test/x.svg#p)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>@\\69mport "https://evil.test/x.css";</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>rect { fill: ur/*c*/l(https://evil.test/x.svg); }</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="width:\\65xpression(alert(1))"/></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><style>rect { be\\68 avior: url(#x); }</style></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><style>rect { be\\000068avior: url(#x); }</style></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><g xml:base="https://evil.test/"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><a href="#ok" ping="https://evil.test/track">x</a></svg>`, "import-external-reference-forbidden");
  });

  it("refuses CSS /* inside strings from masking url(), expression(), -moz-binding, image-set(), and <style> child elements", () => {
    refused(`<svg ${SVG}><g style="--a:'/*';fill:url(https://evil.test/x.svg#p);width:expression(alert(1))"/></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><g style="--a:'/*';fill:url(https://evil.test/x.svg#p)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="--a:'\\'/*';fill:url(https://evil.test/x.svg#p)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>:root{--a:"/*"} rect{fill:url(https://evil.test/x.svg#p)}</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><rect cursor="url('#a/*'), url(https://evil.test/x.cur), url('#*/'), auto"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><rect cursor="url('#a\\'/*'), url(https://evil.test/x.cur), url('#*/'), auto"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="background-image:image-set('https://evil.test/a.png' 1x)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>rect { fill: -webkit-image-set("https://evil.test/a.png" 1x); }</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style><tspan>@import "https://evil.test/x.css";</tspan></style></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><g style="-moz-binding:url(#x)"/></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><style>rect { -moz-\\62 inding: url(#x); }</style></svg>`, "import-xml-executable-attribute");
  });

  it("applies CSS guards to presentation attributes accepting url(), while keeping #fragments", () => {
    for (const attr of ["fill", "stroke", "cursor", "filter", "clip-path", "mask", "marker-start", "marker-mid", "marker-end", "marker"]) {
      refused(`<svg ${SVG}><path ${attr}="url(https://evil.test/x.svg#p)"/></svg>`, "import-external-reference-forbidden");
      refused(`<svg ${SVG}><path ${attr}="expression(alert(1))"/></svg>`, "import-xml-executable-attribute");
      expect(() => assertOfficeSvgImportable(`<svg ${SVG}><path ${attr}="url(#ok)"/></svg>`)).not.toThrow();
    }
  });
});

/**
 * Median CPU time (ms) of `runs` synchronous calls. CPU time excludes the time
 * spent waiting for a core, which dominates wall-clock on a loaded runner; the
 * median drops the cold JIT run and isolated GC spikes.
 */
function medianCpuMs(run: () => void, runs = 5): number {
  const samples = Array.from({ length: runs }, () => {
    const start = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1000;
  }).sort((a, b) => a - b);
  return samples[Math.floor(runs / 2)]!;
}

/** Number of `new Map(existingMap)` copies made while `run` executes. */
function countMapCopies(run: () => void): number {
  const NativeMap = Map;
  let copies = 0;
  vi.stubGlobal("Map", class<K, V> extends NativeMap<K, V> {
    constructor(entries?: Iterable<readonly [K, V]> | null) {
      super(entries);
      if (entries instanceof NativeMap) copies += 1;
    }
  });
  try {
    run();
  } finally {
    vi.unstubAllGlobals();
  }
  return copies;
}

describe("O(N) framing guards", () => {
  it("refuses a document past the depth cap (including self-closing tags) and accepts one at the cap", () => {
    const nested = (depth: number): string => `<svg ${SVG}>${"<g>".repeat(depth)}${"</g>".repeat(depth)}</svg>`;
    refused(nested(IMPORT_XML_LIMITS.maxDepth + 1), "import-xml-too-deep");
    refused(`<svg ${SVG}>${"<g>".repeat(IMPORT_XML_LIMITS.maxDepth - 1)}<rect/>${"</g>".repeat(IMPORT_XML_LIMITS.maxDepth - 1)}</svg>`, "import-xml-too-deep");
    expect(() => assertOfficeSvgImportable(nested(IMPORT_XML_LIMITS.maxDepth - 1))).not.toThrow();
    expect(() =>
      assertOfficeSvgImportable(`<svg ${SVG}>${"<g>".repeat(IMPORT_XML_LIMITS.maxDepth - 2)}<rect/>${"</g>".repeat(IMPORT_XML_LIMITS.maxDepth - 2)}</svg>`),
    ).not.toThrow();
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
    refused(
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [<!ENTITY lol "lol">]><svg xmlns="http://www.w3.org/2000/svg"/>',
      "import-xml-entity-forbidden",
    );
    refused(
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" []><svg xmlns="http://www.w3.org/2000/svg"/>',
      "import-xml-entity-forbidden",
    );
    refused(`<!DOCTYPE svg [ %pe; ]><svg ${SVG}/>`, "import-xml-entity-forbidden");
    refused(`<!DOCTYPE svg [><script>alert(1)</script><desc>]</desc><svg ${SVG}/>`, "import-xml-entity-forbidden");
  });

  it("refuses 100 KB of unclosed opening tag in under 50 ms without ReDoS", () => {
    const payload = `<svg ${SVG}><g ${"a".repeat(100 * 1024)}`;
    const t0 = performance.now();
    refused(payload, "import-xml-syntax");
    expect(performance.now() - t0).toBeLessThan(50);
  });

  it("refuses an attribute or element text exceeding the text byte cap and keeps CDATA un-decoded", () => {
    const big = "a".repeat(IMPORT_XML_LIMITS.maxTextBytes + 1);
    refused(`<svg ${SVG}><g data-big="${big}"/></svg>`, "import-xml-too-much-text");
    refused(`<svg ${SVG}><desc>${big}</desc></svg>`, "import-xml-too-much-text");
    const doc = parsePresentationXml(`<svg ${SVG}><desc><![CDATA[&lt;script&gt;]]></desc></svg>`);
    expect(doc.children[0]!.text).toBe("&lt;script&gt;");
  });

  it("refuses out-of-range numeric character references, invalid raw XML 1.0 chars, and non-XML whitespace outside root", () => {
    refused(`<svg ${SVG}><text>&#99999999;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>&#x110000;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>&#0;</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}>\u0000</svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\u0001</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\u000b</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\u001f</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\ufffe</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\uffff</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\ud800</text></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><text>\udc00</text></svg>`, "import-xml-syntax");
    refused(`\u00a0<svg ${SVG}/>`, "import-xml-syntax");
    refused(`<svg ${SVG}/>\u00a0`, "import-xml-syntax");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}>\t\n\r<text>\ud83d\ude00</text></svg>`)).not.toThrow();
  });

  it.each(["__proto__", "constructor", "toString", "valueOf"])(
    "refuses Object.prototype property %s as an undeclared XML entity",
    (name) => {
      refused(`<svg ${SVG}><text>&${name};</text></svg>`, "import-xml-syntax", `&${name};`);
      refused(`<svg ${SVG}><g data-label="&${name};"/></svg>`, "import-xml-syntax", `&${name};`);
    },
  );

  it("refuses a duplicate element id, xml:id, and a duplicate data-engram-id with XML 1.0 §3.3.3 normalization", () => {
    refused(`<svg ${SVG}><g id="engram-a"/><g id="engram-a"/></svg>`, "import-duplicate-id", "engram-a");
    refused(`<svg ${SVG}><g xml:id="engram-a"/><g xml:id="engram-a"/></svg>`, "import-duplicate-id", "engram-a");
    refused(`<svg ${SVG}><g data-engram-id="occurrence:e.parser"/><g data-engram-id="occurrence:e.parser"/></svg>`, "import-duplicate-id");
    refused(`<svg ${SVG}><g id="a b"/><g id="a\nb"/></svg>`, "import-duplicate-id", "a b");
    refused(`<svg ${SVG}><g id="a b"/><g id="a\tb"/></svg>`, "import-duplicate-id", "a b");
    refused(`<svg ${SVG}><g id="a"/><g xml:id=" a "/></svg>`, "import-duplicate-id", "a");
    refused(`<svg ${SVG}><g xml:id="a  b"/><g id="a b"/></svg>`, "import-duplicate-id", "a b");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><g id="a" xml:id="a"/></svg>`)).not.toThrow();
  });

  it("refuses r3 CSS url-token/comment confusion and enforces closed CSS rules", () => {
    refused(`<svg ${SVG}><rect cursor="url(#a/*), url(https://evil.test/x.cur), url(#*/), auto"/></svg>`, "import-external-reference-forbidden");
    refused(
      `<svg ${SVG}><rect style="cursor:url(#a/*),auto;fill:url(https://evil.test/x.svg#p);width:expression(alert(1));mask:url(#*/)"/></svg>`,
      "import-xml-executable-attribute",
    );
    refused(
      `<svg ${SVG}><style>a{fill:url(#a/*)}rect{fill:url(https://evil.test/x.svg#p);background:image-set("https://evil.test/a.png" 1x)}b{fill:url(#*/)}</style></svg>`,
      "import-external-reference-forbidden",
    );
    refused(`<svg ${SVG}><g style="background:red/*c*/image-set('https://evil.test/a.png' 1x)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="width:1px/*c*/expression(alert(1))"/></svg>`, "import-xml-executable-attribute");
    refused(`<svg ${SVG}><g style="fill:url(#a )"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="fill:url(#1bad)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="fill:url('#a' extra)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="content:'@import'"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="background:javascript:alert(1)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g style="fill:foo\\\\bar"/></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><g style="fill:foo\\"/></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><g style="fill:/*c*/#fff"/></svg>`, "import-external-reference-forbidden");
    expect(() =>
      assertOfficeSvgImportable(`<svg ${SVG}><style>rect{fill:url('#Grad_1.2:3-4');stroke:url("#Grad_2")}</style></svg>`),
    ).not.toThrow();
  });

  it("refuses r3 XML-vs-HTML5 desync PIs, comments with '<'/'>', and <desc>/<title> sub-elements", () => {
    refused(`<svg ${SVG}><?pi ><script>alert(1)</script>?></svg>`, "import-xml-syntax");
    refused(`<?pi ><script>alert(1)</script>?><svg ${SVG}/>`, "import-xml-syntax");
    refused(`<?xml ><script>alert(1)</script>?><svg ${SVG}/>`, "import-xml-syntax");
    refused(`<?xml version="1.0"?><?xml version="1.0"?><svg ${SVG}/>`, "import-xml-syntax");
    refused(` <?xml version="1.0"?><svg ${SVG}/>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!-- bad < comment --></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><!-- bad > comment --></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><desc><a><![CDATA[><script>alert(1)</script>]]></a></desc></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><desc><style><!--</style><script>alert(1)</script>--></style></desc></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><title><title><!--</title><script>alert(1)</script>--></title></title></svg>`, "import-xml-syntax");
  });

  it("refuses r4 UTF-16 case-fold index shift (23xİ) in guardCssUrls while keeping valid url(#grad) after İ", () => {
    const pad = "İ".repeat(23);
    refused(`<svg ${SVG}><g style="font-family:${pad};fill:url(https://evil.test/x.svg#ok)"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><style>.a{font-family:${pad}}rect{fill:url(https://evil.test/x.svg#ok)}</style></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><g data-label="${pad} url(https://evil.test/x.svg#ok)"/></svg>`, "import-external-reference-forbidden");
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><g style="font-family:İ;fill:url(#grad)"/></svg>`)).not.toThrow();
    expect(() => assertOfficeSvgImportable(`<svg ${SVG}><style>.a{font-family:İ}rect{fill:url(#grad)}</style></svg>`)).not.toThrow();
  });

  it("refuses r4 child elements inside <style> (text/CDATA only in document order)", () => {
    refused(`<svg ${SVG}><style>rect{fill:u<tspan>rl(https://evil.test/x.svg)</tspan>}</style></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><style><tspan>u</tspan>r<tspan>l(https://evil.test/x.svg)</tspan></style></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><style>rect{width:ex<tspan>pression</tspan>(alert(1))}</style></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><style>rect{background:im<tspan>age-set("https://evil.test/a.png" 1x)</tspan>}</style></svg>`, "import-xml-syntax");
    expect(() =>
      assertOfficeSvgImportable(`<svg ${SVG}><style>rect{fill:url(#a)}<![CDATA[circle{stroke:url(#b)}]]></style></svg>`),
    ).not.toThrow();
    refused(
      `<svg ${SVG}><style>rect{fill:url(#a)}<![CDATA[circle{stroke:url(https://evil.test/x.svg)}]]></style></svg>`,
      "import-external-reference-forbidden",
    );
  });

  it("refuses r4 uppercase <DESC>/<TITLE>/<STYLE>/<METADATA> bypasses case-insensitively", () => {
    refused(`<svg ${SVG}><DESC><a><![CDATA[><script>alert(1)</script>]]></a></DESC></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><TITLE><a><![CDATA[><script>alert(1)</script>]]></a></TITLE></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><STYLE><tspan>rect{}</tspan></STYLE></svg>`, "import-xml-syntax");
    refused(`<svg ${SVG}><STYLE>rect{fill:url(https://evil.test/x.svg)}</STYLE></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG}><METADATA id="sentropic-engram">{"__proto__":{"polluted":true}}</METADATA></svg>`, "import-metadata-invalid");
    expect(() =>
      assertOfficeSvgImportable(`<svg ${SVG}><METADATA><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></METADATA></svg>`),
    ).not.toThrow();
  });

  it("refuses r3 namespace masking, non-root default xmlns, non-SVG <style>, and non-fragment xlink:href", () => {
    refused(`<svg ${SVG}><style xmlns="http://www.w3.org/1999/xlink">@import "https://evil.test/x.css";</style></svg>`, "import-xml-namespace-forbidden");
    refused(
      `<svg ${SVG}><metadata xmlns="http://www.w3.org/1999/xlink" id="sentropic-engram">{"__proto__":{"polluted":true}}</metadata></svg>`,
      "import-xml-namespace-forbidden",
    );
    refused(`<svg ${SVG}><g xmlns="http://www.w3.org/2000/svg"/></svg>`, "import-xml-namespace-forbidden");
    refused(`<svg ${SVG}><metadata><x:style xmlns:x="http://xml.openoffice.org/svg/export">@import "https://evil.test/x.css";</x:style></metadata></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="data:image/png;base64,iVBORw0KGgo=" width="1" height="1"/></svg>`, "import-external-reference-forbidden");
    refused(`<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="#ok" xlink:actuate="onLoad">x</a></svg>`, "import-xml-namespace-forbidden");
  });

  it("handles 62 nested <g> with 64 xmlns:* declarations and 24,937 <rect/> in under 100 ms (copy-on-write scope)", () => {
    const xmlnsAttrs = Array.from({ length: 64 }, (_all, index) => `xmlns:ns${index}="urn:test:${index}"`).join(" ");
    const open = `<g ${xmlnsAttrs}>`.repeat(62);
    const close = "</g>".repeat(62);
    const rects = "<rect/>".repeat(24_937);
    const svg = `<svg ${SVG}>${open}${rects}${close}</svg>`;
    // The scope is copied once per element declaring xmlns (<svg> + 62 <g>),
    // never per <rect/>. This exact count is what pins copy-on-write: a copy per
    // element can stay under 100 ms on a fast machine.
    expect(countMapCopies(() => assertOfficeSvgImportable(svg))).toBe(63);
    expect(medianCpuMs(() => assertOfficeSvgImportable(svg))).toBeLessThan(100);
    expect(assertOfficeSvgImportable(svg).localName).toBe("svg");
  });

  it("imports a real LibreOffice SVG export fixture without false positives", () => {
    const libreOfficeSvg =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' +
      '<svg version="1.2" width="451.64mm" height="191.56mm" viewBox="0 0 45164 19156" preserveAspectRatio="xMidYMid" ' +
      'xmlns="http://www.w3.org/2000/svg" xmlns:ooo="http://xml.openoffice.org/svg/export" ' +
      'xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:presentation="http://sun.com/xmlns/staroffice/presentation" ' +
      'xmlns:smil="http://www.w3.org/2001/SMIL20/" xmlns:anim="urn:oasis:names:tc:opendocument:xmlns:animation:1.0" ' +
      'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xml:space="preserve">' +
      '<defs class="ClipPathGroup"><clipPath id="presentation_clip_path" clipPathUnits="userSpaceOnUse">' +
      '<rect x="0" y="0" width="45164" height="19156"/></clipPath></defs>' +
      '<defs class="TextShapeIndex"><g ooo:slide="id1" ooo:id-list="id3"/></defs>' +
      '<g id="id1" class="Slide" clip-path="url(#presentation_clip_path)">' +
      '<g id="id3"><rect class="BoundingBox" stroke="none" fill="none" x="0" y="0" width="45164" height="19156"/>' +
      '<text class="SVGTextShape"><tspan font-family="Arial, sans-serif" font-size="582px" style="white-space: pre">Project</tspan></text>' +
      "</g></g></svg>";
    const doc = assertOfficeSvgImportable(libreOfficeSvg);
    expect(doc.localName).toBe("svg");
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

  it("refuses a prototype key wherever it sits in the manifest, including schema arrays", () => {
    refused(withMetadata('{"__proto__":{"polluted":true}}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"constructor":"x"}}]}'), "import-metadata-invalid");
    refused(`<svg ${SVG}><metadata>[{"schema":"x","__proto__":{"polluted":true}}]</metadata></svg>`, "import-metadata-invalid");
  });

  it("refuses a non-finite, non-numeric, or out-of-range coordinate instead of trusting it", () => {
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"x":1e9,"y":0,"width":1,"height":1}}]}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"x":0,"y":0,"width":1,"height":1e7}}]}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":{"x":"bad","y":0,"width":1,"height":1}}]}'), "import-metadata-invalid");
    refused(withMetadata('{"elements":[{"id":"a","bbox":"not-a-box"}]}'), "import-metadata-invalid");
  });

  it("refuses a manifest that is not JSON at all, empty sentropic-engram metadata, or wrong element types", () => {
    refused(withMetadata("{not json"), "import-metadata-invalid");
    refused(withMetadata("not-json"), "import-metadata-invalid");
    refused(withMetadata(" "), "import-metadata-invalid");
    refused(withMetadata(""), "import-metadata-invalid");
    refused(withMetadata('{"schema":"x","elements":"bad"}'), "import-metadata-invalid");
    refused(withMetadata('{"schema":"x","elements":[{"id":"a"}]}'), "import-metadata-invalid");
  });

  it("refuses the 131,050-entry manifest array deterministically without overflowing the call stack", () => {
    const payload = `{"schema":"x","elements":[${Array(131_050).fill(0).join(",")}]}`;
    expect(Buffer.byteLength(payload, "utf8")).toBe(262_127);
    refused(withMetadata(payload), "import-metadata-invalid");
  });

  it("refuses manifest arrays and objects exceeding the declared entry cap", () => {
    const overArray = `{"schema":"x","extra":[${Array(IMPORT_XML_LIMITS.maxElements + 1).fill(0).join(",")}]}`;
    refused(withMetadata(overArray), "import-metadata-invalid");
    const overObject = `{${Array.from({ length: IMPORT_XML_LIMITS.maxElements + 1 }, (_all, i) => `"k${i}":0`).join(",")}}`;
    let caught: unknown;
    try {
      parseEngramManifest(overObject);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(OfficeImportRefusal);
    expect((caught as OfficeImportRefusal).code).toBe("import-metadata-invalid");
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
