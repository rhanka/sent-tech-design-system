// Minimal local `role` table so `draw.cjs` can load without the staged
// bench content (RECIPE §1: "Do not copy cases.cjs (it reads staged case
// content)"). Only `role` is exported; `stepCard`/`component`/`dataCard`
// are never called by the RD-03 builder. Values are copied verbatim from
// the `role` map in the revision `cases.cjs`.
const role = {
  external: ['#546579', '#edf1f5'],
  backend: ['#166351', '#e8f4ef'],
  database: ['#11697b', '#e4f2f5'],
  security: ['#805027', '#fbf0df'],
  cloud: ['#665398', '#f1edf9'],
  messagebus: ['#944a4f', '#faecee'],
  frontend: ['#285e91', '#e9f1fa'],
  emphasis: ['#14645b', '#e8f3ef'],
  default: ['#5a6a7a', '#f0f3f6']
};
module.exports = { role };
