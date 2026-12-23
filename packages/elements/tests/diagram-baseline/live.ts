import { mountArchimateHost, type ArchimateLiveHost } from "../support/archimate-host-mount.js";
import type { Draw } from "./compare.js";
import { snapshotFigure } from "./snapshot.js";

/** jsdom measures no frame: the target width drives the layout here. Chromium covers the measured one. */
export const drawLive = (host: ArchimateLiveHost): Draw => async (scene, width, { collapsed }) => {
  const live = await mountArchimateHost(host, { ...scene.live(width, collapsed), targetWidth: width });
  try { return snapshotFigure(live.target.firstElementChild!); } finally { live.unmount(); }
};
