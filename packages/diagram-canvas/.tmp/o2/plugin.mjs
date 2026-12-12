export const o2 = () => ({
  name: "o2-trace", enforce: "pre",
  transform(code, id) {
    if (!/layout\/measured\.(ts|js)$/.test(id)) return null;
    const rep = (re, to) => { if (!re.test(code)) throw new Error("anchor missing " + re + " in " + id); code = code.replace(re, to); };
    const body = (extra) => `(globalThis.__o2 ??= []).push({ ${extra} requested: [...outcome.requested], unused: [...(outcome.unused ?? [])], passes: straightLabelPasses, external: [...external], southU: [...outcome.southUDemand],
      fit: outcome.result.status === "laid-out" ? [Math.round(outcome.result.fit.width), Math.round(outcome.result.fit.height)] : [],
      channels: outcome.result.status === "laid-out" ? (outcome.result.channels ?? []).filter(c => outcome.requested.has(c.id) || widen.has(c.id) || Math.abs(c.gap - c.expected) > 0.5).map(c => [c.id, c.gap, c.expected, c.n, c.labelled, c.edges.join(",")]) : [],
      warn: outcome.result.status === "laid-out" ? outcome.result.warnings.map(w => w.code) : [] });`;
    if (process.env.O2_A) {
      rep(/if \(Math\.abs\(target - channel\.gap\) > 0\.5\)\s*requested\.set\(channel\.id, target\);/, "if (target - channel.gap > 0.5) requested.set(channel.id, target);");
      rep(/for \(const \[id, gap\] of outcome\.requested\)\s*widen\.set\(id, gap\);/, "for (const [id, gap] of outcome.requested) widen.set(id, Math.max(gap, widen.get(id) ?? 0));");
    }
    if (process.env.O2_F) {
      rep(/const candidate = runPass\(undefined, overrides\);/, `let candidate = runPass(undefined, overrides); { const cw = new Map(); for (let i = 0; i < 6 && candidate.requested.size > 0; i += 1) { for (const [cid, g] of candidate.requested) cw.set(cid, Math.max(g, cw.get(cid) ?? 0)); candidate = runPass({ frozen: candidate.chosen, widen: cw, external: new Set() }, overrides); } }`);
      rep(/if \(candMetric\[0\] === 0 && candMetric\[1\] === 0\) \{/, "if (candMetric[0] === 0 && candMetric[1] === 0 && candidate.requested.size === 0) {");
    }
    if (process.env.O2_T) rep(/if \(\s*routeSpacing > 0 &&\s*filteredGraph\.nodes\.size <= 25/, (m) => `
  if (outcome.result.status === "laid-out" && outcome.requested.size === 0) {
    const tw = new Map(widen); let any = false;
    for (const c of outcome.result.channels ?? []) if (widen.has(c.id) && c.gap - c.expected > 0.5) { tw.set(c.id, c.expected); any = true; }
    if (any) {
      const trimmed = runPass({ frozen, widen: tw, external, ...(southUExtra.size > 0 ? { southUExtra } : {}) });
      const mt = (q) => q.result.status !== "laid-out" ? [1e9, 1e9, 1e9] : [q.result.warnings.filter((w) => w.code === "route-obstructed").length, q.result.routeSpacing?.conflictCount ?? 0, q.unplaced];
      const x = mt(trimmed), y = mt(outcome);
      const notWorse = x[0] < y[0] || (x[0] === y[0] && (x[1] < y[1] || (x[1] === y[1] && x[2] <= y[2])));
      (globalThis.__o2t ??= []).push(trimmed.requested.size === 0 && notWorse ? "trim-accepted" : "trim-rejected:" + (trimmed.requested.size > 0 ? "demand" : "worse " + x + " vs " + y));
      if (trimmed.requested.size === 0 && notWorse) { outcome = trimmed; widen.clear(); for (const [k, v] of tw) widen.set(k, v); }
      else if (process.env.O2_T2 && trimmed.requested.size > 0) {
        const tw2 = new Map(tw); for (const [k, v] of trimmed.requested) tw2.set(k, Math.max(v, widen.get(k) ?? 0));
        const t2 = runPass({ frozen, widen: tw2, external, ...(southUExtra.size > 0 ? { southUExtra } : {}) });
        const z = mt(t2); const ok2 = t2.requested.size === 0 && (z[0] < y[0] || (z[0] === y[0] && (z[1] < y[1] || (z[1] === y[1] && z[2] <= y[2]))));
        globalThis.__o2t.push(ok2 ? "trim2-accepted" : "trim2-rejected:" + (t2.requested.size > 0 ? "demand" : "worse " + z + " vs " + y));
        if (ok2) { outcome = t2; widen.clear(); for (const [k, v] of tw2) widen.set(k, v); }
      }
    }
  }
  ` + m);
    if (process.env.O2_F0) rep(/if \(candMetric\[0\] === 0 && candMetric\[1\] === 0\) \{/, "if (candMetric[0] === 0 && candMetric[1] === 0 && candidate.requested.size === 0) {");
    rep(/const structural = layoutMeasuredPass\(document, options, sourceView, new Set\(\), \{/, (m) => `(globalThis.__o2s ??= []).push("retry");` + m);
    rep(/return structural;/, (m) => `(globalThis.__o2s ??= []).push({ codes: structural.status === "laid-out" ? structural.warnings.map(w => w.code) : [structural.status], fit: structural.status === "laid-out" ? [Math.round(structural.fit.width), Math.round(structural.fit.height)] : [] });` + m);
    rep(/if \(straightLabelPasses >= compactPassBudget\)\s*break;/, (m) => m + body("round,"));
    rep(/if \(outcome\.result\.status === "laid-out"\) \{\s*const extraWarnings/, (m) => body("final: true,") + "\n" + m);
    return { code, map: null };
  },
});
