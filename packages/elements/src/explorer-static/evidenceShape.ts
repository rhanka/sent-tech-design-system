import Ajv from "ajv/dist/2020.js";
import type { ResolvedCitation, SourceProvenance } from "@sentropic/design-system-citation-core";

export interface CitationOwner {
  view: string;
  kind: "entity" | "link" | "relationship";
  id: string;
}
export interface ExplorerEvidence {
  version: "1.0";
  sources: SourceProvenance[];
  citations: ResolvedCitation[];
  bindings: {
    owner: CitationOwner;
    section: "provenance" | "slideRefs" | "workbookRefs";
    index: number;
    citationIds: string[];
  }[];
}

// The frozen guards check selected invariants and normalize opens. They are
// intentionally not a closed wire schema. Bound display fields before joining.
const text = {type:"string",maxLength:16384,pattern:"^[^\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\ufffe\\uffff]*$"};
const id = {...text,minLength:1,maxLength:1024,pattern:"^[^\\p{Cc}\\ufffe\\uffff]+$"};
const nat = {type:"integer",minimum:0,maximum:Number.MAX_SAFE_INTEGER};
const page = {...nat,minimum:1};
const bool = {type:"boolean"};
const sha = {type:"string",pattern:"^[a-f0-9]{64}$"};
const choice = (values:string) => ({enum:values.split(" ")});
const nullable = (schema:object) => ({anyOf:[schema,{type:"null"}]});
const list = (items:object) => ({type:"array",items});
const closed = (required:string,properties:object) => ({
  type:"object",additionalProperties:false,required:required.split(" "),properties,
});
const bbox = {...list({type:"number"}),minItems:4,maxItems:4};
const quote = closed("exact",{exact:{...text,minLength:1},prefix:text,suffix:text,segments:list(text)});
const span = closed("start end projection",{start:nat,end:nat,
  projection:closed("name version artifactSha256",{name:id,version:id,artifactSha256:sha})});
const prose = {quote,span,section:text,paragraphId:text};
const anchor = {oneOf:[
  closed("kind",{kind:{const:"pdf"},page,bbox:{...bbox,items:{type:"number",minimum:0,maximum:1}},quote,span}),
  closed("kind",{kind:choice("markdown text"),...prose}),
  closed("kind",{kind:{const:"html"},...prose,jsonLd:closed("blockIndex start end",{blockIndex:nat,start:nat,end:nat})}),
  closed("kind",{kind:{const:"docx"},quote,part:text,paragraphId:text,paragraphOrdinal:nat}),
]};
const artifact = closed("artifactId role linkKind kind mediaType sha256 byteLength displayLabel available locator openHref",{
  artifactId:id,role:choice("original conversion"),linkKind:choice("file url"),
  kind:nullable(choice("pdf markdown text html docx")),mediaType:nullable(id),sha256:nullable(sha),
  byteLength:nullable(nat),displayLabel:{...text,minLength:1},available:bool,locator:nullable(text),
  carrier:choice("prep-json ocr-json frontmatter origin-json"),openHref:nullable(text),sourceUrl:text,capturedAt:text,
});
const source = closed("sourceId chain citedArtifactId displayArtifactId originalAvailable",{
  sourceId:id,chain:list(artifact),citedArtifactId:id,displayArtifactId:id,originalAvailable:bool,
});
const citation = closed("citationId locatorKey locator sourceId citedAnchor evidence",{
  citationId:id,locatorKey:text,sourceId:nullable(id),citedAnchor:nullable(anchor),displayAnchor:anchor,groupId:id,
  locator:closed("source_file",{source_file:{...text,minLength:1},page:{anyOf:[page,text]},section:text,paragraph_id:text,bbox}),
  evidence:closed("grounding",{
    grounding:choice("verbatim matched-terms metadata-only unverified"),
    groundingStatus:choice("exact normalized jsonld elided unverified missing-snapshot"),
    confidence:choice("EXTRACTED INFERRED"),
    matches:list(closed("matchedTerm matcher",{matchedTerm:text,
      matcher:choice("label alias surname reference-marker acronym content-word image-context")})),
  }),
});
const binding = closed("owner section index citationIds",{
  owner:closed("view kind id",{view:id,kind:choice("entity link relationship"),id}),
  section:choice("provenance slideRefs workbookRefs"),index:nat,citationIds:{...list(id),minItems:1,uniqueItems:true},
});

export const evidenceShape = new Ajv({ownProperties:true}).compile<ExplorerEvidence>(
  closed("version sources citations bindings",{
    version:{const:"1.0"},sources:list(source),citations:list(citation),bindings:list(binding),
  }),
);
