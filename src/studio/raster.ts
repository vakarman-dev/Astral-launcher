// Orthographic software renderer. Works on WebKit builds without WebGL.
// Surface pixels use exact per-fragment depth and nearest-neighbour UVs.
import {
  buildScene,
  faces,
  point,
  regions,
  vertices,
  type Texture,
} from "./scene";
import type { Cosmetic, Look, Scene, Slot, Vec } from "./types";
import { canvas } from "./originals";

export type Paint = {
  look: Look;
  items: Cosmetic[];
  scene: Scene;
  textures: Partial<Record<Slot, Texture>>;
  time: number;
  only?: Slot;
};
type Face = {
  a: Vec;
  b: Vec;
  c: Vec;
  color: number;
  tex?: Texture;
  uv?: number[];
  depth: number;
};
const rgb = (s: string) => parseInt(s.slice(1), 16);

export class Renderer {
  private depth = new Float32Array(0);
  private buffer = canvas(1, 1);
  private pixels = this.buffer.createImageData(1, 1);
  draw(out: CanvasRenderingContext2D, p: Paint) {
    const { width: w, height: h } = out.canvas;
    if (w < 1 || h < 1) return;
    const { look, scene: s, time, only } = p;
    const { objects, camera } = buildScene(
      look,
      (slot) => p.items.find((c) => c.id === look.items[slot]),
      (slot) => p.textures[slot],
      s,
      time,
      only,
    );
    const data = objects.map((obj) => ({ obj, points: vertices(obj) }));
    const hasWings = Boolean(look.items.wings);
    let factor =
      Math.min(w / (hasWings ? 46 : 24), h / (look.items.hat ? 43 : 38)) *
      s.zoom;
    let x = w * (0.5 + s.dx),
      y = h * (0.5 + s.dy) + (look.items.hat ? 1.1 : 0) * factor;
    if (only && data.length) {
      const ps = data.flatMap((o) => o.points);
      const xs = ps.map((v) => v[0]),
        ys = ps.map((v) => v[1]);
      const l = Math.min(...xs),
        r = Math.max(...xs),
        t = Math.min(...ys),
        b = Math.max(...ys);
      factor = 0.84 * Math.min(w / (r - l), h / (b - t)) * s.zoom;
      x = w * (0.5 + s.dx) - (factor * (l + r)) / 2;
      y = h * (0.5 + s.dy) - (factor * (t + b)) / 2;
    }
    const project = ([a, b, c]: Vec): Vec => [
      x + a * factor,
      y + b * factor,
      c,
    ];
    out.clearRect(0, 0, w, h);
    if (!only && s.background !== "transparent") {
      if (s.background === "plain") {
        out.fillStyle = s.color;
        out.fillRect(0, 0, w, h);
      }
      const ground = (a: number, b: number) =>
        project(point(camera, [a, 16, b]));
      if (s.grid) {
        out.save();
        out.lineWidth = Math.max(0.65, w / 800);
        const grad = out.createLinearGradient(0, h * 0.36, 0, h);
        grad.addColorStop(0, "rgba(150,160,197,0)");
        grad.addColorStop(1, "rgba(162,171,210,.43)");
        out.strokeStyle = grad;
        out.beginPath();
        for (let i = -96; i <= 96; i += 6) {
          const a = ground(-96, i),
            b = ground(96, i),
            c = ground(i, -96),
            d = ground(i, 96);
          out.moveTo(a[0], a[1]);
          out.lineTo(b[0], b[1]);
          out.moveTo(c[0], c[1]);
          out.lineTo(d[0], d[1]);
        }
        out.stroke();
        out.restore();
      }
      out.save();
      const f = ground(0, 0);
      out.translate(f[0], f[1]);
      out.scale(1, 0.15 + Math.abs(Math.sin(s.pitch)) * 0.7);
      const shadow = out.createRadialGradient(0, 0, 0, 0, 0, factor * 10);
      shadow.addColorStop(0, "rgba(10,8,24,.46)");
      shadow.addColorStop(1, "rgba(10,8,24,0)");
      out.fillStyle = shadow;
      out.fillRect(-10 * factor, -10 * factor, 20 * factor, 20 * factor);
      out.restore();
    }
    if (this.pixels.width !== w || this.pixels.height !== h) {
      this.depth = new Float32Array(w * h);
      this.buffer.canvas.width = w;
      this.buffer.canvas.height = h;
      this.pixels = this.buffer.createImageData(w, h);
    }
    const pixels = this.pixels.data,
      zbuf = this.depth;
    pixels.fill(0);
    zbuf.fill(-Infinity);
    const all: Face[] = [];
    for (const { obj, points } of data) {
      const uv = regions(obj),
        corners = points.map(project);
      for (let j = 0; j < 6; j++) {
        const [i, k, m] = faces[j],
          a = corners[i],
          b = corners[k],
          c = corners[m];
        if (
          (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) <=
          0.001
        )
          continue;
        all.push({
          a,
          b,
          c,
          color: rgb(obj.color),
          tex: obj.tex,
          uv: uv?.[j],
          depth: (b[2] + c[2]) * 0.5,
        });
      }
    }
    all.sort((a, b) => a.depth - b.depth);
    const lx = Math.sin(s.direction) * 0.81,
      lz = Math.cos(s.direction) * 0.81;
    for (const {
      a: [ax, ay, az],
      b: [bx, by, bz],
      c: [cx, cy, cz],
      color,
      tex,
      uv,
    } of all) {
      const ux = bx - ax,
        uy = by - ay,
        uz = bz - az,
        vx = cx - ax,
        vy = cy - ay,
        vz = cz - az;
      const det = ux * vy - vx * uy;
      const nx = (uy * vz - uz * vy) * factor,
        ny = (uz * vx - ux * vz) * factor,
        nz = det;
      const dot = (nx * lx - ny * 0.59 + nz * lz) / Math.hypot(nx, ny, nz);
      const light =
        (0.69 + Math.max(0, dot) * 0.42 + Math.min(0, dot) * 0.13) * s.light;
      const r = ((color >> 16) & 255) * light,
        g = ((color >> 8) & 255) * light,
        b = (color & 255) * (light + 0.015);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx, bx + vx))),
        x1 = Math.min(w, Math.ceil(Math.max(ax, bx, cx, bx + vx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy, by + vy))),
        y1 = Math.min(h, Math.ceil(Math.max(ay, by, cy, by + vy)));
      const du = vy / det,
        dv = -uy / det;
      for (let j = y0; j < y1; j++) {
        let u = ((x0 + 0.5 - ax) * vy - (j + 0.5 - ay) * vx) / det;
        let v = ((j + 0.5 - ay) * ux - (x0 + 0.5 - ax) * uy) / det;
        for (let i = x0; i < x1; i++, u += du, v += dv) {
          if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
          const index = j * w + i,
            z = az + u * uz + v * vz;
          if (zbuf[index] > z) continue;
          const dst = index * 4;
          let red = r,
            green = g,
            blue = b,
            alpha = 255;
          if (tex && uv) {
            const tx = Math.floor(uv[0] + u * uv[2] + (uv[2] < 0 ? -1e-8 : 0));
            const ty = Math.floor(uv[1] + v * uv[3] + (uv[3] < 0 ? -1e-8 : 0));
            if (tx < 0 || ty < 0 || tx >= tex.w || ty >= tex.h) continue;
            const source = 4 * (ty * tex.w + tx);
            alpha = tex.rgba[source + 3];
            if (!alpha) continue;
            red *= tex.rgba[source] / 255;
            green *= tex.rgba[source + 1] / 255;
            blue *= tex.rgba[source + 2] / 255;
          }
          if (alpha !== 255 && pixels[dst + 3]) {
            const other = pixels[dst + 3] * (1 - alpha / 255);
            red = (red * alpha + pixels[dst] * other) / (alpha + other);
            green = (green * alpha + pixels[dst + 1] * other) / (alpha + other);
            blue = (blue * alpha + pixels[dst + 2] * other) / (alpha + other);
            alpha += other;
          }
          pixels[dst] = red;
          pixels[dst + 1] = green;
          pixels[dst + 2] = blue;
          pixels[dst + 3] = alpha;
          zbuf[index] = z;
        }
      }
    }
    this.buffer.putImageData(this.pixels, 0, 0);
    out.drawImage(this.buffer.canvas, 0, 0);
  }
}
