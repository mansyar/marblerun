import { Object3D, Vector2 } from "three";
import * as s from "clay/modeling";

// Baked props for the marble run: collectible star, boost chevron and the three
// gate variants. Materials are assigned at runtime by mesh name (see
// src/game/features.ts), so the bake only carries geometry and names.
//
// Model space: Z up, +X along the course, +Y to the left (three -Z).

s.units("m");
s.detail(22);

function boxAt(name: string, w: number, d: number, h: number, x: number, y: number, z: number): s.Part {
    const p = s.box(name, w, d, h);
    s.at(p, { x, y, z });
    return p;
}

function cylAt(name: string, d: number, h: number, x: number, y: number, z: number): s.Part {
    const p = s.cylinder(name, d, h);
    s.at(p, { x, y, z });
    return p;
}

function sphAt(name: string, d: number, x: number, y: number, z: number): s.Part {
    const p = s.sphere(name, d);
    s.at(p, { x, y, z });
    return p;
}

// --- Collectible star (slab in the XY plane, centred on the origin) ---------

function buildStar(): s.Part {
    const points: Vector2[] = [];
    for (let k = 0; k < 10; k += 1) {
        const angle = Math.PI / 2 + (k * Math.PI) / 5;
        const radius = k % 2 === 0 ? 0.28 : 0.13;
        points.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
    }
    const part = s.extrude("star", s.poly(points, 0, 0.014), 0.085);
    s.at(part, { z: -0.0425 });
    return part;
}

// --- Boost chevron (flat arrow pointing +X, facing up) ----------------------

function buildChevron(): s.Part {
    const pts: Vector2[] = [
        new Vector2(0.24, 0),
        new Vector2(-0.04, 0.27),
        new Vector2(-0.2, 0.27),
        new Vector2(0.06, 0),
        new Vector2(-0.2, -0.27),
        new Vector2(-0.04, -0.27),
    ];
    return s.extrude("chevron", s.poly(pts, 0, 0.01), 0.028);
}

// --- Start gate -------------------------------------------------------------

function buildStartGate(): s.Part {
    const parts: s.Part[] = [
        cylAt("sgPostL", 0.15, 1.72, 0, 0.98, 0),
        cylAt("sgPostR", 0.15, 1.72, 0, -0.98, 0),
        cylAt("sgBaseL", 0.34, 0.14, 0, 0.98, 0),
        cylAt("sgBaseR", 0.34, 0.14, 0, -0.98, 0),
        boxAt("sgBeam", 0.16, 2.36, 0.16, 0, 0, 1.74),
        sphAt("sgCapL", 0.25, 0, 0.98, 1.88),
        sphAt("sgCapR", 0.25, 0, -0.98, 1.88),
        sphAt("sgLampL", 0.16, 0, 0.62, 1.62),
        sphAt("sgLampR", 0.16, 0, -0.62, 1.62),
    ];
    return s.group("startGate", ...parts);
}

// --- Checkpoint arch --------------------------------------------------------

function buildCheckpointGate(): s.Part {
    const parts: s.Part[] = [
        cylAt("cpPostL", 0.11, 1.32, 0, 0.98, 0),
        cylAt("cpPostR", 0.11, 1.32, 0, -0.98, 0),
        cylAt("cpBaseL", 0.24, 0.1, 0, 0.98, 0),
        cylAt("cpBaseR", 0.24, 0.1, 0, -0.98, 0),
        boxAt("cpBeam", 0.11, 2.12, 0.1, 0, 0, 1.34),
        sphAt("cpLampL", 0.19, 0, 0.74, 1.22),
        sphAt("cpLampR", 0.19, 0, -0.74, 1.22),
    ];
    return s.group("checkpointGate", ...parts);
}

// --- Finish arch with checkered banner --------------------------------------

function buildFinishArch(): s.Part {
    const parts: s.Part[] = [
        cylAt("finPostL", 0.2, 2.62, 0, 1.14, 0),
        cylAt("finPostR", 0.2, 2.62, 0, -1.14, 0),
        cylAt("finBaseL", 0.42, 0.16, 0, 1.14, 0),
        cylAt("finBaseR", 0.42, 0.16, 0, -1.14, 0),
        boxAt("finBeam", 0.24, 2.56, 0.2, 0, 0, 2.6),
        sphAt("finCapL", 0.3, 0, 1.14, 2.86),
        sphAt("finCapR", 0.3, 0, -1.14, 2.86),
    ];
    const tiles = 8;
    const tileW = 2.16 / tiles;
    for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < tiles; col += 1) {
            const dark = (row + col) % 2 === 0;
            const name = `${dark ? "finTileDark" : "finTileLight"}${row}_${col}`;
            parts.push(boxAt(name, 0.07, tileW + 0.005, 0.21, 0, -1.08 + (col + 0.5) * tileW, 2.05 + row * 0.21));
        }
    }
    return s.group("finishArch", ...parts);
}

// --- Pinball bumper (mushroom cap, outer diameter ~0.32 m) -------------------

function buildBumper(): s.Part {
    const ring = s.torus("bmRing", 0.255, 0.058);
    s.at(ring, { z: 0.135 });
    const parts: s.Part[] = [
        cylAt("bmBase", 0.21, 0.15, 0, 0, 0),
        ring,
        cylAt("bmCap", 0.295, 0.075, 0, 0, 0.19),
        sphAt("bmKnob", 0.16, 0, 0, 0.235),
    ];
    return s.group("bumper", ...parts);
}

// --- Spring jump pad (brass collar + separate popping mint-teal disc) -------

function buildJumpPad(): s.Part {
    const collar = cylAt("jpBase", 0.6, 0.032, 0, 0, 0);
    const pad = cylAt("jpDisc", 0.48, 0.034, 0, 0, 0.024);
    const stripe = s.torus("jpRing", 0.29, 0.028);
    s.at(stripe, { z: 0.048 });
    const discGroup = s.group("jpDiscGroup", pad, stripe);
    return s.group("jumpPad", collar, discGroup);
}

// --- Aerial turbo boost ring (vertical hoop centred on origin, hole along +X)

function buildBoostRing(): s.Part {
    const outer = s.torus("brOuter", 1.9, 0.14);
    const inner = s.torus("brInner", 1.64, 0.06);
    s.at(outer, { ry: 90 });
    s.at(inner, { ry: 90 });
    return s.group("boostRing", outer, inner);
}

// --- Swinging pendulum sweeper gate -----------------------------------------

function buildSweeper(): s.Part {
    const pivotZ = 1.44;
    const rod = cylAt("swRod", 0.065, 1.18, 0, 0, -1.18);
    const paddle = boxAt("swPaddle", 0.13, 0.26, 0.26, 0, 0, -1.37);
    const trim = cylAt("swTrim", 0.19, 0.16, -0.08, 0, -1.24);
    s.at(trim, { x: -0.08, y: 0, z: -1.24, ry: 90 });
    const pivot = s.group("swPivot", rod, paddle, trim);
    s.at(pivot, { x: 0, y: 0, z: pivotZ });

    const parts: s.Part[] = [
        cylAt("swPostL", 0.12, 1.54, 0, 0.98, 0),
        cylAt("swPostR", 0.12, 1.54, 0, -0.98, 0),
        cylAt("swBaseL", 0.26, 0.1, 0, 0.98, 0),
        cylAt("swBaseR", 0.26, 0.1, 0, -0.98, 0),
        boxAt("swBeam", 0.14, 2.18, 0.12, 0, 0, 1.54),
        sphAt("swHub", 0.22, 0, 0, pivotZ - 0.11),
        pivot,
    ];
    return s.group("sweeper", ...parts);
}

// --- Breakable crystal smash wall (scaled along track right/Z at runtime) ---

function buildSmashWall(): s.Part {
    // Unit width = 1.0 m along Y (Three Z after bake), height ~1.15 m along Z (Three Y).
    const parts: s.Part[] = [
        boxAt("smPaneA", 0.09, 0.31, 0.96, 0, -0.32, 0.52),
        boxAt("smPaneB", 0.09, 0.31, 1.04, 0, 0.0, 0.52),
        boxAt("smPaneC", 0.09, 0.31, 0.96, 0, 0.32, 0.52),
        boxAt("smBase", 0.14, 1.04, 0.11, 0, 0, 0.055),
        boxAt("smCap", 0.14, 1.04, 0.09, 0, 0, 1.09),
        boxAt("smPostL", 0.12, 0.08, 1.12, 0, 0.5, 0.56),
        boxAt("smPostR", 0.12, 0.08, 1.12, 0, -0.5, 0.56),
    ];
    return s.group("smashWall", ...parts);
}

// --- Updraft wind vortex ring column (base at Z = 0, radius ~1.0 m) ---------

function buildUpdraft(): s.Part {
    const r0 = s.torus("upRing0", 0.92, 0.055);
    const r1 = s.torus("upRing1", 0.84, 0.048);
    s.at(r1, { z: 0.45 });
    const r2 = s.torus("upRing2", 0.78, 0.042);
    s.at(r2, { z: 0.92 });
    return s.group("updraft", r0, r1, r2);
}

export default function bake(): Object3D {
    const root = s.group(
        "props",
        buildStar(),
        buildChevron(),
        buildStartGate(),
        buildCheckpointGate(),
        buildFinishArch(),
        buildBumper(),
        buildJumpPad(),
        buildBoostRing(),
        buildSweeper(),
        buildSmashWall(),
        buildUpdraft(),
    );
    return root.mesh;
}
