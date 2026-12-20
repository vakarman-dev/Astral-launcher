// Immutable document snapshots share untouched layer buffers.
import type { Texture } from "./scene";
import { canvas } from "./originals";
import { normalize, bitmap, check } from "../beyond/media";
import { decodeCosmetic, object, range } from "../beyond/portable";
import type { Cosmetic } from "./types";
export const tools = [
  "pencil",
  "eraser",
  "fill",
  "eyedropper",
  "rectangle",
  "line",
  "selection",
  "move",
] as const;
export type Tool = (typeof tools)[number];
export type Pixel = [number, number];
export type RGBA = [number, number, number, number];
export type Area = [number, number, number, number];
export type Layer = {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  data: Uint8ClampedArray;
};
export type DocumentState = {
  w: number;
  h: number;
  layers: Layer[];
  active: string;
};
export type Brush = {
  size: number;
  color: RGBA;
  mirror: boolean;
  bounds?: Area;
};
export function layer(name: string, data: Uint8ClampedArray): Layer {
  return { id: crypto.randomUUID(), name, visible: true, opacity: 1, data };
}
export function fromTexture(name: string, tex: Texture) {
  const first = layer(name, tex.rgba.slice());
  return { w: tex.w, h: tex.h, layers: [first], active: first.id };
}
export function newLayer(d: DocumentState, name: string): DocumentState {
  if (d.layers.length >= 12) return d;
  const item = layer(name, new Uint8ClampedArray(d.w * d.h * 4));
  const layers = d.layers.slice();
  layers.splice(layers.findIndex((i) => i.id === d.active) + 1, 0, item);
  return { ...d, layers, active: item.id };
}
export function replaceLayer(
  d: DocumentState,
  patch: Partial<Layer>,
  id = d.active,
): DocumentState {
  return {
    ...d,
    layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  };
}
export function removeLayer(d: DocumentState) {
  if (d.layers.length < 2) return d;
  const index = d.layers.findIndex((l) => l.id === d.active),
    layers = d.layers.filter((l) => l.id !== d.active);
  return { ...d, layers, active: layers[Math.max(0, index - 1)].id };
}
export function shiftLayer(d: DocumentState, dir: number) {
  const index = d.layers.findIndex((l) => l.id === d.active),
    target = index + dir;
  if (target < 0 || target >= d.layers.length) return d;
  const layers = d.layers.slice();
  [layers[index], layers[target]] = [layers[target], layers[index]];
  return { ...d, layers };
}
function over(
  dest: Uint8ClampedArray,
  i: number,
  r: number,
  g: number,
  b: number,
  a: number,
) {
  if (!a) return;
  const existing = dest[i + 3] * (1 - a / 255),
    opacity = a + existing;
  dest[i] = (r * a + dest[i] * existing) / opacity;
  dest[i + 1] = (g * a + dest[i + 1] * existing) / opacity;
  dest[i + 2] = (b * a + dest[i + 2] * existing) / opacity;
  dest[i + 3] = opacity;
}
export function flatten({ w, h, layers }: DocumentState): Texture {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (const l of layers) {
    if (!l.visible || !l.opacity) continue;
    const p = l.data;
    for (let i = 0; i < p.length; i += 4)
      over(rgba, i, p[i], p[i + 1], p[i + 2], p[i + 3] * l.opacity);
  }
  return { w, h, rgba };
}
export function merge(d: DocumentState) {
  const k = d.layers.findIndex((l) => l.id === d.active);
  if (k <= 0) return d;
  const layers = d.layers.slice(),
    below = layers[k - 1];
  const data = flatten({ ...d, layers: layers.slice(k - 1, k + 1) }).rgba;
  layers.splice(k - 1, 2, { ...below, data, opacity: 1, visible: true });
  return { ...d, layers, active: below.id };
}
export const rect = ([x, y]: Pixel, [u, v]: Pixel): Area => [
  Math.min(x, u),
  Math.min(y, v),
  Math.max(x, u),
  Math.max(y, v),
];
export function read(tex: Texture, [x, y]: Pixel): RGBA {
  const p = (y * tex.w + x) * 4;
  return [tex.rgba[p], tex.rgba[p + 1], tex.rgba[p + 2], tex.rgba[p + 3]];
}
export function toHex(col: RGBA) {
  return (
    "#" +
    col
      .slice(0, 3)
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}
export function rgba(color: string, opacity: number): RGBA {
  return [
    parseInt(color.slice(1, 3), 16),
    parseInt(color.slice(3, 5), 16),
    parseInt(color.slice(5, 7), 16),
    Math.round(opacity * 2.55),
  ];
}
function line(
  [x, y]: Pixel,
  [u, v]: Pixel,
  draw: (x: number, y: number) => void,
) {
  let dx = Math.abs(u - x),
    sx = x < u ? 1 : -1,
    dy = -Math.abs(v - y),
    sy = y < v ? 1 : -1,
    error = dx + dy;
  for (;;) {
    draw(x, y);
    if (x === u && y === v) return;
    const e = error * 2;
    if (e >= dy) {
      error += dy;
      x += sx;
    }
    if (e <= dx) {
      error += dx;
      y += sy;
    }
  }
}
export function paint(
  d: DocumentState,
  tool: Tool,
  from: Pixel,
  to: Pixel,
  brush: Brush,
): DocumentState {
  const active = d.layers.find((i) => i.id === d.active);
  if (!active?.visible || tool === "eyedropper" || tool === "selection")
    return d;
  const { w, h } = d,
    src = active.data,
    result = src.slice();
  const [left, top, right, bottom] = brush.bounds || [0, 0, w - 1, h - 1];
  const inBounds = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < w &&
    y < h &&
    x >= left &&
    x <= right &&
    y >= top &&
    y <= bottom;
  const visited = new Uint8Array(w * h);
  function mark(x: number, y: number) {
    const i = y * w + x;
    if (!inBounds(x, y) || visited[i]) return;
    visited[i] = 1;
    if (tool === "eraser") {
      result[i * 4 + 3] = src[i * 4 + 3] * (1 - brush.color[3] / 255);
      if (!result[i * 4 + 3]) result.fill(0, i * 4, i * 4 + 4);
    } else over(result, i * 4, ...brush.color);
  }
  function dab(x: number, y: number) {
    const start = -Math.floor(brush.size / 2),
      end = start + brush.size;
    for (let j = start; j < end; j++)
      for (let i = start; i < end; i++) {
        mark(x + i, y + j);
        if (brush.mirror) mark(w - 1 - x - i, y + j);
      }
  }
  function flood([x, y]: Pixel) {
    if (!inBounds(x, y)) return;
    const queue: number[] = [y * w + x];
    const p = (y * w + x) * 4;
    while (queue.length) {
      const n = queue.pop()!,
        idx = n * 4;
      if (
        visited[n] ||
        src[idx] !== src[p] ||
        src[idx + 1] !== src[p + 1] ||
        src[idx + 2] !== src[p + 2] ||
        src[idx + 3] !== src[p + 3]
      )
        continue;
      const a = n % w,
        b = Math.floor(n / w);
      if (!inBounds(a, b)) continue;
      mark(a, b);
      if (a > left) queue.push(n - 1);
      if (a < right) queue.push(n + 1);
      if (b > top) queue.push(n - w);
      if (b < bottom) queue.push(n + w);
    }
  }
  if (tool === "move") {
    const dx = to[0] - from[0],
      dy = to[1] - from[1];
    if (!dx && !dy) return d;
    for (let y = top; y <= bottom; y++)
      result.fill(0, (y * w + left) * 4, (y * w + right + 1) * 4);
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const a = x + dx,
          b = y + dy,
          i = (y * w + x) * 4;
        if (a >= 0 && a < w && b >= 0 && b < h)
          over(
            result,
            (b * w + a) * 4,
            src[i],
            src[i + 1],
            src[i + 2],
            src[i + 3],
          );
      }
  } else if (tool === "fill") {
    flood(from);
    if (brush.mirror) flood([w - 1 - from[0], from[1]]);
  } else if (tool === "rectangle") {
    const [x, y, u, v] = rect(from, to);
    for (let i = x; i <= u; i++) {
      dab(i, y);
      dab(i, v);
    }
    for (let j = y; j <= v; j++) {
      dab(x, j);
      dab(u, j);
    }
  } else line(from, to, dab);
  return replaceLayer(d, { data: result });
}
export function renderPixels(g: CanvasRenderingContext2D, tex: Texture) {
  const image = g.createImageData(tex.w, tex.h);
  image.data.set(tex.rgba);
  g.putImageData(image, 0, 0);
}
export function encode(tex: Texture) {
  const g = canvas(tex.w, tex.h);
  renderPixels(g, tex);
  return g.canvas.toDataURL();
}
export function packDocument(d: DocumentState, item: Cosmetic) {
  return {
    format: "astral.texture",
    v: 1,
    item: { ...item, texture: encode(flatten(d)) },
    layers: d.layers.map((l) => ({
      name: l.name,
      visible: l.visible,
      opacity: l.opacity,
      texture: encode({ w: d.w, h: d.h, rgba: l.data }),
    })),
  };
}
export async function unpackDocument(o: unknown) {
  object(o);
  check(
    o.format === "astral.texture" &&
      o.v === 1 &&
      Array.isArray(o.layers) &&
      o.layers.length > 0 &&
      o.layers.length <= 12,
  );
  const item = await decodeCosmetic(o.item);
  check(item.texture);
  const { w, h } = await bitmap(item.texture);
  const layers: Layer[] = [];
  for (const raw of o.layers) {
    object(raw);
    check(
      typeof raw.texture === "string" &&
        typeof raw.name === "string" &&
        raw.name.length <= 48 &&
        typeof raw.visible === "boolean",
    );
    const img = await bitmap(await normalize(raw.texture, item.slot));
    check(img.w === w && img.h === h);
    layers.push({
      ...layer(raw.name, img.rgba),
      visible: raw.visible,
      opacity: range(raw.opacity, 0, 1),
    });
  }
  return { item, doc: { w, h, layers, active: layers[layers.length - 1].id } };
}
