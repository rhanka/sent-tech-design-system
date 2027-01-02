import { join } from "node:path";
import * as ts from "typescript";

const ports = ["react", "preact", "angular"] as const;
type Props = Map<string, string>;
type Components = Map<string, Props>;

// Store defaults and callback arguments separately from the original prop
// domains so a known type mismatch cannot mask a change in either dimension.
const printer = ts.createPrinter({ removeComments: true });
function defaultValue(checker: ts.TypeChecker, value: ts.Expression, path: ts.Expression[] = []): string {
  const print = (expr: ts.Expression) => defaultValue(checker, expr, [...path, value]);
  if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    return print(value.expression);
  }
  if (ts.isIdentifier(value) && !path.includes(value)) {
    const symbol = checker.getSymbolAtLocation(value);
    const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declaration = target?.valueDeclaration;
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer &&
        ts.isVariableDeclarationList(declaration.parent) && declaration.parent.flags & ts.NodeFlags.Const) {
      return print(declaration.initializer);
    }
  }
  const literal = checker.getTypeAtLocation(value);
  if (literal.isStringLiteral() || literal.isNumberLiteral()) return JSON.stringify(literal.value);
  if (literal.flags & ts.TypeFlags.BooleanLiteral) return checker.typeToString(literal);
  if (ts.isArrayLiteralExpression(value)) return "[" + value.elements.map(print).join(",") + "]";
  if (ts.isObjectLiteralExpression(value)) {
    const fields = [...value.properties];
    if (fields.every(ts.isPropertyAssignment)) {
      return "{" + fields.map(p =>
        p.name.getText().replace(/^['"]|['"]$/g, "") + ":" + print(p.initializer)).sort().join(",") + "}";
    }
  }
  return printer.printNode(ts.EmitHint.Expression, value, value.getSourceFile());
}

function jsxDefaults(checker: ts.TypeChecker, declaration: ts.Declaration, props: Props) {
  let fn: ts.Node | undefined = ts.isVariableDeclaration(declaration) ? declaration.initializer : declaration;
  // React.forwardRef carries the props type on its call signature but the
  // parameter defaults live on the render function passed to it.
  while (fn && ts.isCallExpression(fn)) fn = fn.arguments[0];
  if (!fn || !ts.isFunctionLike(fn)) return;
  const binding = fn.parameters[0]?.name;
  if (!binding || !ts.isObjectBindingPattern(binding)) return;
  for (const field of binding.elements) {
    if (!field.initializer) continue;
    const key = field.propertyName ?? field.name;
    const prop = ts.isStringLiteral(key) ? key.text : key.getText();
    const name = prop === "readOnly" ? "readonly" : prop;
    if (props.has(name)) props.set(name + " default", defaultValue(checker, field.initializer));
  }
}

function argumentType(checker: ts.TypeChecker, type: ts.Type): string {
  // A port can change the values behind a shared scalar alias (e.g. Locale).
  let flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
  if (type.isUnion() && type.types.every(t => t.isLiteral() || t.flags &
      (ts.TypeFlags.BooleanLike | ts.TypeFlags.String | ts.TypeFlags.Number | ts.TypeFlags.Null | ts.TypeFlags.Undefined))) {
    flags |= ts.TypeFormatFlags.InTypeAlias;
  }
  return checker.typeToString(type, undefined, flags);
}

function recordArguments(checker: ts.TypeChecker, props: Props, name: string, type: ts.Type) {
  const signatures = new Set<string>();
  for (const part of type.isUnion() ? type.types : [type]) {
    for (const signature of part.getCallSignatures()) {
      const args = signature.parameters.map(parameter => {
        const declaration = parameter.valueDeclaration;
        const rest = declaration && ts.isParameter(declaration) && declaration.dotDotDotToken;
        const optional = declaration && ts.isParameter(declaration) && checker.isOptionalParameter(declaration);
        return (rest ? "..." : optional ? "?" : "") + argumentType(checker, checker.getTypeOfSymbol(parameter));
      });
      signatures.add("(" + args.join(", ") + ")");
    }
  }
  if (signatures.size) props.set(name + " args", [...signatures].sort().join(" | "));
}

// Follow the package entry point, including re-exports from the React catalog.
// Inspect the actual call signature (including forwardRef), not a filename or
// an assumed FooProps alias. Exclude inherited DOM props and ref plumbing.
function jsxProps(checker: ts.TypeChecker, componentName: string, component: ts.Type, inputs?: Props): Props {
  const props: Props = new Map();
  for (const signature of [...component.getCallSignatures(), ...component.getConstructSignatures()]) {
    const parameter = signature.parameters[0];
    if (!parameter) continue;
    const type = checker.getTypeOfSymbol(parameter);
    for (const branch of type.isUnion() ? type.types : [type]) {
      for (const field of branch.getProperties()) {
        if (["ref", "key", "children", "className"].includes(field.name)) continue;
        const name = field.name === "readOnly" ? "readonly" : field.name;
        // Canvas declares the shared figure inputs. Include those declarations
        // in the comparison, along with the props defined in the JSX sources.
        const own = field.declarations?.find(d =>
          !d.getSourceFile().isDeclarationFile || /\/diagram-canvas\/dist\//.test(d.getSourceFile().fileName)
        );
        if (!own) {
          // Angular explicitly forwards some native inputs (aria-label, disabled, etc.).
          if (inputs?.has(name) && !props.has(name)) props.set(name, "native");
          continue;
        }
        if (ts.isPropertySignature(own) && own.type?.kind === ts.SyntaxKind.NeverKeyword) continue;
        const declared = ts.isPropertySignature(own) && own.type
          ? checker.getTypeFromTypeNode(own.type)
          : checker.getTypeOfSymbol(field);
        const required = !(field.flags & ts.SymbolFlags.Optional) && !type.isUnion();
        recordProp(checker, props, componentName, name, declared, required);
      }
    }
  }
  return props;
}

// The site's action and navigation records are also part of the public API.
// Inspect one level so recursive service.items never re-enters ChromeAction.
const records = new Set(["AppChrome.nav", "AppChrome.services", "NavRail.items", "IdentityMenu.actions"]);

function recordProp(checker: ts.TypeChecker, props: Props, component: string, name: string, type: ts.Type, required: boolean) {
  props.set(name, (required ? "required " : "") + shape(checker, type));
  recordArguments(checker, props, name, type);
  if (!records.has(component + "." + name)) return;
  const item = checker.getIndexTypeOfType(checker.getNonNullableType(type), ts.IndexKind.Number);
  for (const member of item?.getProperties() ?? []) {
    const domain = shape(checker, checker.getTypeOfSymbol(member));
    props.set(name + "[]." + member.name, (member.flags & ts.SymbolFlags.Optional ? "" : "required ") + domain);
    recordArguments(checker, props, name + "[]." + member.name, checker.getTypeOfSymbol(member));
  }
}

// Compare public scalar domains as well as names. Preact signals wrap the same
// scalar. Renderable content, framework event objects and opaque model types
// have framework-specific representations.
function shape(checker: ts.TypeChecker, type: ts.Type): string {
  const parts = type.isUnion() ? type.types : [type];
  const kinds = new Set<string>();
  for (const part of parts) {
    if (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) continue;
    if (["Signal", "ReadonlySignal", "SignalLike"].includes(part.symbol?.name ?? "")) continue;
    if (part.flags & ts.TypeFlags.BooleanLike) kinds.add("boolean");
    else if (part.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike)) kinds.add(checker.typeToString(part));
    // JSX anchor targets use literal suggestions plus (string & {}).
    else if (part.isIntersection() && checker.isTypeAssignableTo(part, checker.getStringType()) &&
      checker.isTypeAssignableTo(checker.getStringType(), part)) kinds.add("string");
    else if (part.getCallSignatures().length) kinds.add("callback");
    else if (checker.isArrayType(part)) kinds.add("array");
    else return "content";
  }
  if (kinds.has("string")) {
    for (const kind of kinds) if (kind.startsWith('"')) kinds.delete(kind);
  }
  return [...kinds].sort().join("|") || "content";
}

function angularProps(checker: ts.TypeChecker, declaration: ts.ClassDeclaration, slots: Set<string>): Props {
  const props: Props = new Map();
  const outputs = new Map<string, string>();
  for (const decorator of ts.getDecorators(declaration) ?? []) {
    const call = decorator.expression;
    if (!ts.isCallExpression(call) || call.expression.getText() !== "Component") continue;
    const options = call.arguments[0];
    if (!options || !ts.isObjectLiteralExpression(options)) continue;
    for (const property of options.properties) {
      if (!ts.isPropertyAssignment(property) || property.name.getText() !== "template") continue;
      if (!ts.isStringLiteralLike(property.initializer)) continue;
      const selections = property.initializer.text.matchAll(/<ng-content\s+[^>]*?\bselect\s*=\s*(["'])\[slot\s*=\s*(?:["'])?([\w-]+)(?:["'])?\]\1/g);
      for (const [, , name] of selections) slots.add(name!);
    }
  }
  for (const member of declaration.members) {
    if (!member.name || !ts.canHaveDecorators(member)) continue;
    for (const decorator of ts.getDecorators(member) ?? []) {
      const call = decorator.expression;
      if (!ts.isCallExpression(call)) continue;
      const kind = call.expression.getText();
      if (!["NgInput", "Input", "Output"].includes(kind)) continue;
      const arg = call.arguments[0];
      const options = arg && ts.isObjectLiteralExpression(arg) ? arg.properties : [];
      const option = (name: string) => {
        const prop = options.find(p => p.name?.getText() === name);
        return prop && ts.isPropertyAssignment(prop) ? prop.initializer : undefined;
      };
      const aliasArg = option("alias") ?? arg;
      const alias = aliasArg && ts.isStringLiteral(aliasArg) ? aliasArg.text : member.name.getText();
      if (alias === "class") continue;
      if (kind === "Output") {
        const event = alias.replace(/Event$/, "");
        const key = "on" + event[0]!.toUpperCase() + event.slice(1);
        const emitter = checker.getTypeAtLocation(member.name);
        const payload = checker.getTypeArguments(emitter as ts.TypeReference)[0];
        if (!payload) throw new Error("Cannot resolve output payload for " + declaration.name!.text + "." + alias);
        outputs.set(key, payload.flags & ts.TypeFlags.Void ? "()" : "(" + argumentType(checker, payload) + ")");
      } else {
        const required = option("required")?.kind === ts.SyntaxKind.TrueKeyword;
        recordProp(checker, props, declaration.name!.text, alias, checker.getTypeAtLocation(member.name), required);
        if (ts.isPropertyDeclaration(member) && member.initializer) {
          props.set(alias + " default", defaultValue(checker, member.initializer));
        }
      }
    }
  }
  // Some components expose both a callback and a distinct output (NavRail
  // sends only the ID on its output). Keep both regardless of member order.
  for (const [key, args] of outputs) {
    const hasCallbackInput = props.has(key + " args");
    props.set(key, hasCallbackInput ? "callback" : "output");
    props.set(key + (hasCallbackInput ? " output args" : " args"), args);
  }
  return props;
}

export function readPorts(packages: string): Components[] {
  const files = ports.map(port => join(packages, "components-" + port, "src/index.ts"));
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
    jsx: ts.JsxEmit.ReactJSX, strict: true, skipLibCheck: true, types: [],
    // Angular indexes the Preact export for each figure input. Resolve the
    // shared types from this checkout even when the shard has no sibling dists.
    paths: {
      "@sentropic/design-system-preact": [files[1]!],
      "@sentropic/design-system-carousel-core": [join(packages, "carousel-core/src/index.ts")],
      "@sentropic/diagram-canvas/diagramSceneModel": [join(packages, "diagram-canvas/src/presentation/diagramSceneModel.ts")],
    },
  });
  const checker = program.getTypeChecker();
  const catalogs = files.map((): Components => new Map());
  const projection = new Map<string, Set<string>>();
  // Read Angular first to identify explicitly forwarded native attributes.
  for (const i of [2, 0, 1]) {
    const path = files[i]!;
    const results = catalogs[i]!;
    const entry = program.getSourceFile(path)!;
    for (const exported of checker.getExportsOfModule(checker.getSymbolAtLocation(entry)!)) {
      if (!/^[A-Z]/.test(exported.name)) continue;
      if (exported.declarations?.some(d => ts.isExportSpecifier(d) && (d.isTypeOnly || d.parent.parent.isTypeOnly))) continue;
      const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      const declaration = symbol.valueDeclaration;
      if (!declaration) continue;
      if (ports[i] === "angular") {
        if (ts.isClassDeclaration(declaration) && ts.getDecorators(declaration)?.some(d =>
          ts.isCallExpression(d.expression) && d.expression.expression.getText() === "Component")) {
          const slots = new Set<string>();
          results.set(exported.name, angularProps(checker, declaration, slots));
          projection.set(exported.name, slots);
        }
      } else {
        const component = checker.getTypeOfSymbol(symbol);
        // A Context is callable in React 19 but is not a public component.
        if (component.getProperty("Provider") && component.getProperty("Consumer")) continue;
        if (component.getCallSignatures().length || component.getConstructSignatures().length) {
          const props = jsxProps(checker, exported.name, component, catalogs[2]!.get(exported.name));
          jsxDefaults(checker, declaration, props);
          results.set(exported.name, props);
        }
      }
    }
  }
  // A named projection can satisfy a JSX prop. Angular-only selector aliases
  // are template syntax and explicit inputs still take precedence.
  for (const [component, slots] of projection) {
    const angular = catalogs[2]!.get(component)!;
    for (const name of slots) {
      if (!angular.has(name) && catalogs.slice(0, 2).some(catalog => catalog.get(component)?.has(name))) {
        angular.set(name, "content");
      }
    }
  }
  return catalogs;
}

export function differences(catalogs: Components[]): string[] {
  const gaps: string[] = [];
  const names = new Set(catalogs.flatMap(c => [...c.keys()]));
  for (const name of names) {
    const components = catalogs.map(c => c.get(name));
    const missing = ports.filter((_, i) => !components[i]);
    if (missing.length) gaps.push(name + " missing " + missing.join(","));
    const props = new Set(components.flatMap(c => c ? [...c.keys()] : []));
    for (const prop of props) {
      const domains = components.map(c => c?.get(prop) ?? "-");
      // Angular outputs have no required flag. Keep comparing JSX requiredness
      // across both JSX ports and compare the output's payload separately.
      if (domains[2] === "output") {
        domains[2] = domains[0] === "required callback" && domains[1] === "required callback"
          ? "required callback"
          : "callback";
      }
      const present = domains.filter((_, i) => components[i]);
      if ((present.includes("-") && present.some(v => v !== "-")) ||
          new Set(present.filter(v => v !== "native")).size > 1) {
        gaps.push(name + "." + prop + " " + domains.join(" / "));
      }
    }
  }
  return gaps.sort();
}
