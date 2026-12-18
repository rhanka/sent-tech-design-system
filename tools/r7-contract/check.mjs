import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { render, scenes } from './scenes.mjs';
import { measure, inspectPaint } from './measure.mjs';

const dir = 'docs/decisions/r7-converge-final';
const record = process.argv[2] === '--record';
const baseline = process.argv[3];
if (record) assert.ok(baseline && !process.env.CI, 'Reference capture needs the a585bdc79 renders and a local review');
const read = file => readFileSync(file, 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const expected = record ? {} : JSON.parse(read(dir + '/measurements.json'));
const output = { baseline: 'a585bdc795740c10a326bcb45963a1ff17396698', cases: {} };
const font = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64');
const dark = `
  --st-semantic-surface-raised:#162237; --st-semantic-surface-subtle:#202f44;
  --st-component-diagramZone-surface1:#162237; --st-component-diagramZone-surface2:#202f44;
  --st-semantic-text-primary:#f1f5f9; --st-semantic-text-secondary:#cbd5e1;
  --st-semantic-border-strong:#94a3b8; --st-semantic-border-subtle:#536377;
  --st-component-diagramScene-labelSurface:#162237; --st-component-diagramScene-labelText:#f1f5f9;
  --st-component-diagramScene-labelBorder:#94a3b8; --st-component-diagramScene-edgeStroke:#94a3b8;
  --st-component-diagramScene-linkStroke:#e2e8f0; --st-component-diagramScene-linkEmphasisStroke:#93c5fd;
  --st-semantic-feedback-info:#8bbafe;`;

async function mount(page, svg, theme) {
  // The export defines its defaults on svg:root. Inline it with the same
  // selector scope and an embedded font, then override only the dark palette.
  const bg = theme === 'dark' ? '#0c1422' : '#fff';
  const content = svg.replace('svg:root', 'body>svg').replace(/@font-face\{[^}]*\}/, '');
  await page.setContent('<style>body{margin:0;background:' + bg + '}body>svg{display:block;margin:auto}</style>'
    + content + '<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,' + font
    + ') format("woff2");font-weight:100 900}body>svg{--st-font-sans:Inter,sans-serif;'
    + (theme === 'dark' ? dark : '') + '}</style>');
  await page.evaluate(async () => { await document.fonts.ready; });
}

// A valid triangle may still be erased by a shifted SVG mask. Render the
// same page a second time with the heads hidden and check ink at each head.
async function checkVisibleHeads(page, pixels) {
  await page.addStyleTag({ content: '[data-head-for]{visibility:hidden}' });
  const hidden = await page.screenshot({ fullPage: true, animations: 'disabled' });
  const missing = await page.evaluate(async images => {
    const [painted, blank] = await Promise.all(images.map(async image => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + image;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      return ctx;
    }));
    return [...document.querySelectorAll('[data-head-for]')].flatMap(head => {
      const { x, y, width, height } = head.getBoundingClientRect();
      const sample = ctx => ctx.getImageData(Math.floor(x + width / 2) - 1, Math.floor(y + height / 2) - 1, 3, 3).data;
      const ink = sample(painted), background = sample(blank);
      return ink.some((v, i) => v !== background[i]) ? [] : [head.dataset.headFor];
    });
  }, [pixels.toString('base64'), hidden.toString('base64')]);
  assert.deepEqual(missing, [], 'invisible arrowheads');
}

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-color-profile=srgb'] });
const page = await browser.newPage({ deviceScaleFactor: 1 });
const failures = [];
try {
  for (const name of Object.keys(scenes)) for (const width of [1440, 390]) for (const folded of [true, false]) {
    const key = [name, width, folded ? 'folded' : 'open'].join('-');
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const data = output.cases[key] = {};
    for (const version of record ? ['main', 'after'] : ['after']) {
      const before = version === 'main';
      const draw = before ? { ...JSON.parse(read(baseline + '/' + key + '.json')), svg: read(baseline + '/' + key + '.svg') }
        : render(name, width, folded);
      const images = {};
      for (const theme of ['light', 'dark']) {
        try {
          await mount(page, draw.svg, theme);
          const metrics = measure({ name, width, folded }, draw, await page.evaluate(inspectPaint), !before);
          if (theme === 'light') data[version] = { ...metrics, svg: hash(draw.svg), images };
          if (!before && width === 390) {
            assert.deepEqual(metrics.dimensions, output.cases[key.replace('390','1440')].after.dimensions, 'phone resized cards');
          }
          const ref = 'img/' + version + '/' + key + '-' + theme + '.png';
          const pixels = await page.screenshot({ fullPage: true, animations: 'disabled' });
          if (!before) await checkVisibleHeads(page, pixels);
          images[theme] = { ref, hash: hash(pixels) };
          if (record) {
            mkdirSync(dir + '/img/' + version, { recursive: true });
            writeFileSync(dir + '/' + ref, pixels);
          } else {
            assert.equal(images[theme].hash, hash(readFileSync(dir + '/' + ref)), ref + ' changed');
          }
        } catch (error) {
          failures.push(key + ' ' + version + ' ' + theme + ' ' + error.message.slice(0, 240));
        }
      }
    }
    if (!record) {
      try { assert.deepEqual(data.after, expected.cases[key].after); }
      catch (error) { failures.push(key + ' metrics or render changed ' + error.message.slice(0, 160)); }
    }
    console.log(key, data.after?.links, 'links, max detour', data.after?.maxDetour, 'zoom', data.after?.zoom);
  }
} finally {
  await browser.close();
}
if (failures.length) throw new Error(failures.join('\n'));
if (record) writeFileSync(dir + '/measurements.json', JSON.stringify(output, null, 2) + '\n');
else {
  assert.equal(expected.baseline, output.baseline);
  assert.deepEqual(Object.keys(expected.cases), Object.keys(output.cases));
  await import('./trace.mjs');
}
