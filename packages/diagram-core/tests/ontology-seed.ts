import { digestOfPreimage, type ExplorerGap, type WireExplorerDocument } from "../src/index.js";

/** Reproducible producer data. No profile, renderer or application inputs. */
export function generateExplorerFixture(seed: number, optional = false) {
  let state = seed >>> 0;
  function draw(limit: number) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return state % limit;
  }
  const lanes: NonNullable<WireExplorerDocument["lineage"]>["lanes"] = Array.from({length:7},(_,i) => ({id:"l"+i,levelId:i+1,label:"Level "+(i+1)}));
  const bands = lanes.map(({id},i) => ({id:"b"+i,label:"Group "+(i+1),laneId:id}));
  const entities = Array.from({length:824},(_,i) => ({
    id:"e"+i,label:"Reading "+(i+1),bandId:bands[i%7]!.id,
    attributes:Array.from({length:12},(_,j) => ({id:"a"+j,name:"Measurement "+(j+1),dataType:"Decimal"})),
  }));
  const links = Array.from({length:584},(_,i) => ({
    id:"r"+i,fromId:entities[i]!.id,toId:entities[(i+1+draw(entities.length-1))%entities.length]!.id,
  }));
  const document: WireExplorerDocument = {
    $contract:"ontology-explorer@1",id:"readings",title:"Synthetic readings",entities,lineage:{lanes,bands,links},
  };
  const gaps: ExplorerGap[] = Array.from({length:134},(_,i) => {
    const level = 1+i%7;
    const row = {
      ref:i < 16 ? "e0" : "e"+i, fromLevel:i < 16 ? 1 : level, toLevel:i < 16 ? 1 : Math.min(level+1,7),
      scope:"Sector "+(i+1), sourceRegistry:"Samples", sourceRef:"Page "+(i+1),
      status:i < 61 ? "not-covered" as const : i < 79 ? "partial" as const : i < 83 ? "n-a" as const : "source-gap" as const,
    };
    return {id:digestOfPreimage(row),...row};
  });
  if (optional) {
    lanes.splice(5,0,{id:"extra",levelId:8,label:"Level 8 · Evidence",optional:true});
    bands.push({id:"evidence",laneId:"extra",label:"Source observations"});
    for (let i=0;i<237;i++) entities.push({id:"x"+i,label:"Observation "+(i+1),bandId:"evidence",attributes:[]});
    for (let i=0;i<516;i++) {
      const reading = "e"+(4+i%2+7*draw(117)), observation = "x"+(i%237);
      links.push({id:"extra"+i,fromId:i%2 ? observation : reading,toId:i%2 ? reading : observation});
    }
    for (let i=0;i<80;i++) {
      const row = {ref:"x"+i,fromLevel:8,toLevel:i%2 ? 6 : 8,status:"source-gap" as const,
        sourceRegistry:"Observations",sourceRef:"Sheet "+(i+1)};
      gaps.push({id:digestOfPreimage(row),...row});
    }
  }
  const contract = {name:"readings",version:"1.0.0",gapsSha256:digestOfPreimage(gaps)};
  return {document,companion:{contract,gaps},manifest:{contract,documentSha256:digestOfPreimage(document)}};
}
