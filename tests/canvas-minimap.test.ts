import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  freeMinimapViewportRect,
  minimapFollowDelta,
  viewportWorldCenter,
} from "../src/renderer/src/minimap";

const SRC = resolve(import.meta.dirname, "../src/renderer/src");

describe("canvas minimap", () => {
  it("centers the free-map viewport rect on the real canvas center", () => {
    const camera = { tx: -100, ty: -50, scale: 2, width: 800, height: 600 };
    expect(viewportWorldCenter(camera)).toEqual({ x: 250, y: 175 });
    expect(
      freeMinimapViewportRect(camera, { width: 176, height: 88 }, { s: 0.5, camX: 200, camY: 100 }),
    ).toEqual({ left: 13, top: 6.5, width: 200, height: 150 });
  });

  it("follows the canvas center rather than its top-left corner", () => {
    const camera = { tx: -400, ty: -300, scale: 1, width: 800, height: 600 };
    expect(
      minimapFollowDelta(camera, { width: 176, height: 88 }, { s: 0.1, camX: 400, camY: 300 }),
    ).toEqual({ x: 400, y: 300 });
    expect(
      minimapFollowDelta(camera, { width: 176, height: 88 }, { s: 0.1, camX: 800, camY: 600 }),
    ).toBeNull();
  });

  it("keeps the minimap visible above the canvas panels on narrow canvases", async () => {
    const css = await readFile(resolve(SRC, "style.css"), "utf8");
    const minimap = css.slice(
      css.indexOf(".minimap {"),
      css.indexOf(".viewport.picking .minimap {"),
    );
    expect(minimap).toMatch(/z-index:\s*6;/);
    const narrow = css.slice(
      css.indexOf("@container (max-width: 800px)"),
      css.indexOf("/* one transform"),
    );
    expect(narrow).not.toMatch(/\.viewport\.picking \.minimap\s*\{[^}]*display:\s*none/);
    expect(narrow).toMatch(/\.viewport\.picking \.minimap\s*\{[^}]*bottom:\s*150px;/);
  });

  it("reserves a caption strip below the map's drawable area", async () => {
    const css = await readFile(resolve(SRC, "style.css"), "utf8");
    expect(css).toMatch(/\.mm-surface\s*\{[^}]*inset:\s*0 0 22px;/);
  });

  it("resets the map camera when the active story changes", async () => {
    const canvas = await readFile(resolve(SRC, "components/session-canvas.vue"), "utf8");
    expect(canvas).toMatch(
      /store\.activeBackend,\s*store\.activeCanvasTabId,\s*activeCanvasTab\.value\?\.rootId/,
    );
    expect(canvas).toMatch(/mmZoom\.value = null;\s*mmCam\.value = \{ x: 0, y: 0 \};/);
  });
});
