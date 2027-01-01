import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { render, scenes } from './scenes.mjs';
import { measure, inspectPaint } from './measure.mjs';
import { assertEqualCards } from './geometry.mjs';

const dir = 'docs/decisions/r7-converge-final';
const record = process.argv[2] === '--record';
const baseline = process.argv[3];
if (record) assert.ok(baseline && !process.env.CI, 'Reference capture needs the a585bdc79 renders and a local review');
const read = file => readFileSync(file, 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Independent of --record. Each digest comes from c35c71f99 and covers
// every occurrence, including line text, size, weight and baseline.
async function checkGovernance(page) {
  const bundle = await build({
    entryPoints: ['tools/r7-contract/governance.mjs'], bundle: true, write: false,
    platform: 'browser', format: 'iife', globalName: 'governanceProbe', tsconfigRaw: {},
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const drawings = await page.evaluate(font => governanceProbe.measureGovernance(font), font);
  const boxes = {
    1440: '3133cd55abd6b23907008d2f', 390: '7050df0dd9a5b6272a8b967f',
    320: '8f8e5f2eb6b44d2d1b4cf7d6', folded: '1abb3177babc46454b5d840e',
  };
  const routes = {
    1440: 'ce78955766cfb9ed215725cd', 390: '092be76212e8cdb3185b175f',
    320: '4375e3c46340cde552bce73b', folded: 'fbf2731a6cda36e6c62d220f',
  };
  // Captured in this runner with Chromium's --font-render-hinting=none.
  // The folded system and fallback digests include the shared card type sizes.
  const titles = {
    wide: ['acce2143071839bf94b01ad5', '11390d5675430624d3a95528'],
    inter: ['ce89b86e583876c46466c211', '11390d5675430624d3a95528'],
    system: ['869742a298f028732a1610bf', '627cd6d919921ca00091a484'],
    fallback: ['bef6f99fec6a8105ce85a029', '627cd6d919921ca00091a484'],
  };
  const digest = value => hash(JSON.stringify(value)).slice(0, 24);
  assert.equal(drawings.length, 24);
  for (const drawing of drawings) {
    const { name, targetWidth, folded } = drawing;
    const key = folded ? 'folded' : targetWidth;
    const label = 'governance ' + name + ' ' + targetWidth + (folded ? ' folded' : ' open');
    assertEqualCards(label, drawing.cards);
    assert.equal(digest(drawing.boxes), boxes[key], label + ' boxes');
    assert.equal(digest(drawing.titles), titles[name][Number(folded)], label + ' titles');
    assert.equal(digest(drawing.routes), routes[key], label + ' routes');
  }
  console.log('Verified', drawings.length, 'governance layouts against c35c71f99');
}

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
  const probe = await browser.newPage();
  await checkGovernance(probe);
  await probe.close();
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
