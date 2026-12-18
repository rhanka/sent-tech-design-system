// Synthetic, including opaque keys, suppressed addresses and the excerpt.
import { document as sample } from "./explorer-example.mjs";
export const document = structuredClone(sample);
document.entities[0].provenance.push({label:"Sample register",anchor:"Row 8",detail:"Table 1",href:"#absent"});
const artifact = {
  role:"original",linkKind:"file",kind:"pdf",mediaType:"application/pdf",sha256:null,byteLength:null,
  artifactId:"file",displayLabel:"Field register",available:false,locator:null,openHref:"https://hidden.invalid/",
};
const source = {
  sourceId:"registry",originalAvailable:false,citedArtifactId:"file",displayArtifactId:"transcript",
  chain:[artifact,{...artifact,artifactId:"transcript",role:"conversion",kind:"html",mediaType:"text/html",
    displayLabel:"Accessible transcript",available:true,locator:"private/transcript.html",openHref:"https://html.invalid/"}],
};
const first = {
  citationId:"c1",sourceId:"registry",locatorKey:"same",locator:{source_file:"private/register.pdf",page:4,section:"Table 1"},
  citedAnchor:{kind:"pdf",page:4,quote:{exact:"Calibration began at sunrise."}},
  displayAnchor:{kind:"html",paragraphId:"Paragraph 7"},
  evidence:{grounding:"verbatim",groundingStatus:"normalized",confidence:"EXTRACTED",
    matches:[{matchedTerm:"Calibration",matcher:"label"}]},
};
const owner = {view:"lineage",kind:"entity",id:"n1"};
export const evidence = {
  version:"1.0",sources:[source],
  citations:[first,{...first,citationId:"c2",citedAnchor:{kind:"pdf",quote:{exact:"The second reading was stable."}},
    evidence:{grounding:"matched-terms"}},
    {citationId:"c3",locatorKey:"same",locator:{source_file:"register.pdf"},sourceId:null,citedAnchor:null,
      evidence:{grounding:"unverified"}}],
  bindings:[
    {owner,section:"provenance",index:0,citationIds:["c1"]},
    {owner,section:"provenance",index:1,citationIds:["c2"]},
    {owner,section:"slideRefs",index:0,citationIds:["c3"]},
    {owner:{view:"lineage",kind:"link",id:"r4"},section:"provenance",index:0,citationIds:["c1","c2"]},
  ],
};
