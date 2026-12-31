export interface MinimapPoint {
  x: number;
  y: number;
}

export interface CanvasCamera {
  tx: number;
  ty: number;
  scale: number;
  width: number;
  height: number;
}

export interface MinimapSize {
  width: number;
  height: number;
}

export interface FreeMinimapGeometry {
  s: number;
  camX: number;
  camY: number;
}

/** World coordinate at the center of the canvas viewport. */
export function viewportWorldCenter(camera: CanvasCamera): MinimapPoint {
  return {
    x: (camera.width / 2 - camera.tx) / camera.scale,
    y: (camera.height / 2 - camera.ty) / camera.scale,
  };
}

export interface MinimapViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The orange viewport rect in a cursor-anchored, zoomed-in minimap. */
export function freeMinimapViewportRect(
  camera: CanvasCamera,
  map: MinimapSize,
  geometry: FreeMinimapGeometry,
): MinimapViewportRect {
  const center = viewportWorldCenter(camera);
  const width = (camera.width / camera.scale) * geometry.s;
  const height = (camera.height / camera.scale) * geometry.s;
  return {
    left: map.width / 2 + (center.x - geometry.camX) * geometry.s - width / 2,
    top: map.height / 2 + (center.y - geometry.camY) * geometry.s - height / 2,
    width,
    height,
  };
}

/** Distance from the map camera to the viewport center when it leaves the middle band. */
export function minimapFollowDelta(
  camera: CanvasCamera,
  map: MinimapSize,
  geometry: FreeMinimapGeometry,
): MinimapPoint | null {
  const center = viewportWorldCenter(camera);
  const mx = map.width / 2 + (center.x - geometry.camX) * geometry.s;
  const my = map.height / 2 + (center.y - geometry.camY) * geometry.s;
  const outside =
    mx < map.width * 0.28 ||
    mx > map.width * 0.72 ||
    my < map.height * 0.28 ||
    my > map.height * 0.72;
  return outside ? { x: center.x - geometry.camX, y: center.y - geometry.camY } : null;
}
