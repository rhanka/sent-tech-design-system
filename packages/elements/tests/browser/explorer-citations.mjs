import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import axe from "axe-core";
import { prepareExplorerShell } from "../../dist/explorer-static/index.js";
import { document, evidence } from "../../scripts/explorer-citations.mjs";
import { checkHTML } from "../../scripts/explorer-policy.mjs";

// Reuse the shell's single, offline Chromium session. No viewer or host opens.
export async function checkCitations(open,save,checkWidth) {
  const results = [];
  for (const control of [false,true]) {
    const scope = control ? "closed" : "paper";
    const plan = prepareExplorerShell(document,{scope,control,evidence,selection:{entityId:"n3"}});
    const page = plan.render();
    const name = "citations-"+page.mode;
    checkHTML(page.html,page.mode,name);
    assert.equal(page.js+page.data,"");
    save(name+".html",page.html);
    const p = await open(page.html,320);
    const widths = [];
    for (const width of [1440,390,320]) {
      await p.setViewportSize({width,height:width===1440 ? 900 : 844});
      await checkWidth(p);
      widths.push(width);
    }
    const trace = [];
    const count = await p.locator(".citations .evidence").count();
    assert.equal(count,5);
    if (control) {
      assert.equal(await p.locator("[href],script").count(),0);
      for (const sandbox of ["","allow-scripts"]) {
        const host = await open("",390,"light",true);
        await host.evaluate(({html,sandbox})=>{
          window.messages = 0;
          window.addEventListener("message",()=>window.messages++);
          const frame = document.createElement("iframe");
          frame.setAttribute("sandbox",sandbox);
          frame.srcdoc = html;
          document.body.append(frame);
        },{html:page.html,sandbox});
        const frame = host.frameLocator("iframe");
        await frame.locator("article .citations summary").first().press("Enter");
        assert.match(await frame.locator("article .citations details[open]").innerText(),/sunrise/);
        assert.equal(await frame.locator("[href],script").count(),0);
        assert.equal(await host.evaluate(()=>window.messages),0);
        await host.close();
      }
      await p.locator("#closed-pick-1").check();
      const summary = p.locator("article .citations summary").nth(1);
      await summary.press("Enter");
      assert.equal(await p.locator("article .citations details[open]").count(),1);
      assert.match(await p.locator("article .citations details[open]").innerText(),/second reading/);
      await summary.scrollIntoViewIfNeeded();
      save(name+".png",await p.screenshot());
    } else {
      for (const css of [true,false]) {
        if (!css) await p.evaluate(()=>{document.querySelector("style").disabled=true});
        for (const key of ["e0-0","e0-1","l3-0"]) {
          const id = "paper-cite-"+key;
          const call = p.locator("#"+id+"-call");
          await call.focus();
          if (css) assert.equal(await call.evaluate(el=>getComputedStyle(el).outlineWidth),"3px");
          await call.press("Enter");
          const target = await p.evaluate(()=>document.activeElement.id);
          assert.equal(target,id);
          if (css && key==="e0-1") save(name+".png",await p.screenshot());
          await p.locator("#"+id+" .return").press("Enter");
          const back = await p.evaluate(()=>document.activeElement.id);
          assert.equal(back,id+"-call");
          trace.push({css,target,back});
        }
      }
      await p.evaluate(()=>{document.querySelector("style").disabled=false});
    }
    save(name+"-accessibility.txt",await p.locator("article .citations").first().ariaSnapshot());
    await p.emulateMedia({forcedColors:"active"});
    await checkWidth(p);
    await p.emulateMedia({forcedColors:"none"});
    await p.locator('[id$="-plus"]').check();
    await p.locator("details").evaluateAll(nodes=>nodes.forEach(n=>n.open=false));
    await p.emulateMedia({media:"print"});
    const pdf = await p.pdf({format:"A4"});
    const text = execFileSync("pdftotext",["-","-"],{input:pdf,encoding:"utf8"});
    save(name+".pdf",pdf);
    save(name+".txt",text);
    const printable = text.replace(/\s+/g," ");
    for (const fact of ["Calibration began at sunrise.","The second reading was stable.","normalized","matched-terms",
      "Ungrounded","EXTRACTED","Paragraph 7","Row 8","Slide 2","Sheet 1, B2–B45","Link blocked","Reading 44"])
      assert(printable.includes(fact),name+" missing "+fact);
    for (const excerpt of ["Calibration began at sunrise.","The second reading was stable."])
      assert.equal(printable.split(excerpt).length-1,2);
    await p.close();
    const audit = await open(page.html,390,"light",true);
    await audit.evaluate(axe.source);
    const issues = await audit.evaluate(async()=> (await axe.run()).violations
      .filter(v=>["critical","serious"].includes(v.impact)).map(v=>v.id));
    assert.deepEqual(issues,[]);
    await audit.close();
    results.push({name,sha256:page.sha256,evidence:plan.manifest.evidenceSha256,bytes:Buffer.byteLength(page.html),
      css:Buffer.byteLength(page.css),js:0,data:0,count,widths,trace,issues,printed:true});
  }
  return results;
}
