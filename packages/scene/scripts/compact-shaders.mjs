import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const files = ['canvas.js', 'scaled.js', 'shaders.js', 'testing.js'];

// Keep preprocessor lines and uniform declarations line-based. GLSL treats
// adjacent + or - signs differently, so preserve any space between them.
const compact = (source) => source
  .replace(/\/\*[\s\S]*?\*\/|[ \t]*\/\/[^\n]*/g, '')
  .replace(/^[ \t]+/gm, '')
  .replace(/\n{2,}/g, '\n')
  .replace(/^[^#\n]*$/gm, (line) => line
    .replace(/ *([*/=<>?:,;{}()|&!]) */g, '$1')
    .replace(/(?<![-+]) *([-+]) *(?![-+ ])/g, '$1'));

for (const file of files) {
  const path = new URL(`../dist/${file}`, import.meta.url);
  const input = readFileSync(path, 'utf8');
  const ast = ts.createSourceFile(file, input, ts.ScriptTarget.ESNext);
  const edits = [];

  function visit(node) {
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const first = ts.isTemplateExpression(node) ? node.head : node;
      // shaders.js also contains GLSL fragments assembled with interpolation.
      if (first.text.startsWith('#version ') || file === 'shaders.js') {
        const parts = ts.isTemplateExpression(node) ? [first, ...node.templateSpans.map(({ literal }) => literal)] : [first];
        for (const part of parts) {
          const start = part.getStart(ast) + 1;
          const end = part.end - (part.kind === ts.SyntaxKind.TemplateHead || part.kind === ts.SyntaxKind.TemplateMiddle ? 2 : 1);
          edits.push({ start, end, text: compact(input.slice(start, end)) });
        }
      }
      return;
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  if (!edits.length) throw new Error(`No shader templates found in ${file}`);
  let output = input;
  for (const { start, end, text } of edits.reverse()) output = output.slice(0, start) + text + output.slice(end);
  writeFileSync(path, output);
}
