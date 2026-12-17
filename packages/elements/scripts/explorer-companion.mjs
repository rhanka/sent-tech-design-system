// Synthetic producer. Persist gapManifest with the lineage revision, separately
// from the companion. The reader must never manufacture this binding on import.
import { digestOfPreimage } from "@sentropic/diagram-canvas/explorer-bridge";
import { document as example } from "./explorer-example.mjs";

export const document = structuredClone(example);
document.lineage.links[1].match = "interpreted";
const entries = [
  { ref:"n1",fromLevel:1,toLevel:1,status:"source-gap",scope:"North",sourceRegistry:"Observations",sourceRef:"Sheet 4" },
  { ref:"n1",fromLevel:1,toLevel:2,status:"source-gap",scope:"South",sourceRef:"Sheet 5" },
  { ref:"n1",fromLevel:1,toLevel:2,status:"partial",scope:"East",basis:"Only one sample" },
  { ref:"n1",fromLevel:1,toLevel:3,status:"not-covered",scope:"West" },
  { ref:"n3",fromLevel:3,toLevel:3,status:"n-a",basis:"Outside the reporting period" },
  { ref:"r1",fromLevel:1,toLevel:2,status:"source-gap",sourceRef:"Sheet 6" },
  { ref:"r3",fromLevel:2,toLevel:3,status:"n-a" },
  { ref:"r4",fromLevel:1,toLevel:1,status:"not-covered" },
  { ref:"r4",fromLevel:1,toLevel:3,status:"not-covered" },
  { ref:"r2",fromLevel:1,toLevel:3,status:"partial",basis:"One region" },
];
const gaps = entries.map(row => ({id:digestOfPreimage(row),...row}));
const contract = {name:"sample-coverage",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
export const options = {
  gaps:{contract,gaps},
  gapManifest:{documentSha256:digestOfPreimage(document),contract},
};
