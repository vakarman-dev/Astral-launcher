import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Plus,
  Undo2,
  Redo2,
  Copy,
  Save,
  FlipHorizontal2,
  Trash2,
  Upload,
  X,
  Brush,
  Move3d,
  Palette,
} from "lucide-react";
import { Icon, Heading, useT } from "../ui";
import { useHub } from "../beyond/hub";
import { Back, Drop, Toggle } from "../beyond/widgets";
import { normalize } from "../beyond/media";
import { Viewport } from "./Viewport";
import { stage, equip, wear, type Scene, type Piece, type Vec } from "./types";
import {
  design,
  modelSlots,
  applyTexture,
  textureSize,
  addPart,
  adjustUv,
  type AccessorySlot,
  type Model,
} from "./mesh";

function NumberBox({
  value,
  label,
  min,
  max,
  step,
  set,
}: {
  value: number;
  label: string;
  min: number;
  max: number;
  step: number;
  set: (v: number) => void;
}) {
  return (
    <input
      type="number"
      key={value}
      min={min}
      max={max}
      step={step}
      defaultValue={value}
      title={label}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const v = e.currentTarget.valueAsNumber;
        const n = Number.isFinite(v)
          ? Math.max(min, Math.min(max, +v.toFixed(3)))
          : value;
        e.currentTarget.value = String(n);
        if (value !== n) set(n);
      }}
    />
  );
}
type Frame = { model: Model; index: number };
export function ModelEditor() {
  const { items, look, meshId, change, go, c, notify, confirm } = useHub(),
    t = useT();
  const [start] = useState(() =>
    design(
      crypto.randomUUID(),
      items.find((i) => i.id === meshId),
    ),
  );
  const [name, rename] = useState(start.name);
  const [frame, setFrame] = useState<Frame>({ model: start, index: 0 }),
    [past, history] = useState<Frame[]>([]),
    [future, redoStack] = useState<Frame[]>([]);
  const [full, show] = useState(false),
    [scene, view] = useState<Scene>(() => ({
      ...stage(),
      theme: c.settings.theme,
      zoom: 1.04,
    }));
  const { model, index } = frame,
    part = model.parts[index];
  const parts = model.parts,
    limit = parts.length >= 96;
  const [waiting, wait] = useState(false);
  const saved = useRef(false);
  const readOnly = waiting;
  const itemsPlus = useMemo(() => items.concat(model), [items, model]);
  const baseLook = full
    ? look
    : {
        slim: look.slim,
        items: { skin: look.items.skin || "lune" },
        transforms: {},
      };
  const preview = equip(baseLook, model.slot, model.id);
  const resolution = textureSize(model.texture);
  function commit(next: Model, select = index) {
    if (next === model) return;
    setFrame({ model: next, index: select });
    history((old) => [...old.slice(-49), frame]);
    redoStack([]);
  }
  function undo() {
    const f = past.at(-1);
    if (!f || waiting) return;
    history(past.slice(0, -1));
    setFrame(f);
    redoStack([frame, ...future]);
  }
  function redo() {
    const f = future[0];
    if (!f || waiting) return;
    history([...past, frame]);
    setFrame(f);
    redoStack(future.slice(1));
  }
  function patch(p: Partial<Piece>) {
    commit({
      ...model,
      parts: parts.map((b, n) => (n === index ? { ...b, ...p } : b)),
    });
  }
  function add(action: "new" | "mirror" | "copy") {
    if (limit) return;
    commit(addPart(model, index, action), parts.length);
  }
  function save() {
    if (saved.current || !name.trim() || waiting) return;
    const item = { ...model, name: name.trim() };
    if (
      !change((prev) =>
        wear(
          { ...prev, cosmetics: [item, ...prev.cosmetics] },
          equip(look, item.slot, item.id),
        ),
      )
    )
      return;
    saved.current = true;
    go("studio");
    notify();
  }
  useEffect(() => {
    function leave(event: Event) {
      if (
        saved.current ||
        event.defaultPrevented ||
        (model === start && name === start.name)
      )
        return;
      event.preventDefault();
      const apply = (event as CustomEvent<() => void>).detail;
      confirm({
        title: t.meshEditor,
        text: "discard",
        button: "close",
        run: () => {
          saved.current = true;
          apply();
        },
      });
    }
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]") || !(e.ctrlKey || e.metaKey))
        return;
      if (e.code === "KeyS") {
        e.preventDefault();
        save();
        return;
      }
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "KeyZ" || e.code === "KeyY") {
        e.preventDefault();
        if (e.shiftKey || e.code === "KeyY") redo();
        else undo();
      }
    }
    window.addEventListener("astral-leave", leave);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("astral-leave", leave);
      window.removeEventListener("keydown", key);
    };
  });
  function vector(
    field: "center" | "size" | "rotation",
    label: string,
    min: number,
    max: number,
    step: number,
  ) {
    const value = part[field] || [0, 0, 0];
    return (
      <div className="xyz">
        <span>{label}</span>
        {value.map((n, i) => (
          <NumberBox
            key={field + i}
            value={n}
            min={min}
            max={max}
            step={step}
            label={label + " " + "XYZ"[i]}
            set={(v) => {
              const updated = [...value] as Vec;
              updated[i] = v;
              patch({ [field]: updated });
            }}
          />
        ))}
      </div>
    );
  }
  async function upload(f: File) {
    wait(true);
    try {
      const texture = await normalize(f, "accessory");
      commit(applyTexture(model, texture, index));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="workshop model-builder">
      <div className="row section-head">
        <Back onClick={() => go("studio")} />
        <Box />
        <Heading id="meshEditor" sub="meshIntro">
          <Icon id="undo" disabled={waiting || !past.length} onClick={undo}>
            <Undo2 />
          </Icon>
          <Icon id="redo" disabled={waiting || !future.length} onClick={redo}>
            <Redo2 />
          </Icon>
          <button
            className="primary"
            disabled={!name.trim() || waiting}
            onClick={save}
          >
            <Save />
            {t.saveCopy}
          </button>
        </Heading>
      </div>
      <div className="studio-layout">
        <div className="panel tree">
          <div className="row">
            <h3 className="grow">
              {t.parts} · {parts.length}
            </h3>
            <Icon
              id="newPart"
              disabled={limit || readOnly}
              onClick={() => add("new")}
            >
              <Plus />
            </Icon>
          </div>
          {parts.map((piece, i) => (
            <button
              type="button"
              disabled={waiting}
              key={i}
              className={index === i ? "current" : ""}
              onClick={() => setFrame({ ...frame, index: i })}
            >
              <Box style={{ color: piece.color }} />
              <span className="grow">
                {t.part} {i + 1}
              </span>
            </button>
          ))}
        </div>
        <Viewport
          scene={scene}
          set={(patch) => view((prev) => ({ ...prev, ...patch }))}
          look={preview}
          items={itemsPlus}
        />
        <div className="panel inspector">
          <fieldset disabled={readOnly}>
            <section className="controls">
              <h3>
                <Box />
                {t.model}
              </h3>
              <label className="choice">
                {t.name}
                <input
                  maxLength={48}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label className="choice">
                {t.slot}
                <select
                  value={model.slot}
                  onChange={(e) =>
                    commit({ ...model, slot: e.target.value as AccessorySlot })
                  }
                >
                  {modelSlots.map((k) => (
                    <option key={k} value={k}>
                      {t[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="choice">
                {t.anchor}
                <select
                  value={model.anchor}
                  onChange={(e) =>
                    commit({
                      ...model,
                      anchor: e.target.value as Model["anchor"],
                    })
                  }
                >
                  <option value="head">{t.head}</option>
                  <option value="body">{t.body}</option>
                </select>
              </label>
              <div className="row">
                <span className="grow">{t.fullLook}</span>
                <Toggle label={t.fullLook} checked={full} set={show} />
              </div>
            </section>
            <section className="controls">
              <div className="row">
                <h3 className="grow">
                  <Move3d />
                  {t.parts}
                </h3>
                <Icon
                  id="copyPart"
                  disabled={limit}
                  onClick={() => add("copy")}
                >
                  <Copy />
                </Icon>
                <Icon
                  id="mirrorPart"
                  disabled={limit}
                  onClick={() => add("mirror")}
                >
                  <FlipHorizontal2 />
                </Icon>
                <Icon
                  id="delete"
                  disabled={parts.length < 2}
                  onClick={() =>
                    commit(
                      { ...model, parts: parts.filter((_, i) => i !== index) },
                      Math.max(0, index - 1),
                    )
                  }
                >
                  <Trash2 />
                </Icon>
              </div>
              <div className="row mesh-picker">
                <select
                  className="grow"
                  aria-label={t.part}
                  value={index}
                  onChange={(e) =>
                    setFrame({ ...frame, index: +e.target.value })
                  }
                >
                  {parts.map((_, i) => (
                    <option key={i} value={i}>
                      {t.part} {i + 1}
                    </option>
                  ))}
                </select>
                <Icon id="newPart" disabled={limit} onClick={() => add("new")}>
                  <Plus />
                </Icon>
              </div>
              <div className="xyz axes-label">
                <span />
                <span>X</span>
                <span>Y</span>
                <span>Z</span>
              </div>
              {vector("center", t.position, -40, 40, 0.25)}
              {vector("size", t.size, 0.05, 48, 0.25)}
              {vector("rotation", t.rotation, -360, 360, 1)}
              <label className="row part-paint">
                <Palette />
                <span className="grow">{t.tint}</span>
                <code>{part.color}</code>
                <input
                  type="color"
                  value={part.color}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
            </section>
            <section className="controls">
              <h3>
                <Brush />
                {t.texture}
              </h3>
              <div className="row mesh-texture">
                {model.texture && (
                  <img alt="" className="checker" src={model.texture} />
                )}
                <Drop small accept="image/png" onFile={upload}>
                  <Upload />
                  {model.texture ? resolution + " × " + resolution : "PNG"}
                </Drop>
                {model.texture && (
                  <Icon
                    id="clear"
                    onClick={() =>
                      commit({
                        ...model,
                        texture: undefined,
                        parts: parts.map((p) => ({ ...p, uv: undefined })),
                      })
                    }
                  >
                    <X />
                  </Icon>
                )}
              </div>
              {!model.texture ? (
                <small>{t.partDims}</small>
              ) : (
                <>
                  <div className="row">
                    <span className="grow">{t.texturePart}</span>
                    <Toggle
                      label={t.texturePart}
                      checked={!!part.uv}
                      set={(v) =>
                        patch({
                          uv: v ? [0, 0, resolution, resolution] : undefined,
                        })
                      }
                    />
                  </div>
                  {part.uv && (
                    <>
                      <small>{t.textureArea}</small>
                      <div className="uv-grid">
                        {part.uv.map((n, i) => (
                          <label key={i}>
                            {"UVWH"[i]}
                            <NumberBox
                              value={n}
                              label={"UVWH"[i]}
                              min={i < 2 ? 0 : 1}
                              max={resolution}
                              step={1}
                              set={(v) =>
                                patch({
                                  uv: adjustUv(part.uv!, resolution, i, v),
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </section>
          </fieldset>
        </div>
      </div>
    </section>
  );
}
