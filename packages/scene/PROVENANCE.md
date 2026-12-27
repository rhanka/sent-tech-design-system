# Source provenance

The package is distributed under [Apache-2.0](LICENSE). The extraction is based on [rhanka/stp-games at `c3e1331656d0937c7cfd42728563276a21705e45`](https://github.com/rhanka/stp-games/tree/c3e1331656d0937c7cfd42728563276a21705e45). The [upstream MIT notice](LICENSE.STP-GAMES-MIT) is retained for its original material. The engine sources were compared to the pinned Git blobs. The reviewed prepared split supplied the standalone module adaptations and test fixtures. Import paths were updated for emitted ESM where needed.

## Engine files

| Package source | Pinned stp-games source | Git blob | Adaptation beyond import paths and comments |
| --- | --- | --- | --- |
| `src/atlas.ts` | `src/gl/atlas.ts` | `281f442b3693ff97231bfe3861c337f11cfd69ec` | Optional font fallbacks. |
| `src/bake.ts` | `src/gl3d/bake.ts` | `4747b1cb3d8c9e5583f5543e24af55370cb772f1` | Geometry-only import closure. |
| `src/camera.ts` | `src/gl3d/camera.ts` | `25304af3945e95f4e597aa14c97b010c25616b8a` | — |
| `src/canvas.ts` | `src/gl/renderer.ts` | `f4f4276ec102069c9f885d4e8de9e09008ce0c19` | Inject palette and optional quality storage. |
| `src/color.ts` | `src/gl/color.ts` | `aed52df509b3837262da2dd3bcab68b9c3270c81` | — |
| `src/faces.ts` | `src/gl3d/faces.ts` | `a1d753db8b3b371e9557fe9fbe83ff721f7053b7` | — |
| `src/flat.ts` | `src/gl/types.ts` | `44a843ff8c76a8e8c789fa46d08d8edc91819876` | Canvas palette and optional fonts. |
| `src/fluid.ts` | `src/gl3d/fluid.ts` | `450bfbf2596ee07b1d82468bdc7fd99c4ea5ecf2` | Caller palette; overlay shaders are module internals. |
| `src/fluidMeter.ts` | `src/gl3d/fluidMeter.ts` | `93cbb488bea3bc86350a7eeaa6b5d61cc62bd1b6` | Caller-owned quality storage and key. |
| `src/geometry.ts` | `src/gl3d/geometry.ts` | `78d6e2a0d555a55d41785825398cc6668bace583` | — |
| `src/hazards.ts` | `src/gl3d/hazards.ts` | `382a9c5dfe0ed1ffd75757859e44e029f70bfe48` | Inline original burst curve from `src/core/rhythm.ts`. |
| `src/loft.ts` | `src/gl3d/loft.ts` | `45c4220e74cec11351ba2df17581603b6e7bbbe1` | Keep the cap reversal ES2022-compatible. |
| `src/materials.ts` | `src/gl3d/materials.ts` | `b30420b9ec25c5363ceb3e5e5f0d49217f3baacc` | — |
| `src/matrix.ts` | `src/gl3d/matrix.ts` | `6779479be69f24d71bd891b670452f936e3ff505` | — |
| `src/moods.ts` | `src/gl3d/moods.ts` | `25c34df597875cd7934f4ee1f01c6d9c84385f5b` | Caller palette; Khronos attribution. |
| `src/offscreen.ts` | `src/gl3d/offscreen.ts` | `3dc361ca558aa06dc9d0fbe505b653127f00d1ed` | — |
| `src/options.ts` | `src/gl/options.ts` | `30c323345149dc82e116c85bec895b6b6409916e` | — |
| `src/picking.ts` | `src/gl3d/picking.ts` | `411ee8111896eeb68f4ea82c61801a75c1ea1905` | — |
| `src/plate.ts` | `src/gl3d/plate.ts` | `39406999eeecd97fe8f93231df2c84204039a581` | — |
| `src/program.ts` | `src/gl/program.ts` | `a3013afa1f5573ac81249dc8be57eea3672e425d` | — |
| `src/quality.ts` | `src/gl3d/quality.ts` | `be1a4e2cf308adb4ec4a986fe1d9045da1571798` | Caller-owned quality storage; no browser storage lookup. |
| `src/random.ts` | `src/core/random.ts` | `84e1641b900d7623a6f133a86832b1fd016f4d85` | Visual noise only. `createRandom` uses Mulberry32 (CC0-1.0). |
| `src/renderer.ts` | `src/gl3d/renderer.ts` | `73faa17e02ef47832f7e0d4093e64147e42bdc12` | Caller palette and quality storage. |
| `src/scaled.ts` | `src/gl3d/scaled.ts` | `765861f37964b1701b80423d57a9af9fb45baee7` | — |
| `src/scene.ts` | `src/gl3d/scene.ts` | `b28547a183392faa75654bc9e9a85437193d43c8` | Caller palette and storage contract. |
| `src/shaders.ts` | `src/gl3d/shaders.ts` | `fa696cd04a78a2fd80af884739a2a9d8855fe70d` | Khronos attribution. Build compacts GLSL for distribution. |
| `src/shadows.ts` | `src/gl3d/shadows.ts` | `ab0b51f6e3a911e9c5f3762651d7444f5faa0930` | — |
| `src/shapes.ts` | `src/gl3d/shapes.ts` | `6b09730c5dbaa5a01f5a871a22b0ae18d7e0ff10` | — |
| `src/solid.ts` | `src/gl3d/solid.ts` | `156171cc90ce97faf2704454bfb69bf12c306529` | — |
| `src/stage.ts` | `src/gl3d/stage.ts` | `cade46c561dcc67fd1d5fd2ddaaa8faa1d662fe2` | — |
| `src/stepped.ts` | `src/gl3d/stepped.ts` | `39a013611ab80c91e05ff99aa65516c4e62932fc` | Caller palette and quality storage. |
| `src/stuffs.ts` | `src/gl3d/stuffs.ts` | `f6631fc2f407abe4d4e5aad7ceab28e5a216923e` | — |
| `src/surfaces.ts` | `src/gl3d/surfaces.ts` | `8eb35917692702ba4d09a72672bf8c45f85bedc6` | — |
| `src/testing.ts` | `src/gl3d/testing.ts` | `dd65e7238d7a57dc1cc15d1f6e5be6b866f1157e` | Standalone recording fixture and draw contract. |
| `src/theme.ts` | `src/gl3d/theme.ts` | `977f1cb0d5538d31d3a54995463a6ceed83fcf5e` | — |
| `src/turning.ts` | `src/gl3d/turning.ts` | `b72d50e4b549e3e9708728003ebb08099d152568` | — |
| `src/types.ts` | `src/gl3d/types.ts` | `cafee6480ab91cd69131689ce83bf261cb3418c9` | RGBA from `src/gl/types.ts` and the scene palette contract. |

The rewritten PBR Neutral curve in `src/shaders.ts` and `src/moods.ts` is based on [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/blob/f5dc101149fc5c85c0f9852fe2ba438853e8a7d1/PBR_Neutral/pbrNeutral.glsl), Copyright 2024 The Khronos Group, Inc., under Apache-2.0. The scene adds its exposure, saturation and vignette handling around the curve. `src/random.ts` retains the [Mulberry32 dedication](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c) by Tommy Ettinger and ships the [CC0-1.0 text](LICENSE.CC0-1.0).

## Tests

Paths under `src/` in this table refer to the pinned stp-games commit. The remaining fixtures are from the prepared `.h2a/scene-package/tests/` split.

| Package test or helper | Origin |
| --- | --- |
| `tests/alone.test.ts` | `.h2a/scene-package/tests/alone.test.ts` |
| `tests/atlas.test.ts` | `src/gl/atlas.test.ts`, adapted through the split |
| `tests/camera.test.ts` | `src/gl3d/camera.test.ts`, adapted through the split |
| `tests/canvas.test.ts` | `src/gl/renderer.test.ts`, adapted through the split |
| `tests/context.ts` | `src/gl3d/testContext.ts`, adapted through the split |
| `tests/figures.test.ts` | `.h2a/scene-package/tests/figures.test.ts` |
| `tests/fill.ts` | `src/gl3d/testFill.ts`, adapted through the split |
| `tests/fluid.test.ts` | `src/gl3d/fluid.test.ts`, adapted through the split |
| `tests/fluidMeter.test.ts` | `src/gl3d/fluidMeter.test.ts`, adapted through the split |
| `tests/geometry.test.ts` | `src/gl3d/geometry.test.ts`, adapted through the split |
| `tests/hazards.test.ts` | `.h2a/scene-package/tests/hazards.test.ts` |
| `tests/materials.test.ts` | `src/gl3d/materials.test.ts`, adapted through the split |
| `tests/matrix.test.ts` | `src/gl3d/matrix.test.ts`, adapted through the split |
| `tests/memory.test.ts` | `.h2a/scene-package/tests/memory.test.ts` |
| `tests/moods.test.ts` | `src/gl3d/moods.test.ts`, adapted through the split |
| `tests/offscreen.test.ts` | `.h2a/scene-package/tests/offscreen.test.ts` |
| `tests/picking.test.ts` | `.h2a/scene-package/tests/picking.test.ts` |
| `tests/quality.test.ts` | `src/gl3d/quality.test.ts`, adapted through the split |
| `tests/random.test.ts` | `src/core/random.test.ts`, adapted through the split |
| `tests/renderer.test.ts` | `src/gl3d/renderer.test.ts`, adapted through the split |
| `tests/scaled.test.ts` | `src/gl3d/scaled.test.ts`, adapted through the split |
| `tests/scene.test.ts` | `src/gl3d/scene.test.ts`, adapted through the split |
| `tests/shaders.test.ts` | `src/gl3d/shaders.test.ts`, adapted through the split |
| `tests/shadows.test.ts` | `src/gl3d/shadows.test.ts`, adapted through the split |
| `tests/shapes.test.ts` | `src/gl3d/shapes.test.ts`, adapted through the split |
| `tests/solid.test.ts` | `.h2a/scene-package/tests/solid.test.ts` |
| `tests/stage.test.ts` | `.h2a/scene-package/tests/stage.test.ts` |
| `tests/surfaces.test.ts` | `src/gl3d/surfaces.test.ts`, adapted through the split |
| `tests/theme.test.ts` | `.h2a/scene-package/tests/theme.test.ts` |
| `tests/theme.ts` | `.h2a/scene-package/tests/theme.ts` |

The engine archive contains procedural code and declarations. The game objects, fonts, models, texture files, audio, tile hash and labyrinth scatter stay in stp-games. The distribution shader build follows the whitespace and GLSL comment treatment in the pinned `src/shell/build/shaders.ts`, with template parsing and output handling implemented in this workspace.
