import { findNearestNodeId } from "../../src/scene";
import { cursorToWorld } from "./pickingBackendAgnostic-fixture1";

export function worldToCursor(canvas, camera, worldX, worldY) {
  const rectWidth = canvas.width;
  const rectHeight = canvas.height;
  return {
    x: (worldX - camera.x) * camera.zoom + rectWidth / 2,
    y: (worldY - camera.y) * camera.zoom + rectHeight / 2,
  };
}

export const PICK_RADIUS = 16;

export function pickAt(payload, canvas, camera, cssX, cssY) {
  const world = cursorToWorld(canvas, camera, cssX, cssY);
  const maxDistance = PICK_RADIUS * world.scale;
  return findNearestNodeId(payload, world.x, world.y, maxDistance);
}
