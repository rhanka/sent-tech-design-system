import { readFileSync } from "node:fs";
for (const line of readFileSync(process.argv[2], "utf8").split("\n")) {
  if (!line.startsWith("{")) { if (line) console.log(line); continue; }
  const x = JSON.parse(line);
  const sh = (s) => s.replace(/occurrence:e\./g, "");
  console.log((x.final ? "FINAL" : "r" + x.round + (x.repeated ? " REPEAT" : "")) + " passes=" + x.passes + " ext=" + (x.external?.length ?? "-") + (x.unused?.length ? " unused=" + sh(x.unused.join(",")) : "") + (x.southU?.length ? " southU=" + sh(JSON.stringify(x.southU)) : ""));
  console.log("   req: " + x.requested.map(([i, g]) => sh(i) + "->" + g).join("  "));
  console.log("   ch : " + x.channels.map((c) => sh(c[0]) + " gap" + c[1] + " exp" + c[2] + " n" + c[3] + (c[4] ? "L" : "")).join("  "));
  if (x.warn) { const m = {}; for (const w of x.warn) m[w] = (m[w] ?? 0) + 1; console.log("   warn: " + JSON.stringify(m)); }
}
