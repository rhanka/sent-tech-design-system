import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeTypes, parse as parseHtml } from "@vue/compiler-dom";
import { parse as parseSvelte } from "svelte/compiler";
import ts from "typescript";

export const maxButtonLabelLength = 20;
const root = fileURLToPath(new URL("../", import.meta.url));
const buttonTag = /^(?:[\w.]+\.)?Button$|^(?:st-)?button$/u;
const tagHint = /<(?:(?:[\w.]+\.)?Button\b|(?:st-)?button\b)/u;

function joinLabels(parts) {
  return parts.reduce((labels, part) => labels.flatMap(left => part.map(right => left + right)), [""]);
}

function property(object, name) {
  return object.properties.find(prop =>
    ts.isPropertyAssignment(prop) && (prop.name.text === name || prop.name.getText() === name),
  )?.initializer;
}

// Resolve the literal forms used by live examples, including each branch of a
// locale dictionary or ternary. Imported, computed and user data stay dynamic.
function literalNodes(node, bindings, depth = 0) {
  if (!node || depth > 12) return [];
  const read = next => literalNodes(next, bindings, depth + 1);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return read(node.expression);
  }
  if (ts.isConditionalExpression(node)) return [...read(node.whenTrue), ...read(node.whenFalse)];
  if (ts.isIdentifier(node)) return read(bindings.get(node.text));
  if (ts.isCallExpression(node)) {
    if (/^(?:fr|tr)$/u.test(node.expression.getText()) && node.arguments.length === 2) {
      return node.arguments.flatMap(read);
    }
    if (isRenderCall(node)) return [node];
    if (node.arguments.length === 0 && ts.isIdentifier(node.expression)) {
      const fn = bindings.get(node.expression.text);
      if (fn && ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return read(fn.body);
    }
    return [];
  }
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    const key = ts.isPropertyAccessExpression(node) ? node.name.text
      : ts.isStringLiteral(node.argumentExpression) ? node.argumentExpression.text : undefined;
    return read(node.expression).filter(ts.isObjectLiteralExpression).flatMap(object =>
      key === undefined ? object.properties.filter(ts.isPropertyAssignment).flatMap(prop => read(prop.initializer))
        : read(property(object, key)),
    );
  }
  if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) {
    return [...read(node.left), ...read(node.right)];
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    return read(node.right);
  }
  return [node];
}

function textValues(node, bindings) {
  const values = literalNodes(node, bindings).flatMap(value => {
    if (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)) return [value.text];
    if (ts.isArrowFunction(value) && !ts.isBlock(value.body)) return textValues(value.body, bindings);
    if (ts.isArrayLiteralExpression(value)) return joinLabels(value.elements.map(item => textValues(item, bindings)));
    if (ts.isCallExpression(value) && isRenderCall(value)) return renderCallText(value, bindings);
    if (ts.isTemplateExpression(value)) {
      return joinLabels([[value.head.text], ...value.templateSpans.flatMap(span => [
        textValues(span.expression, bindings), [span.literal.text],
      ])]);
    }
    if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return joinLabels([textValues(value.left, bindings), textValues(value.right, bindings)]);
    }
    return [];
  });
  return values.length ? values : [""];
}

function isRenderCall(node) {
  return /^(?:h|createElement|React\.createElement|Vue\.h)$/u.test(node.expression.getText());
}

function renderCallText(node, bindings) {
  const [, props, ...children] = node.arguments;
  if (!children.length && props && ts.isObjectLiteralExpression(props)) {
    return textValues(property(props, "children"), bindings);
  }
  return joinLabels(children.map(child => textValues(
    ts.isObjectLiteralExpression(child) ? property(child, "default") : child,
    bindings,
  )));
}

function expressionValues(expression, bindings) {
  const source = ts.createSourceFile("label.ts", `(${expression})`, ts.ScriptTarget.Latest, true);
  const stmt = source.statements[0];
  return stmt && ts.isExpressionStatement(stmt) ? textValues(stmt.expression, bindings) : [""];
}

function inspectSvelte(source, record, base = 0) {
  const { instance, module, fragment } = parseSvelte(source, { modern: true });
  const bindings = new Map();
  const aliases = new Set();
  for (const script of [module, instance]) {
    if (!script) continue;
    const { start, end } = script.content;
    inspectScript(source.slice(start, end), "script.ts", record, base + start, bindings, aliases);
  }
  const text = node => {
    if (node.type === "Text") return [node.data];
    if (node.type === "ExpressionTag") {
      return expressionValues(source.slice(node.expression.start, node.expression.end), bindings);
    }
    if (node.type === "IfBlock") return [...text(node.consequent), ...text(node.alternate ?? {})];
    if (node.type === "Fragment") return joinLabels(node.nodes.map(text));
    if (node.type === "RegularElement" && !hiddenSvelte(node)) return text(node.fragment);
    return [""];
  };
  function hiddenSvelte(node) {
    return node.name === "svg" || node.attributes.some(attr => attr.type === "Attribute"
      && (attr.name === "hidden" && attr.value === true || attr.name === "aria-hidden" && attr.value[0]?.data === "true"));
  }
  function visit(node) {
    if ((buttonTag.test(node.name) || aliases.has(node.name)) && node.fragment) record(base + node.start, text(node.fragment));
    for (const [key, value] of Object.entries(node)) {
      if (key === "expression" || key === "attributes") continue;
      if (value?.type) visit(value);
      if (Array.isArray(value)) value.filter(child => child?.type).forEach(visit);
    }
  }
  visit(fragment);
}

function inspectHtml(source, record, base = 0, bindings = new Map(), aliases = new Set()) {
  const tree = parseHtml(source, { onError() {} });
  const text = node => {
    if (node.type === NodeTypes.TEXT) return [node.content];
    if (node.type === NodeTypes.INTERPOLATION) return expressionValues(node.content.content, bindings);
    if (node.type === NodeTypes.ELEMENT && node.tag !== "svg" && !node.props.some(prop =>
      prop.type === NodeTypes.ATTRIBUTE && (prop.name === "hidden" || prop.name === "aria-hidden" && prop.value?.content === "true"),
    )) return joinLabels(node.children.map(text));
    return [""];
  };
  function visit(node) {
    if (node.type === NodeTypes.ELEMENT && (buttonTag.test(node.tag) || aliases.has(node.tag))) {
      record(base + node.loc.start.offset, joinLabels(node.children.map(text)));
    }
    if (node.type === NodeTypes.ELEMENT && node.tag === "script") return;
    node.children?.forEach(visit);
  }
  visit(tree);
}

function inspectMarkup(source, record, base) {
  if (!tagHint.test(source) || !/<\/(?:[\w.]+\.)?(?:Button|st-button|button)\s*>/u.test(source)) return;
  if (/^\s*(?:import|export|const|function)\b/u.test(source)) {
    const tree = ts.createSourceFile("example.tsx", source, ts.ScriptTarget.Latest, true);
    if (!tree.parseDiagnostics.length) {
      inspectScript(source, "example.tsx", record, base);
      return;
    }
  }
  // JS template strings in the docs hold Svelte, JSX, Vue and Angular snippets.
  // The Svelte parser reads brace expressions and JSX-like children. HTML's
  // parser handles framework directives and interpolation on the other paths.
  if (!source.includes("{{")) {
    try {
      inspectSvelte(source, record, base);
      return;
    } catch (error) {
      if (error.name !== "CompileError") throw error;
    }
  }
  inspectHtml(source, record, base);
}

function selectsNativeButton(node) {
  if (!ts.isCallExpression(node) || !node.arguments[0] || !ts.isStringLiteral(node.arguments[0])) return false;
  const argument = node.arguments[0].text;
  const method = node.expression.getText();
  if (/(?:\.createElement|^h)$/.test(method)) return argument === "button";
  // Focus uses this selector for the fold button after it has mounted.
  return /\.(?:querySelector|closest)$/.test(method) && (argument === "[data-option-fold]" || /^button(?:\b|$)/.test(argument));
}

function inspectScript(source, file, record, base = 0, bindings = new Map(), aliases = new Set()) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const nativeButtons = new Set();
  function declare(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const module = node.moduleSpecifier.text;
      const isButtonModule = /(?:^|\/)Button\.(?:svelte|vue|[jt]sx?)$/u.test(module);
      if (isButtonModule && node.importClause?.name) aliases.add(node.importClause.name.text);
      const imports = node.importClause?.namedBindings;
      if (imports && ts.isNamedImports(imports) && (isButtonModule || module.startsWith("@sentropic/design-system-"))) {
        for (const { propertyName, name } of imports.elements) {
          if ((propertyName ?? name).text === "Button") aliases.add(name.text);
        }
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (node.parent.flags & ts.NodeFlags.Const) bindings.set(node.name.text, node.initializer);
      const init = node.initializer;
      if (selectsNativeButton(init)) nativeButtons.add(node.name.text);
    }
    ts.forEachChild(node, declare);
  }
  declare(tree);
  function htmlText(value) {
    return parseHtml(value, { onError() {} }).children.map(node => node.content ?? "").join("");
  }
  function jsxAttribute(element, name) {
    return element.attributes.properties.find(attr => ts.isJsxAttribute(attr) && attr.name.getText() === name);
  }
  const text = child => {
    if (ts.isJsxText(child)) return [htmlText(child.getText())];
    if (ts.isJsxExpression(child)) return textValues(child.expression, bindings);
    if (ts.isJsxElement(child)) {
      const element = child.openingElement;
      const decorative = jsxAttribute(element, "aria-hidden")?.initializer?.getText();
      const hidden = jsxAttribute(element, "hidden");
      if (element.tagName.getText() === "svg" || hidden && (!hidden.initializer || hidden.initializer.getText() === "{true}")
        || /^(?:"true"|'true'|\{true\})$/u.test(decorative ?? "")) return [""];
    }
    if (ts.isJsxElement(child) || ts.isJsxFragment(child)) return joinLabels(child.children.map(text));
    return [""];
  };
  function visit(node) {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const element = ts.isJsxElement(node) ? node.openingElement : node;
      const name = element.tagName.getText();
      if (buttonTag.test(name) || aliases.has(name)) {
        const childrenProp = jsxAttribute(element, "children")?.initializer;
        const children = ts.isJsxElement(node) ? joinLabels(node.children.map(text))
          : childrenProp && ts.isStringLiteral(childrenProp) ? [htmlText(childrenProp.text)]
          : childrenProp && ts.isJsxExpression(childrenProp) ? textValues(childrenProp.expression, bindings) : [];
        record(base + node.getStart(), children);
      }
    }
    if (ts.isObjectLiteralExpression(node) && property(node, "comp")?.getText().match(/^["']Button["']$/)) {
      const children = property(node, "children");
      if (children && ts.isArrayLiteralExpression(children)) {
        record(base + node.getStart(), joinLabels(children.elements.map(child => textValues(child, bindings))));
      }
    }
    if (ts.isCallExpression(node) && node.arguments.length > 1 && isRenderCall(node)) {
      const target = node.arguments[0];
      const tag = ts.isAsExpression(target) ? target.expression : target;
      const name = ts.isStringLiteral(tag) ? tag.text : tag.getText();
      if (buttonTag.test(name) || aliases.has(name)) {
        record(base + node.getStart(), renderCallText(node, bindings));
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && ts.isPropertyAccessExpression(node.left) && ["textContent", "innerText"].includes(node.left.name.text)
      && nativeButtons.has(node.left.expression.getText())) {
      record(base + node.getStart(), textValues(node.right, bindings));
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && ["append", "replaceChildren"].includes(node.expression.name.text)
      && nativeButtons.has(node.expression.expression.getText())) {
      record(base + node.getStart(), joinLabels(node.arguments.map(arg => textValues(arg, bindings))));
    }
    if (ts.isStringLiteralLike(node)) inspectMarkup(node.text, record, base + node.getStart() + 1);
    if (ts.isTemplateExpression(node)) {
      const markup = [node.head.text, ...node.templateSpans.map(span => `{{${span.expression.getText()}}}${span.literal.text}`)].join("");
      inspectMarkup(markup, record, base + node.getStart() + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

export function buttonLabels(file, source) {
  const results = new Map();
  const record = (offset, texts) => {
    const line = source.slice(0, offset).split("\n").length;
    for (const text of texts) {
      const label = text.replace(/\s+/gu, " ").trim();
      if (label) results.set(`${offset}:${label}`, { file, line, label, length: Array.from(label).length });
    }
  };
  const extension = extname(file);
  if (extension === ".svelte") inspectSvelte(source, record);
  else if (extension === ".vue") {
    const scripts = /<script\b[^>]*>([\s\S]*?)<\/script>/gd;
    const bindings = new Map();
    const aliases = new Set();
    for (const match of source.matchAll(scripts)) inspectScript(match[1], "script.ts", record, match.indices[1][0], bindings, aliases);
    inspectHtml(source, record, 0, bindings, aliases);
  } else if (extension === ".html") inspectHtml(source, record);
  else if (extension === ".md") {
    for (const match of source.matchAll(/^\s*```[^\n]*\n([\s\S]*?)^\s*```/gmd)) {
      inspectMarkup(match[1], record, match.indices[1][0]);
    }
  } else inspectScript(source, file, record);
  return [...results.values()];
}

export function auditButtonLabels() {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, maxBuffer: 16 * 1024 * 1024 }).toString().split("\0");
  return files.filter(file => (
    /^(?:apps\/docs\/|docs\/|examples\/|packages\/elements\/(?:src|examples)\/|tools\/csp-spike\/)/.test(file)
    || /^packages\/[^/]+\/(?:demo|demos|examples)\//.test(file)
  ) && /\.(?:svelte|vue|html|[cm]?[jt]sx?|md)$/.test(file)
    && !/(?:^|\/)(?:tests?|__tests__|dist)\/|\.test\.|\/gas\/demo\.html$/.test(file)
  ).flatMap(file => {
    const source = readFileSync(resolve(root, file), "utf8");
    return tagHint.test(source) || /\b(?:comp|Button|button|textContent|innerText)\b/.test(source) ? buttonLabels(file, source) : [];
  });
}

export function labelViolation({ file, line, label, length }) {
  return `${file}:${line}: ${JSON.stringify(label)} (${length}/${maxButtonLabelLength})`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const labels = auditButtonLabels();
  const over = labels.filter(label => label.length > maxButtonLabelLength);
  for (const label of over) console.error(labelViolation(label));
  console.log(`${labels.length} static Button labels checked, ${over.length} over ${maxButtonLabelLength} characters.`);
  process.exitCode = over.length ? 1 : 0;
}
