import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ZoomIn, ZoomOut, Grid2x2, Scan, X } from "lucide-react";
import { Icon, useT } from "../ui";
import { useHub } from "../beyond/hub";
import {
  rect,
  read,
  paint,
  renderPixels,
  type RGBA,
  type Brush,
  type DocumentState,
  type Pixel,
  type Tool,
  type Area,
} from "./pixels";
import type { Texture } from "./scene";

export function MiniLayer({ layer }: { layer: Texture }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => renderPixels(ref.current!.getContext("2d")!, layer), [layer]);
  return (
    <canvas className="checker" width={layer.w} height={layer.h} ref={ref} />
  );
}
export function PixelSurface({
  doc,
  flat,
  tool,
  brush,
  sample,
  change,
  finish,
}: {
  doc: DocumentState;
  flat: Texture;
  tool: Tool;
  brush: Brush;
  sample: (color: RGBA) => void;
  change: (s: DocumentState) => void;
  finish: (before: DocumentState, after: DocumentState) => void;
}) {
  const t = useT(),
    { notify } = useHub();
  const [grid, toggle] = useState(true),
    [zoom, scale] = useState(1),
    [selection, select] = useState<Area>(),
    [pos, move] = useState<Pixel>();
  const surface = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    id: number;
    start: Pixel;
    last: Pixel;
    before: DocumentState;
    current: DocumentState;
    tool: Tool;
  }>(null);
  const { w, h } = doc;
  useEffect(() => {
    renderPixels(surface.current!.getContext("2d")!, flat);
  }, [flat]);
  useEffect(() => {
    const clear = (e: KeyboardEvent) => {
      if (e.key === "Escape") select(undefined);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, []);
  function coords(e: PointerEvent<HTMLCanvasElement>): Pixel {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(w - 1, Math.floor((w * (e.clientX - r.left)) / r.width)),
      ),
      Math.max(
        0,
        Math.min(h - 1, Math.floor((h * (e.clientY - r.top)) / r.height)),
      ),
    ];
  }
  function stroke(v: Pixel) {
    const f = drag.current;
    if (!f) return;
    if (f.tool === "selection") {
      select(rect(f.start, v));
      return;
    }
    const free = f.tool === "pencil" || f.tool === "eraser";
    f.current = paint(
      free ? f.current : f.before,
      f.tool,
      free ? f.last : f.start,
      v,
      { ...brush, bounds: selection },
    );
    f.last = v;
    change(f.current);
  }
  function end() {
    const f = drag.current;
    if (!f) return;
    drag.current = null;
    if (f.tool === "move") select(undefined);
    if (f.tool !== "selection") finish(f.before, f.current);
  }
  const pixels = 100 / w + "% " + 100 / h + "%";
  return (
    <section className="pixel-work">
      <div className="pixel-scroll">
        <div
          className="pixel-fit"
          style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
        >
          <div
            className="pixel-board checker"
            style={{
              aspectRatio: w + "/" + h,
              width: "min(100cqw," + (100 * w) / h + "cqh)",
            }}
          >
            <canvas
              width={w}
              height={h}
              ref={surface}
              aria-label={t.texture}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (drag.current) return;
                const start = coords(e);
                if (tool === "eyedropper" || e.altKey || e.button === 1) {
                  sample(read(flat, start));
                  return;
                }
                if (
                  !doc.layers.find((i) => i.id === doc.active)?.visible &&
                  tool !== "selection"
                ) {
                  notify(t.noPaint, true);
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = {
                  id: e.pointerId,
                  start,
                  last: start,
                  before: doc,
                  current: doc,
                  tool: e.button === 2 ? "eraser" : tool,
                };
                stroke(start);
              }}
              onPointerMove={(e) => {
                const p = coords(e);
                move(p);
                const f = drag.current;
                if (
                  f &&
                  f.id === e.pointerId &&
                  f.tool !== "fill" &&
                  (f.last[0] !== p[0] || f.last[1] !== p[1])
                )
                  stroke(p);
              }}
              onPointerUp={end}
              onPointerCancel={end}
              onLostPointerCapture={end}
              onPointerLeave={() => move(undefined)}
            />
            {grid && (
              <div className="pixel-grid" style={{ backgroundSize: pixels }} />
            )}
            {selection && (
              <i
                className="marquee"
                style={{
                  left: (selection[0] / w) * 100 + "%",
                  top: (selection[1] / h) * 100 + "%",
                  width: ((selection[2] - selection[0] + 1) / w) * 100 + "%",
                  height: ((selection[3] - selection[1] + 1) / h) * 100 + "%",
                }}
              />
            )}
            {pos && (
              <i
                className="cursor-pixel"
                style={{
                  left: (pos[0] / w) * 100 + "%",
                  top: (pos[1] / h) * 100 + "%",
                  width: 100 / w + "%",
                  height: 100 / h + "%",
                }}
              />
            )}
          </div>
        </div>
      </div>
      <div className="row pixel-footer">
        <span className="grow">{pos ? pos.join(", ") : w + " × " + h}</span>
        {selection && (
          <Icon id="clear" onClick={() => select(undefined)}>
            <X />
          </Icon>
        )}
        <Icon id="grid" active={grid} onClick={() => toggle(!grid)}>
          <Grid2x2 />
        </Icon>
        <Icon id="zoomOut" disabled={zoom <= 1} onClick={() => scale(zoom / 2)}>
          <ZoomOut />
        </Icon>
        {zoom}×
        <Icon id="zoomIn" disabled={zoom >= 8} onClick={() => scale(zoom * 2)}>
          <ZoomIn />
        </Icon>
        <Icon id="fit" onClick={() => scale(1)}>
          <Scan />
        </Icon>
      </div>
    </section>
  );
}
