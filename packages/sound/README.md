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

## A music

A `Piece` is data: `tracks` (an instrument, its level, its pattern), `sections` (chords, and written parts as short texts), an `opening`, a `form` played again and again, and three `figures` that end it: `won`, `lost`, `done`.
In a part, `|` ends a bar, which must be exactly full. A note is a pitch and a length: `C5q`, `[C5 E5 G5]h`, `rq` for a rest. Lengths are `w h q e t s`, from four beats to a quarter of a beat, `t` a third; a dot adds a half, and a note without a length keeps the one before. `!` is an accent.
In a pattern, a number is a degree of the chord or of the scale, and `a` to `d` are the notes of the chord placed above `low`. In a beat, each sign is an equal part of the bar.
`src/score.ts` documents each field; `tests/frozen.test.ts` has a whole example.

## Rules

- `effect` and `hold` make no sound file inside a frame: one that is not ready yet is left out.
- Every sound is frozen, to the bit, by `tests/frozen.test.ts`; the noise by `tests/random.test.ts`. A change that is heard is a new minor version, said in its notes.
- Code authored for this project is licensed under [Apache-2.0](LICENSE). Code ported from stp-games retains its [MIT licence](LICENSE.MIT). The Mulberry32 generator is covered by [CC0 1.0](LICENSE.CC0-1.0). See [NOTICE](NOTICE) and the [third-party notices](LICENSE.THIRD-PARTY.md).
