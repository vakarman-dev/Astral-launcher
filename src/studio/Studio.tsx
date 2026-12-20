import { Bridge } from "../beyond/Bridge";
import { useRef, useState } from "react";
import {
  Gamepad2,
  Box,
  Plus,
  ChevronDown,
  Shirt,
  Layers,
  Save,
  Image as ImageIcon,
  SlidersHorizontal,
  Play,
  Pause,
  Download,
  Sun,
  Camera,
  PanelLeft,
  Grid2x2,
  RotateCcw,
  Move3d,
  Scan,
  Paintbrush,
} from "lucide-react";
import { useT, Icon, Heading, Menu } from "../ui";
import { useHub } from "../beyond/hub";
import { Slider, Toggle, Drop } from "../beyond/widgets";
import { saveAs, normalize, legacySkin } from "../beyond/media";
import { CosmeticPicker, ImportItem } from "../beyond/Cosmetics";
import { OutfitDialog } from "../beyond/Outfits";
import { Art, Viewport, snapshot, type ChangeScene } from "./Viewport";
import {
  identity,
  stage,
  slots,
  poses,
  equip,
  type Scene,
  type Slot,
  type Transform,
  type Vec,
} from "./types";
import { rad } from "./scene";
const modes = [
  "model",
  "properties",
  "texture",
  "animation",
  "outfits",
  "export",
] as const;
type Mode = (typeof modes)[number];
function Animations({ s, set }: { s: Scene; set: ChangeScene }) {
  const t = useT();
  return (
    <section className="controls">
      <h3>
        <Play />
        {t.animation}
      </h3>
      <div className="row">
        <select
          className="grow"
          aria-label={t.pose}
          value={s.pose}
          onChange={(e) => set({ pose: e.target.value as Scene["pose"] })}
        >
          {poses.map((p) => (
            <option key={p} value={p}>
              {t[p]}
            </option>
          ))}
        </select>
        <Icon
          id={s.playing ? "pause" : "resume"}
          active={s.playing}
          onClick={() => set({ playing: !s.playing })}
        >
          {s.playing ? <Pause /> : <Play />}
        </Icon>
        <Icon
          id="reset"
          onClick={() => set({ pose: "idle", speed: 1, blend: 1 })}
        >
          <RotateCcw />
        </Icon>
      </div>
      <Slider
        label={t.speed}
        min={0.1}
        max={3}
        step={0.05}
        value={s.speed}
        set={(speed) => set({ speed })}
        unit="×"
      />
      <Slider
        label={t.blend}
        min={0}
        max={1}
        step={0.01}
        value={s.blend}
        set={(blend) => set({ blend })}
      />
    </section>
  );
}
function CameraControls({ s, set }: { s: Scene; set: ChangeScene }) {
  const { a } = useHub(),
    t = useT();
  return (
    <section className="controls camera-controls">
      <h3>
        <Camera />
        {t.camera}
      </h3>
      <div className="row">
        <button onClick={() => set({ pitch: 0, yaw: 0 })}>{t.front}</button>
        <button onClick={() => set({ yaw: Math.PI, pitch: 0.1 })}>
          {t.rear}
        </button>
        <Icon
          id="fit"
          onClick={() =>
            set({ yaw: -0.38, pitch: 0.11, dx: 0, dy: 0, zoom: 1 })
          }
        >
          <Scan />
        </Icon>
      </div>
      <Slider
        label={t.scale}
        min={0.33}
        max={4}
        step={0.01}
        value={Number(s.zoom.toFixed(2))}
        set={(zoom) => set({ zoom })}
        unit="×"
      />
      <Slider
        label={t.rotation}
        min={-180}
        max={180}
        value={Math.round(Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw)) / rad)}
        set={(v) => set({ yaw: v * rad })}
        unit="°"
      />
      <h3>
        <Sun />
        {t.lighting}
      </h3>
      <Slider
        label={t.brightness}
        min={0.35}
        max={2}
        step={0.05}
        value={s.light}
        set={(light) => set({ light })}
      />
      <Slider
        label={t.direction}
        min={-180}
        max={180}
        value={Math.round(s.direction / rad)}
        set={(v) => set({ direction: v * rad })}
        unit="°"
      />
      <div className="row">
        <select
          aria-label={t.background}
          className="grow"
          value={s.background}
          onChange={(e) =>
            set({ background: e.target.value as Scene["background"] })
          }
        >
          {(["stage", "sky", "plain", "transparent", "custom"] as const).map(
            (k) => (
              <option key={k} value={k}>
                {t[k]}
              </option>
            ),
          )}
        </select>
        {s.background === "plain" && (
          <input
            type="color"
            aria-label={t.background}
            value={s.color}
            onChange={(e) => set({ color: e.target.value })}
          />
        )}
        <Icon id="grid" active={s.grid} onClick={() => set({ grid: !s.grid })}>
          <Grid2x2 />
        </Icon>
      </div>
      {s.background === "custom" && (
        <Drop
          small
          accept="image/png,image/jpeg"
          onFile={async (file) => {
            const image = await normalize(file, "wallpaper");
            set({ image });
          }}
        >
          <ImageIcon />
          {s.image || a.wallpaper ? t.custom : t.drop}
        </Drop>
      )}
    </section>
  );
}
function VectorInput({
  name,
  value,
  onChange,
}: {
  name: keyof Transform;
  value: Vec;
  onChange: (v: Vec) => void;
}) {
  const t = useT(),
    limits = {
      scale: [0.1, 4, 0.1],
      position: [-24, 24, 0.25],
      rotation: [-360, 360, 1],
    };
  const [min, max, step] = limits[name];
  return (
    <div className="xyz">
      <span>{t[name]}</span>
      {value.map((n, i) => (
        <input
          key={i + "-" + n}
          aria-label={t[name] + " " + "XYZ"[i]}
          title={"XYZ"[i]}
          type="number"
          step={step}
          min={min}
          max={max}
          defaultValue={n}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const v = e.target.valueAsNumber;
            const next = [...value] as Vec;
            next[i] = Number.isFinite(v)
              ? Math.min(max, Math.max(min, +v.toFixed(3)))
              : n;
            e.target.value = String(next[i]);
            if (next[i] !== n) onChange(next);
          }}
        />
      ))}
    </div>
  );
}
export function Studio() {
  const { a, items, c, look, wear, go, editTexture, editMesh, notify, error } =
      useHub(),
    t = useT();
  const [mode, show] = useState<Mode>("model"),
    [slot, focus] = useState<Slot>("hat");
  const [s, update] = useState<Scene>(() => ({
    ...stage(
      c.settings.motion &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    theme: c.settings.theme,
  }));
  const [slotPick, pick] = useState<Slot>(),
    [dialog, open] = useState<"save" | "import" | "bridge">();
  const [hidden, hide] = useState<Partial<Record<Slot, boolean>>>({});
  const [wide, toggle] = useState(false),
    [size, resize] = useState(1536),
    [transparent, cut] = useState(true),
    [saving, busy] = useState(false);
  const timer = useRef(0);
  const set: ChangeScene = (patch) => update((prev) => ({ ...prev, ...patch }));
  const item = (k: Slot) => items.find((i) => i.id === look.items[k]);
  const current = item(slot),
    legacy = legacySkin(item("skin")?.texture);
  const shown = slots.reduce((p, k) => (hidden[k] ? equip(p, k) : p), look);
  const transform = look.transforms[slot] ?? identity();
  const change = (patch: Partial<Transform>) =>
    wear({
      ...look,
      transforms: { ...look.transforms, [slot]: { ...transform, ...patch } },
    });
  const choose = (k: Slot, id: string) => {
    wear(equip(look, k, id));
    focus(k);
    hide({ ...hidden, [k]: false });
  };
  function tab(m: Mode) {
    if (m === "texture") {
      editTexture(item("skin")?.id || "lune");
      return;
    }
    if (m === "outfits") {
      go("outfits");
      return;
    }
    if (m === "properties" && slot === "skin") focus("hat");
    show(m);
  }
  const exportImage = async () => {
    try {
      busy(true);
      const url = await snapshot(
        { look: shown, items },
        transparent ? { ...s, grid: false, background: "transparent" } : s,
        s.image || a.wallpaper,
        timer.current,
        size,
      );
      if (
        await saveAs("Astral-" + (item("skin")?.name || "Studio"), "png", url)
      )
        notify();
    } catch (e) {
      error(e);
    } finally {
      busy(false);
    }
  };
  const choice = (k: Slot) => (
    <div className="choice" key={k}>
      <button className="grow" onClick={() => pick(k)}>
        {t[k]}
      </button>
      <select
        aria-label={t[k]}
        value={look.items[k] || ""}
        onChange={(e) => choose(k, e.target.value)}
      >
        {(k !== "skin" || !item(k)) && <option value="">{t.none}</option>}
        {items
          .filter((i) => i.slot === k)
          .map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
      </select>
    </div>
  );
  return (
    <section className="workshop">
      <div className="row section-head">
        <Box />
        <Heading id="studio" sub="studioSub">
          <Menu
            side="end"
            title={t.project}
            label={
              <>
                <Layers />
                <span className="grow">
                  {a.outfits.find(
                    (o) => JSON.stringify(o.look) === JSON.stringify(look),
                  )?.name || t.outfits}
                </span>
                <ChevronDown />
              </>
            }
          >
            {a.outfits.map((o) => (
              <button
                key={o.id}
                onClick={() => {
                  wear(o.look);
                  hide({});
                }}
              >
                {o.name}
              </button>
            ))}
            <button onClick={() => open("import")}>
              <Plus />
              {t.import}
            </button>
            <button onClick={() => go("outfits")}>
              <Shirt />
              {t.outfitLibrary}
            </button>
          </Menu>
          <Icon id="newMesh" onClick={() => editMesh()}>
            <Plus />
          </Icon>
          <Icon id="bridge" onClick={() => open("bridge")}>
            <Gamepad2 />
          </Icon>
          <Icon id="createOutfit" onClick={() => open("save")} active>
            <Save />
          </Icon>
          <Icon
            id={s.playing ? "pause" : "resume"}
            onClick={() => set({ playing: !s.playing })}
          >
            {s.playing ? <Pause /> : <Play />}
          </Icon>
        </Heading>
      </div>
      <div className="row mode-row">
        <div className="tabs">
          {modes.map((k, i) => {
            const I = [
              Box,
              SlidersHorizontal,
              Paintbrush,
              Play,
              Shirt,
              Download,
            ][i];
            return (
              <button
                key={k}
                className={mode === k ? "primary" : ""}
                onClick={() => tab(k)}
              >
                <I />
                {t[k]}
              </button>
            );
          })}
        </div>
        <Icon id={wide ? "expand" : "collapse"} onClick={() => toggle(!wide)}>
          <PanelLeft />
        </Icon>
      </div>
      <div className={"studio-layout" + (wide ? " wide" : "")}>
        {!wide && (
          <div className="panel tree">
            <div className="row">
              <h3 className="grow">{t.assets}</h3>
              <Icon id="import" onClick={() => open("import")}>
                <Plus />
              </Icon>
            </div>
            <details open>
              <summary>{t.models}</summary>
              {slots
                .filter((k) => item(k))
                .map((k) => (
                  <button
                    key={k}
                    className={
                      mode === "properties" && slot === k ? "current" : ""
                    }
                    onClick={() => {
                      focus(k);
                      show(k === "skin" ? "model" : "properties");
                    }}
                  >
                    <Box />
                    <span className="grow">{item(k)?.name}</span>
                  </button>
                ))}
            </details>
            <details open>
              <summary>{t.textures}</summary>
              {slots
                .filter((k) => item(k)?.texture)
                .map((k) => (
                  <button key={k} onClick={() => editTexture(item(k)!.id)}>
                    <Grid2x2 />
                    <span className="grow">{item(k)?.name}.png</span>
                  </button>
                ))}
            </details>
            <details open>
              <summary>{t.motion}</summary>
              {poses.map((p) => (
                <button
                  key={p}
                  className={s.pose === p ? "current" : ""}
                  onClick={() => set({ pose: p, playing: true })}
                >
                  <Play />
                  {t[p]}
                </button>
              ))}
            </details>
          </div>
        )}
        <Viewport scene={s} set={set} look={shown} frameRef={timer} />
        <div className="panel inspector">
          {mode === "model" && (
            <>
              <section className="controls">
                <h3>
                  <Shirt />
                  {t.appearance}
                </h3>
                <div className="choice">
                  <span>{t.model}</span>
                  <select
                    aria-label={t.model}
                    disabled={legacy}
                    value={look.slim && !legacy ? "slim" : "classic"}
                    onChange={(e) =>
                      wear({ ...look, slim: e.target.value === "slim" })
                    }
                  >
                    <option value="classic">Classic</option>
                    <option value="slim">Slim</option>
                  </select>
                </div>
                {legacy && (
                  <small className="legacy-note">{t.legacyClassic}</small>
                )}
                {slots.map(choice)}
              </section>
              <Animations s={s} set={set} />
            </>
          )}
          {mode === "properties" && (
            <>
              <section className="controls">
                <h3>
                  <Shirt />
                  {t.properties}
                </h3>
                <div className="row">
                  <button className="model-sample" onClick={() => pick(slot)}>
                    {current ? <Art item={current} /> : <Plus />}
                  </button>
                  <div className="grow fields">
                    <select
                      aria-label={t.slot}
                      value={slot}
                      onChange={(e) => focus(e.target.value as Slot)}
                    >
                      {slots.slice(1).map((k) => (
                        <option key={k} value={k}>
                          {t[k]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t.name}
                      value={look.items[slot] || ""}
                      onChange={(e) => choose(slot, e.target.value)}
                    >
                      <option value="">{t.none}</option>
                      {items
                        .filter((i) => i.slot === slot)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                {current?.parts && (
                  <button onClick={() => editMesh(current.id)}>
                    <Box />
                    {t.editMesh}
                  </button>
                )}
                {current && (
                  <>
                    <div className="row">
                      <span className="grow">{t.visible}</span>
                      <Toggle
                        label={t.visible}
                        checked={!hidden[slot]}
                        set={(v) => hide({ ...hidden, [slot]: !v })}
                      />
                    </div>
                    <div className="row">
                      <h3 className="grow">
                        <Move3d />
                        {t.transform}
                      </h3>
                      <Icon id="reset" onClick={() => change(identity())}>
                        <RotateCcw />
                      </Icon>
                    </div>
                    {(["position", "rotation", "scale"] as const).map((k) => (
                      <VectorInput
                        key={slot + k}
                        name={k}
                        value={transform[k]}
                        onChange={(v) => change({ [k]: v })}
                      />
                    ))}
                  </>
                )}
              </section>
              <Animations s={s} set={set} />
            </>
          )}
          {mode === "animation" && (
            <>
              <Animations s={s} set={set} />
              <CameraControls s={s} set={set} />
            </>
          )}
          {mode === "export" && (
            <>
              <section className="controls">
                <h3>
                  <ImageIcon />
                  {t.exportPng}
                </h3>
                <label className="choice">
                  {t.size}
                  <select
                    value={size}
                    onChange={(e) => resize(+e.target.value)}
                  >
                    {[512, 1024, 1536, 2048].map((n) => (
                      <option key={n} value={n}>
                        {n} × {n}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="row">
                  <span className="grow">{t.transparent}</span>
                  <Toggle
                    label={t.transparent}
                    checked={transparent}
                    set={cut}
                  />
                </div>
                <button
                  className="primary"
                  onClick={exportImage}
                  disabled={saving}
                >
                  <Download />
                  {saving ? t.loading : t.exportPng}
                </button>
                <button onClick={() => open("bridge")}>
                  <Gamepad2 />
                  {t.bridge}
                </button>
                <button onClick={() => open("save")}>
                  <Save />
                  {t.createOutfit}
                </button>
              </section>
              <CameraControls s={s} set={set} />
            </>
          )}
        </div>
      </div>
      {dialog === "bridge" && (
        <Bridge look={shown} close={() => open(undefined)} />
      )}
      {dialog === "save" && (
        <OutfitDialog look={shown} close={() => open(undefined)} />
      )}
      {dialog === "import" && (
        <ImportItem
          close={() => open(undefined)}
          onDone={(i) => choose(i.slot, i.id)}
        />
      )}
      {slotPick && (
        <CosmeticPicker
          slot={slotPick}
          pick={(id) => choose(slotPick, id)}
          close={() => pick(undefined)}
        />
      )}
    </section>
  );
}
