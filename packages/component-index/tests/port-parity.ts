import { join } from "node:path";
import * as ts from "typescript";

const ports = ["react", "preact", "angular"] as const;
type Props = Map<string, string>;
type Components = Map<string, Props>;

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
        const own = field.declarations?.find(d => !d.getSourceFile().isDeclarationFile);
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
  if (!records.has(component + "." + name)) return;
  const item = checker.getIndexTypeOfType(checker.getNonNullableType(type), ts.IndexKind.Number);
  for (const member of item?.getProperties() ?? []) {
    const domain = shape(checker, checker.getTypeOfSymbol(member));
    props.set(name + "[]." + member.name, (member.flags & ts.SymbolFlags.Optional ? "" : "required ") + domain);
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

function angularProps(checker: ts.TypeChecker, declaration: ts.ClassDeclaration): Props {
  const props: Props = new Map();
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
        props.set("on" + event[0]!.toUpperCase() + event.slice(1), "callback");
      } else {
        const required = option("required")?.kind === ts.SyntaxKind.TrueKeyword;
        recordProp(checker, props, declaration.name!.text, alias, checker.getTypeAtLocation(member.name), required);
      }
    }
  }
  return props;
}

export function readPorts(packages: string): Components[] {
  const files = ports.map(port => join(packages, "components-" + port, "src/index.ts"));
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
    jsx: ts.JsxEmit.ReactJSX, strict: true, skipLibCheck: true, types: [],
  });
  const checker = program.getTypeChecker();
  const catalogs = files.map((): Components => new Map());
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
          results.set(exported.name, angularProps(checker, declaration));
        }
      } else {
        const component = checker.getTypeOfSymbol(symbol);
        // A Context is callable in React 19 but is not a public component.
        if (component.getProperty("Provider") && component.getProperty("Consumer")) continue;
        if (component.getCallSignatures().length || component.getConstructSignatures().length) {
          results.set(exported.name, jsxProps(checker, exported.name, component, catalogs[2]!.get(exported.name)));
        }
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
      const present = domains.filter((_, i) => components[i]);
      if ((present.includes("-") && present.some(v => v !== "-")) ||
          new Set(present.filter(v => v !== "native")).size > 1) {
        gaps.push(name + "." + prop + " " + domains.join(" / "));
      }
    }
  }
  return gaps.sort();
}
