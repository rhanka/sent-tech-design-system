// Render the built ESM with Chromium's Web Audio implementation. All requests stay in memory.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const dist = new URL('../dist/', import.meta.url);
const modules = new Map(readdirSync(dist).filter((name) => name.endsWith('.js'))
  .map((name) => ['/' + name, readFileSync(new URL(name, dist))]));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname === '/') return request.respond({ contentType: 'text/html', body: '<!doctype html>' });
    const body = modules.get(pathname);
    return body ? request.respond({ contentType: 'text/javascript', body }) : request.abort();
  });
  await page.goto('https://sound.test/');
  const results = await page.evaluate(async () => {
    const { createEngine } = await import('/engine.js');
    const { createMixer, CEILING } = await import('/mixer.js');
    const rate = 24000;
    const context = () => new OfflineAudioContext(1, rate, rate);
    const peak = (data, from = 0, to = 1) => data.subarray(from * rate, to * rate)
      .reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    const render = async (level, volume, mode) => {
      const audio = context();
      const buffer = audio.createBuffer(1, rate, rate);
      buffer.getChannelData(0).fill(level);
      if (mode === 'built-in') {
        const mixer = createMixer(audio);
        mixer.setVolumes(0, volume);
        mixer.effects.play({ buffer, level: 1, rate: 1, at: 0 });
      } else {
        const engine = createEngine(audio, { effects: {}, pieces: () => { throw new Error('No music'); } });
        const source = audio.createBufferSource();
        source.buffer = buffer;
        engine.setVolumes(0, volume);
        const detach = engine.connectEffect(source);
        if (mode === 'twice') engine.connectEffect(source);
        if (engine.voices !== 0) throw new Error('The engine counted an external voice');
        source.start();
        if (mode === 'pause' || mode === 'close') {
          const steps = [
            () => engine[mode](), // The route belongs to the caller: it stays.
            () => source.disconnect(),
            () => { if (engine.connectEffect(source) !== detach) throw new Error('One route has two cleanups'); },
            () => detach(),
            () => { engine.connectEffect(source); detach(); }, // The old cleanup must not affect the new route.
          ];
          const stops = steps.map((_, i) => audio.suspend((i + 1) / 6));
          const rendering = audio.startRendering();
          for (const [i, step] of steps.entries()) {
            await stops[i];
            step();
            await audio.resume();
          }
          return (await rendering).getChannelData(0);
        }
      }
      return (await audio.startRendering()).getChannelData(0);
    };

    const quiet = await render(0.02, 1);
    const double = await render(0.02, 1, 'twice');
    const loud = await render(0.8, 1);
    const reference = await render(0.8, 1, 'built-in');
    const rounds = [];
    for (const mode of ['pause', 'close']) {
      const data = await render(0.02, 1, mode);
      const [before, kept, disconnected, restored, detached, renewed] = Array.from({ length: 6 }, (_, i) => peak(data, (i + 0.4) / 6, (i + 0.9) / 6));
      rounds.push({ mode, before, kept, disconnected, restored, detached, renewed });
    }
    const audio = context();
    const mixer = createMixer(audio);
    const rejected = (node) => {
      try { mixer.connectEffect(node); }
      catch (error) { return error.name; }
      return 'accepted';
    };
    const foreign = rejected(context().createGain());
    const output = audio.createGain();
    const detach = mixer.connectEffect(output);
    output.disconnect();
    detach(); // Web Audio throws InvalidAccessError here, as nothing is connected. The cleanup must not.
    await audio.startRendering();
    return {
      foreign, closed: rejected(output),
      once: peak(quiet), twice: peak(double), muted: peak(await render(0.02, 0), 0.5),
      matches: loud.every((sample, i) => sample === reference[i]),
      compressed: peak(loud, 0.5), overload: peak(await render(20, 1)), ceiling: CEILING, rounds,
    };
  });
  console.log('OfflineAudioContext', results);
  assert.equal(results.foreign, 'InvalidAccessError');
  assert.equal(results.closed, 'InvalidStateError');
  assert.ok(results.once > 0.01);
  assert.equal(results.twice, results.once);
  assert.ok(results.muted < 1e-6);
  assert.ok(results.matches, 'external and built-in effects use the same audio path');
  assert.ok(results.compressed > 0 && results.compressed < 0.8);
  assert.ok(Math.abs(results.overload - results.ceiling) < 1e-6);
  for (const { mode, before, kept, disconnected, restored, detached, renewed } of results.rounds) {
    assert.ok(before > 0.01 && kept > 0.01, `${mode} keeps the route`);
    assert.ok(disconnected === 0 && restored > 0.01, `after ${mode}, a second call restores a route that the caller disconnected`);
    assert.ok(detached === 0 && renewed > 0.01, `after ${mode}, an old cleanup leaves a new route alone`);
  }
} finally {
  await browser.close();
}
