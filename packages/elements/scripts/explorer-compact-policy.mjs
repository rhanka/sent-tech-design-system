import {parse} from "acorn";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

// M6 is a separate closed grammar. Keep M1's smaller production set intact.
// Each capability is a whole expression (including receiver and arguments),
// never a suffix or an identifier extracted from the incoming program.
const reviewed = "3b66fd2ddf9a0faf9dd540edf89a6368fd79382856e71b5d5b3ff4862252daf7";
const effects = new Set(readFileSync(new URL("./explorer-compact.allow",import.meta.url),"utf8").trim().split("\n"));
const ambient = new Set("document JSON Map Array Error undefined setTimeout clearTimeout".split(" "));
const statements = new Set(("BlockStatement VariableDeclaration ForOfStatement IfStatement ReturnStatement "+
  "TryStatement CatchClause ThrowStatement ExpressionStatement ContinueStatement BreakStatement "+
  "LogicalExpression ConditionalExpression BinaryExpression").split(" "));

export function checkCompact(js,file,goal,pin=true) {
  const ast=parse(js,{ecmaVersion:2022,sourceType:goal});
  const invoke=ast.body[0]?.expression;
  const code=n=>js.slice(n.start,n.end);
  function fail(n,reason) { throw Error(file+":"+n.start+" "+n.type+" "+reason); }
  if(ast.body.length!==1 || invoke?.type!=="CallExpression" || invoke.callee.type!=="FunctionExpression" ||
     invoke.arguments.length || invoke.callee.params.length || invoke.callee.id ||
     invoke.callee.body.body[0]?.directive!=="use strict" || /<\/script|__WRAPPED_/i.test(js)) fail(ast,"closure");

  function walk(n,parent,scope) {
    function bind(id) {
      if(id.type!=="Identifier" || ambient.has(id.name)) fail(id,"binding");
      scope.add(id.name);
    }
    function allow(value) {
      if(!effects.has(value)) fail(n,"unreviewed expression "+value);
    }
    switch(n.type) {
      case "BlockStatement": case "ForOfStatement":
        scope=new Set(scope);
        break;
      case "FunctionDeclaration": case "FunctionExpression":
        if(n.async || n.generator || !n.id && n!==invoke.callee) fail(n,"function");
        if(n.id) {
          bind(n.id);
          allow("function "+n.id.name+"("+n.params.map(code).join(",")+")");
        }
        scope=new Set(scope);
        n.params.forEach(bind);
        break;
      case "VariableDeclarator":
        bind(n.id);
        allow(code(n));
        break;
      case "Identifier":
        if(parent.property===n || scope.has(n.name) || n.name==="undefined") break;
        if(!ambient.has(n.name) || parent.object!==n && parent.callee!==n) fail(n,"ambient or unresolved");
        break;
      case "MemberExpression":
        if(n.computed || n.optional) fail(n,"computed");
        if(parent.callee!==n && !(parent.type==="AssignmentExpression" && parent.left===n)) allow("read "+code(n));
        break;
      case "CallExpression": case "NewExpression": case "AssignmentExpression":
        if(n!==invoke) allow(code(n));
        break;
      case "Literal":
        if(n.regex && n.raw!=="/\\p{Diacritic}/gu" || n.bigint) fail(n,"literal");
        break;
      case "UnaryExpression":
        if(!["!","typeof"].includes(n.operator)) fail(n,"unary");
        break;
      default:
        if(!statements.has(n.type)) fail(n,"syntax");
    }
    for(const child of Object.values(n)) {
      if(Array.isArray(child)) { for(const item of child) if(item?.type) walk(item,n,scope); }
      else if(child?.type) walk(child,n,scope);
    }
  }
  walk(invoke,ast,new Set());
  if(pin && createHash("sha256").update(js).digest("hex")!==reviewed) fail(ast,"byte pin");
}
