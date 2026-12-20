import type { Cosmetic, Look, Scene, Slot, Vec } from "./types";
import { slots, identity } from "./types";

export type Texture = { w: number; h: number; rgba: Uint8ClampedArray };
type Axes = [Vec, Vec, Vec];
export type Frame = { o: Vec; axes: Axes };
type Region = [number, number, number, number];
export type Geometry = {
  frame: Frame;
  size: Vec;
  color: string;
  tex?: Texture;
  unwrap?: [number, number, number, number, number];
  mirror?: boolean;
  uv?: Region;
};
export const rad = Math.PI / 180;
function scale(a: Vec, b: number): Vec {
  return [a[0] * b, a[1] * b, a[2] * b];
}
function add([x, y, z]: Vec, [a, b, c]: Vec): Vec {
  return [x + a, y + b, z + c];
}
export const vec = (axes: Axes, [x, y, z]: Vec) =>
  add(add(scale(axes[0], x), scale(axes[1], y)), scale(axes[2], z));
export const point = (p: Frame, local: Vec) => add(p.o, vec(p.axes, local));
export function rotate([a, b, c]: Vec): Axes {
  const u = Math.cos(a),
    v = Math.sin(a),
    s = Math.cos(b),
    t = Math.sin(b),
    j = Math.cos(c),
    k = Math.sin(c);
  // Apply Z, Y, X rotations, in that order. +Z points toward the viewer.
  return [
    [j * s, k * u + j * t * v, k * v - j * t * u],
    [-k * s, j * u - k * t * v, j * v + k * t * u],
    [t, -s * v, s * u],
  ];
}
export function attach(
  parent: Frame,
  position: Vec,
  rotation: Vec = [0, 0, 0],
  factor: Vec = [1, 1, 1],
): Frame {
  const axes = rotate(rotation).map((ax, i) =>
    scale(vec(parent.axes, ax), factor[i]),
  ) as Axes;
  return { o: point(parent, position), axes };
}
const degrees = ([x, y, z]: Vec): Vec => [x * rad, y * rad, z * rad];
export function buildScene(
  look: Look,
  find: (s: Slot) => Cosmetic | undefined,
  texture: (s: Slot) => Texture | undefined,
  scene: Scene,
  time: number,
  only?: Slot,
): { objects: Geometry[]; camera: Frame } {
  const objects: Geometry[] = [];
  const { pose, blend: b } = scene;
  const running = pose === "run",
    moving = running || pose === "walk",
    flying = pose === "flight";
  const swing = moving
    ? Math.sin(time * (running ? 10 : 5.4)) * b * (running ? 1.05 : 0.65)
    : 0;
  const sway = pose === "stand" ? 0 : b * Math.sin(time * 1.98) * 0.065;
  const bob = moving ? -Math.abs(swing) * (running ? 2 : 0.72) : sway * 2;
  const camera: Frame = {
    o: [0, 0, 0],
    axes: rotate([
      -scene.pitch,
      scene.yaw + (pose === "spin" ? time * 0.72 : 0),
      0,
    ]),
  };
  const base = attach(
    camera,
    [0, only ? 0 : bob, 0],
    [only ? 0 : flying ? -0.55 * b : running ? -0.12 * b : 0, 0, 0],
  );
  const body = attach(base, [0, -2, 0]);
  const neck = attach(
    base,
    [0, -8, 0],
    [flying ? 0.5 * b : sway * 0.55, sway * 2, 0],
  );
  const head = attach(neck, [0, -4, 0]);
  const shirt = texture("skin");
  const old = shirt?.h === 32;
  const thin = look.slim && !old;
  const arm = thin ? 3 : 4;
  function limb(
    frame: Frame,
    size: Vec,
    u: number,
    v: number,
    overlayU: number,
    overlayV: number,
    mirror = false,
    isHead = false,
  ) {
    const [w, h, d] = size;
    if (!shirt) return;
    objects.push({
      frame,
      size,
      color: "#ffffff",
      tex: shirt,
      unwrap: [u, v, w, h, d],
      mirror,
    });
    if (!old || isHead) {
      const pad = isHead ? 1 : 0.5;
      objects.push({
        frame,
        size: [w + pad, h + pad, d + pad],
        color: "#ffffff",
        tex: shirt,
        unwrap: [overlayU, overlayV, w, h, d],
      });
    }
  }
  if (!only || only === "skin") {
    limb(head, [8, 8, 8], 0, 0, 32, 0, false, true);
    if (!only) {
      limb(body, [8, 12, 4], 16, 16, 16, 32);
      for (const i of [-1, 1]) {
        const left = i === 1,
          reuse = !left || old;
        const shoulder = attach(
          base,
          [i * (4 + arm / 2), -6, 0],
          [
            i * swing - sway,
            0,
            -i *
              (pose === "stand"
                ? Math.PI * 0.5
                : flying
                  ? 0.82 * b
                  : 0.055 + Math.abs(sway)),
          ],
        );
        limb(
          attach(shoulder, [0, 4, 0]),
          [arm, 12, 4],
          reuse ? 40 : 32,
          reuse ? 16 : 48,
          left ? 48 : 40,
          left ? 48 : 32,
          old && left,
        );
        const hip = attach(
          base,
          [i * 2, 4, 0],
          [-i * swing - (flying ? 0.4 * b : 0), 0, -i * 0.014],
        );
        limb(
          attach(hip, [0, 6, 0]),
          [4, 12, 4],
          reuse ? 0 : 16,
          reuse ? 16 : 48,
          left ? 0 : 0,
          left ? 48 : 32,
          old && left,
        );
      }
    }
  }
  for (const slot of slots) {
    const item = find(slot);
    if (slot === "skin" || !item || (only && only !== slot)) continue;
    const tr = look.transforms[slot] || identity();
    const origin = only ? base : item.anchor === "head" ? head : body;
    const frame = attach(origin, tr.position, degrees(tr.rotation), tr.scale);
    const tex = texture(slot);
    if (slot === "cape") {
      const hinge = attach(
        frame,
        [0, -6, -2.62],
        [-0.16 - Math.abs(swing) * 0.47 - (flying ? 0.83 * b : 0) - sway, 0, 0],
      );
      objects.push({
        frame: attach(hinge, [0, 8, 0]),
        size: [10, 16, 1],
        color: "#ffffff",
        tex,
        unwrap: [0, 0, 10, 16, 1],
      });
    } else {
      for (const part of item.parts || []) {
        const root =
          slot === "wings" && !only
            ? attach(
                frame,
                [0, 0, 0],
                [
                  0,
                  Math.sign(part.center[0]) *
                    (0.15 +
                      sway * 1.8 +
                      (flying ? 0.36 * Math.sin(6 * time) * b : 0)),
                  0,
                ],
              )
            : frame;
        objects.push({
          frame: attach(root, part.center, degrees(part.rotation || [0, 0, 0])),
          size: part.size,
          color: part.color,
          tex: part.uv ? tex : undefined,
          uv: part.uv,
        });
      }
    }
  }
  return { objects, camera };
}
// Unit cube corners indexed as x + 2y + 4z. Each face is an affine quad.
export const faces = [
  [0, 4, 2],
  [4, 5, 6],
  [5, 1, 7],
  [1, 0, 3],
  [0, 1, 4],
  [6, 7, 2],
];
export function vertices(object: Geometry): Vec[] {
  const [w, h, d] = scale(object.size, 0.5);
  return Array.from({ length: 8 }, (_, i) =>
    point(object.frame, [i & 1 ? w : -w, i & 2 ? h : -h, i & 4 ? d : -d]),
  );
}
export function regions(obj: Geometry): Region[] | undefined {
  if (obj.uv) return Array(6).fill(obj.uv);
  if (!obj.unwrap) return;
  const [x, y, w, h, d] = obj.unwrap;
  const r: Region[] = [
    [x, y + d, d, h],
    [x + d, y + d, w, h],
    [x + d + w, y + d, d, h],
    [x + 2 * d + w, y + d, w, h],
    [x + d, y, w, d],
    [x + d + w, y + d, w, -d],
  ];
  if (obj.mirror) {
    [r[0], r[2]] = [r[2], r[0]];
    for (const a of r) {
      a[0] += a[2];
      a[2] *= -1;
    }
  }
  return r;
}
