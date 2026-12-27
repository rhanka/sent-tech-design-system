import type { SceneTheme } from './types.js';
import { FluidMeter, type Step } from './fluidMeter.js';
import type { Level } from './quality.js';
import { SceneRenderer } from './renderer.js';
import type { Scene, SceneInit } from './scene.js';
import type { Renderer3D } from './types.js';

/** What fluid.ts and scaled.ts share: the pixels and the lights follow a list of steps, and the step is kept for each game. */
export class SteppedRenderer extends SceneRenderer {
  declare protected readonly meter: FluidMeter;
  /** The level of the current shaders. Set by `setupSolid`, which the constructor of the parent calls: no first value here. */
  declare protected linked: Level;

  constructor(gl: WebGL2RenderingContext, init: SceneInit, scene?: Scene, steps?: readonly Step[]) {
    super(gl, init, scene, new FluidMeter(init.name, init.level, init.memory, steps));
  }

  override setImage(image: SceneInit['image']): boolean {
    this.meter.image = image;
    return this.changeSolid();
  }

  override record(draw: (r3: Renderer3D) => void, theme: SceneTheme, reducedMotion: boolean): boolean {
    const { scene, meter } = this;
    scene.settled = meter.settled;
    scene.busy = false;
    const changed = super.record(draw, theme, reducedMotion);
    meter.busy = scene.busy;
    // A device is judged by the frames that it draws.
    return changed || !scene.settled;
  }

  protected override setupSolid() {
    this.linked = this.level;
    super.setupSolid();
  }

  /** Without new shaders when only the number of pixels changes. */
  protected override changeSolid(): boolean {
    if (this.failure === undefined && this.linked !== this.level) return super.changeSolid();
    this.shown = null;
    return true;
  }
}
