# @sentropic/scene

WebGL2 rendering for procedural 3D scenes and 2D overlays. The engine provides cameras, geometry, materials, lighting, shadows, picking and adaptive rendering. It has no runtime dependencies.

## Draw a scene

```ts
import { createPerspectiveCamera } from '@sentropic/scene/camera';
import { GLRenderer } from '@sentropic/scene/canvas';
import { hex } from '@sentropic/scene/color';
import { SceneRenderer } from '@sentropic/scene/renderer';
import type { SceneTheme } from '@sentropic/scene/types';

export function mountScene(canvas: HTMLCanvasElement) {
  const theme: SceneTheme = {
    background: hex(0xf4f2ed),
    inverse: hex(0x22252b),
    raised: hex(0xffffff),
    dark: false,
  };
  const view = { width: 480, height: 320 };
  const camera = createPerspectiveCamera(view, { target: [0, 0, 0], distance: 6 });
  const renderer = new GLRenderer(canvas, {
    view,
    theme,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    scene: SceneRenderer,
    onLost() {},
    onRestore: () => draw(),
  });

  function draw() {
    renderer.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
    renderer.frame(
      (flat) => flat.text('Scene', 240, 24, 16, theme.inverse),
      (scene) => {
        scene.begin(camera);
        scene.material('varnish');
        scene.box(0, 0, 0, 1, 1, 1, theme.raised);
      },
    );
  }

  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  return () => {
    observer.disconnect();
    renderer.dispose();
  };
}
```

Give the canvas a nonzero CSS size before mounting. Call `frame` when content changes. Each 3D callback should begin with `scene.begin(camera)` and balance its group pushes and pops. Coordinates use metres, a right-handed frame and positive Y up. The 2D overlay uses logical units with an origin at the top left.

The host owns the render loop, context-loss UI and theme changes. After context restoration, draw again. `GLRenderer` requires WebGL2. An `onSimple` callback can observe a fallback to plain shading when lighting cannot initialize.

Since 0.1.1, `GLRenderer` and `GlyphAtlas` use JavaScript private fields for drawing buffers, glyph caches and other internal state. Keep the original instance when calling methods. A reactive proxy used as the method receiver cannot access these fields. In a reactive UI, keep the renderer outside deep reactive state and update its public properties directly.

## Caller-supplied palette

Resolve the colours in your application and pass straight RGBA tuples with channels in `[0, 1]`. Change themes by assigning a new object to `renderer.theme` and drawing again.

| Key | DS mapping | Use |
| --- | --- | --- |
| `background` | `--st-semantic-surface-default` | Default backdrop and 2D clear colour |
| `inverse` | `--st-semantic-surface-inverse` | Default soft shadow colour in light mode |
| `raised` | `--st-semantic-surface-raised` | Available to object and overlay draw functions |
| `dark` | The host's active colour mode | Uses `background` for default soft shadows in dark mode |

The engine retains the supplied object. Applications can add named roles and narrow them in their own theme type. `CanvasTheme` also accepts optional CSS font families `fontFamily`, `titleFamily` and `labelFamily`. The default is `sans-serif`. The engine accepts resolved values, so applications can use the same palette with or without DS tokens.

Keep object definitions in pure TypeScript drawing functions that accept a `Renderer3D` and use named colour roles. Keep theme data in the caller. Pass the palette to `createSolid` when an object uses custom roles. Geometry can be cached outside the frame, and `./testing` can record shapes and triangle counts without WebGL.

## Optional features

Each feature below is optional: without it, every drawing is the same.

A model may carry a picture. Give the baked model an `atlas` image (`Model` of `./scene`): the renderer uploads it to a texture of its own, binds it at `MODEL_ATLAS_UNIT` (`./renderer`) while the model is drawn, and frees the texture when the model is dropped. To sample the picture, declare `uniform sampler2D modelAtlas` in the shader — a subclass of `SceneRenderer` can override `link` to add the declaration — and read it where the model is shaded. The renderer sets that uniform to `MODEL_ATLAS_UNIT` at each frame.

A model may be shared by several stills.

`still` (`./scene`, and `Renderer3D` of `./types`) takes a fifth argument, `translucent`: the model is then drawn with the translucent shapes, after the shadows, instead of with the opaque ones. The shapes inside the model stay opaque. Without the argument, the model is drawn as before.

`LAY_VERTEX` and `LAY_FRAGMENT`, the shaders that `FluidRenderer` (`./fluid`) links to lay a still picture and its depth on the canvas, are exported by `./lay`, with `BACK`, the depth that their fragment text interpolates. `./testing` re-exports the three for the tests that read these texts; `./fluid` does not export them, and `BACK` remains importable from `./fluid` as before.

The `lay` entry is internal and may change.

`ScaledRenderer` (`./scaled`) has a protected `nativePixels(cssWidth, cssHeight, device)`: it gives the pixels of the device, up to what the card refuses (`MAX_RENDERBUFFER_SIZE`), and draws the scene with all of them. A subclass may call it from its own `pixelRatioFor`. While nobody calls it, the pixels are those of the steps, as before.

## Package entry points

Import individual modules through their ESM subpaths. Each subpath includes TypeScript declarations.

| Subpaths | Responsibility |
| --- | --- |
| `./canvas`, `./flat`, `./color`, `./types` | Canvas lifecycle, overlay drawing and renderer contracts |
| `./renderer`, `./scaled`, `./fluid` | Standard rendering and optional stepped renderers for moving cameras or mostly static scenes |
| `./camera`, `./stage`, `./matrix`, `./picking` | Camera placement, projection and pointing |
| `./geometry`, `./shapes`, `./surfaces`, `./faces`, `./loft`, `./turning`, `./plate`, `./options` | Primitives, mesh construction and flat projections |
| `./materials`, `./moods`, `./stuffs`, `./theme`, `./hazards` | Materials, lighting and reusable procedural drawing helpers |
| `./scene`, `./bake`, `./solid`, `./random`, `./testing` | Frame recording, model baking, contact geometry, deterministic visual noise and test tools |
| `./atlas`, `./program`, `./shaders`, `./shadows`, `./offscreen`, `./quality`, `./fluidMeter`, `./stepped` | Lower-level renderer modules |

The renderer adjusts quality as frame cost changes. Call `newRound()` at an application-defined reset point. To retain automatic quality preferences across page loads, pass `memory: { key, store }` using an application-owned key and a store with `getItem` and `setItem`. The stepped renderers use `key.name` for their per-scene preferences. Without a store, preferences are limited to the current page.

## Licence and provenance

Apache-2.0. See [LICENSE](LICENSE), [third-party notices](LICENSE.THIRD-PARTY.md) and [per-file provenance](PROVENANCE.md).
