import assert from "node:assert/strict";
import { checkCompact } from "./explorer-compact-policy.mjs";
import { parse } from "acorn";
import { parse as htmlTree } from "parse5";
import postcss from "postcss";
import { createHash } from "node:crypto";

export const sha = s => createHash("sha256").update(s).digest("hex");
// M1 has exactly one browser program, with no imports, chunks or transform.
// Independent byte pin closes the policy to *any* new control/data flow,
// including a changed argument or receiver that still passes the syntax rules.
const reviewed = "eda3be79388c0d5c049676c24f376e0bd65943efed848b14bedfd26e835f5417";
const members = new Set(("querySelectorAll querySelector dataset bound revision records length label key " +
  "panel button trigger detail record textContent set get has size trim parse isArray tip hidden prior id " +
  "removeAttribute setAttribute getAttribute inside dismissed activeElement addEventListener " +
  "target closest open focus pointerType version ctrlKey metaKey shiftKey altKey preventDefault").split(" "));
const calls = new Set(("document.querySelectorAll root.querySelector root.querySelectorAll JSON.parse Array.isArray " +
  "row.label.trim records.has records.set records.get panel.querySelector active.button.setAttribute " +
  "active.button.removeAttribute item.button.setAttribute root.addEventListener event.target.closest " +
  "back.focus back.addEventListener origin.focus event.preventDefault button.closest " +
  "trigger.querySelector button.getAttribute trigger.addEventListener button.addEventListener").split(" "));
const selectors = new Map([
  ["document.querySelectorAll", ["main[data-revision]"]],
  ["root.querySelector", ["[role=status]",".rail",".choice",".return","script[type='application/json']"]],
  ["root.querySelectorAll", ["button[data-key]","[data-record]"]],
  ["panel.querySelector", ["b"]],
  ["trigger.querySelector", ["button[data-key]","[role=tooltip]"]],
  ["button.closest", [".trigger"]],
  ["event.target.closest", ["button[data-key],g[role=button][data-key]","g[role=button][data-key]"]],
]);
const globals = new Set(["document","JSON","Map","Array","Error","undefined","setTimeout","clearTimeout"]);
const mutable = new Set(["bound","panel","button","trigger","tip","prior","inside","dismissed","textContent","open","hidden"]);

export function checkJS(js, file, goal = "script", pin = true) {
  const ast = parse(js, { ecmaVersion: 2022, sourceType: goal });
  const invoke = ast.body[0]?.expression;
  const fail = (n, reason) => { throw new Error(`${file}:${n.start} ${n.type} ${reason}`); };
  if (ast.body.length !== 1 || invoke?.type !== "CallExpression" ||
      invoke.callee.type !== "FunctionExpression" || invoke.arguments.length ||
      invoke.callee.params.length || /<\/script|__WRAPPED_/i.test(js)) fail(ast,"expected one classic closure");
  const source = n => js.slice(n.start,n.end);
  function visit(n, scope, parent) {
    if (n.type === "BlockStatement" || n.type === "ForOfStatement") scope = new Map(scope);
    if (n.type === "FunctionDeclaration" || n.type === "FunctionExpression") {
      if (n.id) scope.set(n.id.name,"function");
      scope = new Map(scope);
      for (const param of n.params) scope.set(param.name,"parameter");
    }
    if (n.type === "VariableDeclarator") scope.set(n.id.name,"local");
    switch (n.type) {
      case "Identifier":
        if (parent.property === n || parent.type === "Property" && parent.key === n) break;
        if (!scope.has(n.name) && !globals.has(n.name)) fail(n,"unresolved binding");
        if (n.name !== "undefined" && globals.has(n.name) && (scope.has(n.name) || parent.object !== n && parent.callee !== n))
          fail(n,"global alias");
        break;
      case "MemberExpression":
        if (n.computed || n.optional || !members.has(n.property.name)) fail(n,"unknown or computed member");
        if (calls.has(source(n)) && parent.callee !== n) fail(n,"method escape");
        break;
      case "CallExpression": {
        const name = source(n.callee);
        if (n === invoke) break;
        if (!calls.has(name) && scope.get(name) !== "function" &&
            name !== "setTimeout" && name !== "clearTimeout") fail(n,"indirect call or unknown receiver");
        if (selectors.has(name) && (n.arguments.length !== 1 || n.arguments[0].type !== "Literal" ||
            !selectors.get(name).includes(n.arguments[0].value))) fail(n,"selector");
        if (name === "setTimeout" && scope.get(source(n.arguments[0])) !== "function") fail(n,"timer");
        if (/Attribute$/.test(name) && n.arguments[0]?.value !== "aria-describedby") fail(n,"attribute");
        if (name.endsWith(".addEventListener") && (n.arguments[0]?.type !== "Literal" ||
            !(n.arguments[1]?.type === "FunctionExpression" || scope.get(source(n.arguments[1])) === "function")))
          fail(n,"listener");
        break;
      }
      case "UnaryExpression":
        if (!["!","typeof"].includes(n.operator)) fail(n,"unary operator");
        break;
      case "NewExpression":
        if (!["Map","Error"].includes(source(n.callee))) fail(n,"constructor");
        break;
      case "AssignmentExpression":
        if (n.left.type === "Identifier" ? scope.get(n.left.name) !== "local" :
            !mutable.has(n.left.property?.name)) fail(n,"write");
        break;
      case "Property":
        if (n.computed || n.kind !== "init" || n.key.name !== "label") fail(n,"property");
        break;
      case "FunctionExpression": case "FunctionDeclaration": case "VariableDeclaration":
      case "BlockStatement": case "ForOfStatement": case "IfStatement": case "LogicalExpression":
      case "BinaryExpression": case "ExpressionStatement": case "Literal":
      case "TryStatement": case "CatchClause": case "ThrowStatement": case "VariableDeclarator":
      case "ObjectExpression": case "ConditionalExpression": case "ReturnStatement":
      case "SwitchStatement": case "SwitchCase": case "BreakStatement": case "ContinueStatement": break;
      default: fail(n,"unsupported syntax");
    }
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) { for (const c of child) if (c?.type) visit(c,scope,n); }
      else if (child?.type) visit(child,scope,n);
    }
  }
  visit(invoke,new Map(),ast);
  if (pin && sha(js) !== reviewed) fail(ast,"unreviewed executable bytes");
}

export function checkHTML(html, mode, file, assets = {}) {
  const external = mode==="module", compact = external || mode==="compact";
  let links=0;
  const policies=[];
  function asset(n,ext,attrs) {
    const bytes=assets[ext];
    assert.equal(typeof bytes,"string");
    assert.deepEqual(Object.fromEntries(n.attrs.map(a=>[a.name,a.value])),{...attrs,
      [ext==="css"?"href":"src"]:"./explorer."+sha(bytes)+"."+ext,
      integrity:"sha384-"+createHash("sha384").update(bytes).digest("base64"),crossorigin:"anonymous"});
  }
  const scripts = [], styles = [];
  const tree = htmlTree(html, { sourceCodeLocationInfo: true, onParseError: e => {
    throw new Error(file+":"+e.startOffset+" "+e.code);
  } });
  const elements = new Set(("html head body meta title style main header h1 h2 h3 footer article nav section aside " +
    "fieldset legend div span summary details label input a button b i strong br dl dt dd ul li ol table caption " +
    "thead tbody tr td th p script svg g rect path text tspan").split(" "));
  const attr = (node,key) => node.attrs.find(a => a.name === key)?.value;
  let scope;
  const targets = new Set();
  const cards = new Set();
  let cardsInSvg=0;
  function visit(n) {
    if (n.tagName==="svg") cardsInSvg++;
    const enclosingScope = scope;
    if (n.tagName) {
      const name = n.tagName;
      const at = file+":"+n.sourceCodeLocation?.startOffset+" "+name;
      if (compact && name==="meta" && attr(n,"http-equiv")) policies.push(attr(n,"content"));
      if (compact && (name==="style" || name==="link" || name==="script")) assert.equal(policies.length,1,at+" CSP order");
      if (external && name==="link") {
        asset(n,"css",{rel:"stylesheet"}); links++;
      } else assert(elements.has(name),at);
      if (n.namespaceURI.endsWith("/svg")) assert(["svg","a","g","rect","path","text","tspan","title"].includes(name),at);
      if (name === "main" || (name === "section" && attr(n,"class") === "oe")) scope = attr(n,"id");
      if (name === "h3" && n.parentNode.tagName === "article") targets.add(attr(n,"id"));
      const svgLink = name === "a" && n.namespaceURI.endsWith("/svg");
      if (svgLink) assert.equal(mode,"static",at+" SVG link");
      if (svgLink || name === "g" && attr(n,"role") === "button") {
        const key = attr(n,"data-key");
        const id = scope+"-"+key;
        const cardId = compact ? id+"-"+cardsInSvg : id;
        assert(scope && /^e[0-9]+$/.test(key) && !cards.has(cardId),at);
        assert.equal(attr(n,"tabindex"),"0",at);
        if (svgLink) assert.equal(attr(n,"href"),"#"+id,at);
        else assert.notEqual(mode,"static",at);
        assert.equal(n.childNodes.length,1,at);
        assert.equal(attr(n.childNodes[0],"data-entity-card"),"",at);
        cards.add(cardId);
      }
      for (const {name:key,value,prefix} of n.attrs) {
        if(external && (name==="link" || name==="script")) continue;
        assert(!/^(on|src|style|action|formaction|ping|background|data$)/i.test(key),at+" "+key);
        assert(key !== "target",at+" target");
        if (key === "href") assert(!prefix && mode === "static" && name === "a" && /^#[A-Za-z0-9_-]+$/.test(value),at);
        if (key === "http-equiv") assert.equal(value,"Content-Security-Policy");
        if (n.namespaceURI.endsWith("/svg")) assert(!/url\s*\(|\\/i.test(value),at);
      }
      if (name === "script" || name === "style") {
        const loc = n.sourceCodeLocation;
        const raw = html.slice(loc.startTag.endOffset,loc.endTag.startOffset);
        if (name === "script") scripts.push({ raw, attrs: n.attrs });
        else styles.push(raw);
      }
    }
    for (const child of n.childNodes ?? []) visit(child);
    scope = enclosingScope;
  }
  visit(tree);
  for (const id of cards) assert(targets.has(compact ? id.replace(/-\d+$/,"") : id),file+" missing card record "+id);
  assert.equal(links,external ? 1 : 0);
  assert.equal(styles.length,external ? 0 : 1);
  if(external) styles.push(assets.css);
  const css = postcss.parse(styles[0],{from:file});
  css.walkAtRules(rule => assert.equal(rule.name,"media"));
  css.walkDecls(d => assert(!/url\s*\(|image-set|expression|\\|\/\*/i.test(d.value),file+" "+d.prop));
  if(compact) {
    const hash=createHash("sha256").update(styles[0]).digest("base64");
    assert.deepEqual(policies,["base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; "+
      "worker-src 'none'; script-src-attr 'none'; style-src-attr 'none'; "+(external ?
      "default-src 'none'; script-src 'self'; style-src 'self'" :
      "img-src 'none'; font-src 'none'; media-src 'none'; style-src 'sha256-"+hash+"'")]);
  }
  if(!external) assert(html.includes("style-src 'sha256-"+createHash("sha256").update(styles[0]).digest("base64")+"'"));
  assert.equal(scripts.length,compact || mode === "preview" ? 2 : 0,file+" script count");
  if (scripts.length) {
    assert.deepEqual(scripts[0].attrs,[{name:"type",value:"application/json"}]);
    assert.equal(JSON.parse(scripts[0].raw).version,"1.0");
    if (external) {
      asset(scripts[1],"mjs",{type:"module"});
      assert.equal(scripts[1].raw,"");
      assert.deepEqual(Object.keys(assets).sort(),["css","mjs"]);
    } else assert.deepEqual(scripts[1].attrs,[]);
    if(compact) {
      checkCompact(external ? assets.mjs : scripts[1].raw,file,external ? "module" : "script");
      return;
    }
    checkJS(scripts[1].raw,file);
    checkJS(scripts[1].raw,file,"module");
  }
}
