# @sentropic/sound

Music written as data, and short sounds, all computed on the device with Web Audio. No audio file, no dependency, no network, no storage.

```ts
import { createEngine, type Effect, type Piece } from '@sentropic/sound/engine';

const engine = createEngine(audioContext, { effects, held, pieces }); // your sounds, and a function that gives a music by its name
engine.open('garden');        // prepares a music, from its beginning
engine.play();                // plays; engine.pause(cut?) keeps its place, engine.close() leaves
engine.setTension(0.4);       // from 0 to 1, how lively
engine.setPulse(clock);       // follows the clock of a game; engine.beat is the beat heard now
engine.effect('tap', 0, 3, 0.5); // a short sound: its delay, its note, how hard it is hit, from 0 to 1
engine.hold('motor', 0.5, 1); // a sound that lasts, for as long as it is told
engine.end('won');         // a short phrase, or the effect `win` or `end` without music
engine.setVolumes(0.4, 0.6);  // the music, the effects
```

| Entry | What it gives |
| --- | --- |
| `./engine` | `createEngine`, and the types `Engine`, `Sounds`, `Effect`, `Ending`, `Piece`, `Figure`, `Beat`, `Pulse` |
| `./instruments` | `INSTRUMENTS`, `InstrumentId` |
| `./notes` | names of notes, chords and modes to numbers |
| `./score` | the format of a music (`Piece`, `Track`, `Section`, `Step`), and what reads it |
| `./synthesis` | what makes an effect: `samplesFor`, `addPartials`, `addNoise`, `addGlide`, `addRoom`, `loopOf`, `noiseLoop`, `finish`, `RATE` |
| `./testing` | an audio context in plain numbers, for tests without a browser |

`mixer`, `player`, `samples` and `random` are inside, and are not entries.

## External effects

Since 0.1.2, a game can send a voice or a shared output through the same effects volume, compressor and ceiling as `engine.effect`.

```ts
const output = audioContext.createGain();
const detach = engine.connectEffect(output); // once, for all the rounds
// Connect the game's voices to output. The game starts, fades and stops them.
detach(); // when the output is retired; safe to repeat, even after engine.close()
```

- Use the engine's own context. A different context raises `InvalidAccessError`. A closed audio context raises `InvalidStateError`.
- A route lasts until the game calls the cleanup function, the source fires `ended`, or the audio context closes. It stays through `pause` (including a cut), `open`, `end` and `close`, so an output that the game keeps needs no new call in the next round.
- These methods act only on the engine's own sounds. The game silences its own voices: fade or stop them along with `pause`, `open`, `end` and `close`.
- Another call with the same node connects it again, after `output.disconnect()` for example, and returns the same cleanup function. A route that is still there is not doubled. After a cleanup, a new call makes a new route, which the old cleanup cannot remove.
- Connect a one-shot source before its `start`, so that its `ended` event removes the route. A shared output such as a `GainNode` never fires `ended`: detach it when retiring it.
- The engine never replaces `onended`, stops the source or disconnects its other outputs. The game counts these voices separately from `engine.voices`.
- `close` leaves the round and keeps the engine reusable. As for built-in effects, `setVolumes(music, 0)` fades the effects bus to silence with a 20 ms time constant. It leaves the route connected.

To check the rendered samples in this repository, build the workspace and run `npm --workspace @sentropic/sound run test:offline` with `CHROME_BIN` pointing to Chrome or Chromium. It uses Web Audio's `OfflineAudioContext` without speakers or audio files.

## A music

A `Piece` is data: `tracks` (an instrument, its level, its pattern), `sections` (chords, and written parts as short texts), an `opening`, a `form` played again and again, and three `figures` that end it: `won`, `lost`, `done`.
In a part, `|` ends a bar, which must be exactly full. A note is a pitch and a length: `C5q`, `[C5 E5 G5]h`, `rq` for a rest. Lengths are `w h q e t s`, from four beats to a quarter of a beat, `t` a third; a dot adds a half, and a note without a length keeps the one before. `!` is an accent.
In a pattern, a number is a degree of the chord or of the scale, and `a` to `d` are the notes of the chord placed above `low`. In a beat, each sign is an equal part of the bar.
`src/score.ts` documents each field; `tests/frozen.test.ts` has a whole example.

## Rules

- `effect` and `hold` make no sound file inside a frame: one that is not ready yet is left out.
- Every sound is frozen, to the bit, by `tests/frozen.test.ts`; the noise by `tests/random.test.ts`. A change that is heard is a new minor version, said in its notes.
- The engine is licensed under [MIT](LICENSE). The Mulberry32 generator is covered by [CC0 1.0](LICENSE.CC0-1.0) and credited in [the third-party notices](LICENSE.THIRD-PARTY.md).
