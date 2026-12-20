import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Move,
  Rotate3d,
  ZoomIn,
  ZoomOut,
  Scan,
  Grid2x2,
  Maximize2,
  Minimize2,
  Camera,
} from "lucide-react";
import { useHub } from "../beyond/hub";
import { bitmap, imageFrom } from "../beyond/media";
import { Icon, useT } from "../ui";
import { Renderer, type Paint } from "./raster";
import {
  stage,
  slots,
  type Cosmetic,
  type Scene,
  type Slot,
  type Look,
} from "./types";
import { rotate, type Texture } from "./scene";
import { canvas } from "./originals";

type PaintSource = {
  look: Look;
  items: Cosmetic[];
  only?: Slot;
  draft?: { slot: Slot; tex: Texture };
};
export async function material({ look, items, only, draft }: PaintSource) {
  const textures: Paint["textures"] = {};
  await Promise.all(
    slots.map(async (slot) => {
      if (only && only !== slot) return;
      const c = items.find((i) => i.id === look.items[slot]);
      if (c?.texture) textures[slot] = await bitmap(c.texture);
    }),
  );
  if (draft) textures[draft.slot] = draft.tex;
  return textures;
}
function backdrop(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  bg?: HTMLImageElement,
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  if (s.background === "stage") {
    const radial = ctx.createRadialGradient(
      w * 0.52,
      h * 0.43,
      0,
      w * 0.5,
      h * 0.45,
      Math.max(h, w) * 0.72,
    );
    const colors =
      s.theme === "obsidian"
        ? ["#2e2c36", "#18181d", "#09090b"]
        : s.theme === "aurora"
          ? ["#245353", "#112d33", "#071c21"]
          : ["#51546e", "#303143", "#191b27"];
    radial.addColorStop(0, colors[0]);
    radial.addColorStop(0.6, colors[1]);
    radial.addColorStop(1, colors[2]);
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, w, h);
  } else if (bg && (s.background === "sky" || s.background === "custom")) {
    const factor = Math.max(w / bg.naturalWidth, h / bg.naturalHeight);
    const iw = bg.naturalWidth * factor,
      ih = bg.naturalHeight * factor;
    ctx.drawImage(bg, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }
  ctx.restore();
}
export async function snapshot(
  src: PaintSource,
  scene: Scene,
  wallpaper: string,
  time = 0,
  w = 1536,
  h = w,
) {
  const g = canvas(w, h);
  const bg =
    scene.background === "sky" || scene.background === "custom"
      ? await imageFrom(
          scene.background === "custom" && wallpaper
            ? wallpaper
            : "/valley.png",
        )
      : undefined;
  const r = new Renderer();
  r.draw(g, { ...src, textures: await material(src), scene, time });
  backdrop(g, scene, bg);
  return g.canvas.toDataURL();
}
export function Art({
  item,
  look,
  items,
}: {
  item?: Cosmetic;
  look?: Look;
  items?: Cosmetic[];
}) {
  const hub = useHub();
  const ref = useRef<HTMLCanvasElement>(null);
  const library = items || hub.items;
  const chosen = look || hub.look;
  const id = item?.id;
  useEffect(() => {
    const el = ref.current!;
    let active = true;
    async function load() {
      const scene = {
        ...stage(),
        background: "transparent" as const,
        grid: false,
        yaw:
          item?.slot === "pack"
            ? Math.PI - 0.46
            : item?.slot === "cape"
              ? Math.PI - 0.49
              : item?.slot === "wings"
                ? -0.15
                : -0.34,
        pitch: item?.slot === "hat" || item?.slot === "glasses" ? 0.26 : 0.13,
      };
      const selection: Look = item
        ? { slim: false, items: { [item.slot]: id }, transforms: {} }
        : chosen;
      const src = {
        items: item ? [item] : library,
        look: selection,
        only: item?.slot,
      };
      const textures = await material(src);
      if (active)
        new Renderer().draw(el.getContext("2d")!, {
          ...src,
          textures,
          scene,
          time: 0,
        });
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          load().catch(hub.error);
        }
      },
      { rootMargin: "160px" },
    );
    io.observe(el);
    return () => {
      active = false;
      io.disconnect();
    };
  }, [item, item ? null : chosen, item ? null : library]);
  return (
    <canvas aria-hidden className="thumb" width={216} height={180} ref={ref} />
  );
}
function Axes({ s }: { s: Scene }) {
  const axes = rotate([-s.pitch, s.yaw, 0]);
  return (
    <svg className="axes" viewBox="-32 -32 64 64" aria-hidden>
      {axes.map(([x, y], i) => {
        const d = i === 1 ? -1 : 1;
        return (
          <g key={i}>
            <line
              stroke={["#eb7184", "#74e0b2", "#7498ff"][i]}
              x1="0"
              x2={x * d * 20}
              y1="0"
              y2={y * d * 20}
              strokeWidth="1.5"
            />
            <text
              x={x * d * 26}
              y={y * d * 26 + 3}
              textAnchor="middle"
              fill="white"
              fontSize="9"
            >
              {"XYZ"[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
export type ChangeScene = (patch: Partial<Scene>) => void;
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(v, max));
export function Viewport({
  look,
  items,
  scene,
  set,
  tools = true,
  draft,
  frameRef,
}: {
  look: Look;
  items?: Cosmetic[];
  scene: Scene;
  set: ChangeScene;
  tools?: boolean;
  draft?: PaintSource["draft"];
  frameRef?: { current: number };
}) {
  const { items: owned, a, error } = useHub(),
    t = useT(),
    all = items || owned;
  const ref = useRef<HTMLCanvasElement>(null),
    renderer = useRef<Renderer | null>(null);
  const [full, expand] = useState(false),
    [pan, setPan] = useState(false);
  const drag = useRef<{
    x: number;
    y: number;
    s: Scene;
    pan: boolean;
    id: number;
  } | null>(null);
  const elapsed = useRef(0);
  const [loaded, ready] = useState<{
    textures: Paint["textures"];
    bg?: HTMLImageElement;
  }>();
  const url =
    scene.background === "custom"
      ? scene.image || a.wallpaper || "/valley.png"
      : scene.background === "sky"
        ? "/valley.png"
        : "";
  const signature = JSON.stringify(look.items);
  useEffect(() => {
    let active = true;
    Promise.all([
      material({ look, items: all }),
      url ? imageFrom(url) : undefined,
    ])
      .then(([textures, bg]) => {
        if (active) ready({ textures, bg });
      })
      .catch(error);
    return () => {
      active = false;
    };
  }, [signature, all, url]);
  const latest = useRef({ scene, look, all, draft, loaded });
  latest.current = { scene, look, all, draft, loaded };
  const repaint = useRef<() => void>(() => {});
  useEffect(() => {
    const el = ref.current!,
      ctx = el.getContext("2d")!;
    const render = (renderer.current ??= new Renderer());
    let raf = 0,
      last = 0,
      visible = true;
    function request() {
      if (!raf && visible && !document.hidden)
        raf = requestAnimationFrame(draw);
    }
    function draw(now: number) {
      raf = 0;
      const { scene, look, all, draft, loaded } = latest.current;
      if (!visible || !loaded) return;
      if (scene.playing) {
        request();
        if (last && now - last < 32) return;
        if (last)
          elapsed.current += Math.min(0.1, (now - last) / 1000) * scene.speed;
        last = now;
      } else last = 0;
      if (frameRef) frameRef.current = elapsed.current;
      const width = el.clientWidth,
        height = el.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(
        devicePixelRatio * 1.35,
        1.8,
        Math.sqrt((scene.playing ? 440000 : 930000) / (width * height)),
      );
      const w = Math.round(width * dpr),
        h = Math.round(height * dpr);
      if (w !== el.width || h !== el.height) {
        el.width = w;
        el.height = h;
      }
      const textures = draft
        ? { ...loaded.textures, [draft.slot]: draft.tex }
        : loaded.textures;
      render.draw(ctx, {
        look,
        items: all,
        textures,
        scene,
        time: elapsed.current,
      });
      backdrop(ctx, scene, loaded.bg);
    }
    const ro = new ResizeObserver(request);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      request();
    });
    ro.observe(el);
    io.observe(el);
    document.addEventListener("visibilitychange", request);
    repaint.current = request;
    request();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", request);
    };
  }, []);
  useEffect(() => {
    repaint.current();
  });
  useEffect(() => {
    if (!full) return;
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") expand(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [full]);
  const zoom = (v: number) => set({ zoom: clamp(v, 0.33, 4) });
  const reset = () => set({ yaw: -0.38, pitch: 0.11, dx: 0, dy: 0, zoom: 1 });
  function down(e: PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      s: scene,
      x: e.clientX,
      y: e.clientY,
      pan: e.shiftKey || pan || e.button !== 0,
      id: e.pointerId,
    };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const f = drag.current;
    if (!f || e.pointerId !== f.id) return;
    const dx = e.clientX - f.x,
      dy = e.clientY - f.y;
    if (f.pan)
      set({
        dx: clamp(f.s.dx + dx / e.currentTarget.clientWidth, -0.65, 0.65),
        dy: clamp(f.s.dy + dy / e.currentTarget.clientHeight, -0.65, 0.65),
      });
    else
      set({
        yaw: f.s.yaw + dx * 0.012,
        pitch: clamp(f.s.pitch + dy * 0.01, -1.47, 1.47),
      });
  }
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    e.preventDefault();
    zoom(scene.zoom * Math.exp(-e.deltaY * 0.0012));
  };
  useEffect(() => {
    const el = ref.current!;
    const listener = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);
  return (
    <div
      className={
        "viewport " +
        (full ? "enlarged " : "") +
        (scene.background === "transparent" ? "checker" : "")
      }
    >
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label={t.dragTip}
        onPointerDown={down}
        onPointerMove={move}
        onLostPointerCapture={() => (drag.current = null)}
        onDoubleClick={reset}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          const operations: Record<string, () => void> = {
            ArrowUp: () =>
              set({ pitch: clamp(scene.pitch - 0.1, -1.47, 1.47) }),
            ArrowDown: () =>
              set({ pitch: clamp(scene.pitch + 0.1, -1.47, 1.47) }),
            ArrowLeft: () => set({ yaw: scene.yaw - 0.16 }),
            ArrowRight: () => set({ yaw: scene.yaw + 0.16 }),
            Home: reset,
            Equal: () => zoom(scene.zoom * 1.15),
            Minus: () => zoom(scene.zoom / 1.15),
          };
          if (operations[e.code]) {
            e.preventDefault();
            operations[e.code]();
          }
        }}
      />
      {(tools || full) && (
        <>
          <div className="v-tools">
            <Icon id="rotate" active={!pan} onClick={() => setPan(false)}>
              <Rotate3d />
            </Icon>
            <Icon id="move" active={pan} onClick={() => setPan(true)}>
              <Move />
            </Icon>
            <Icon id="zoomIn" onClick={() => zoom(scene.zoom * 1.2)}>
              <ZoomIn />
            </Icon>
            <Icon id="zoomOut" onClick={() => zoom(scene.zoom / 1.2)}>
              <ZoomOut />
            </Icon>
            <Icon id="fit" onClick={reset}>
              <Scan />
            </Icon>
          </div>
          <div className="v-extras">
            <Icon id="rear" onClick={() => set({ yaw: scene.yaw + Math.PI })}>
              <Camera />
            </Icon>
            <Icon
              id="grid"
              active={scene.grid}
              onClick={() => set({ grid: !scene.grid })}
            >
              <Grid2x2 />
            </Icon>
            <Icon
              id={full ? "close" : "fullView"}
              onClick={() => expand(!full)}
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </Icon>
          </div>
          <Axes s={scene} />
        </>
      )}
    </div>
  );
}
