import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pencil,
  Eraser,
  PaintBucket,
  Pipette,
  Square,
  Slash,
  BoxSelect,
  Move,
  Undo2,
  Redo2,
  Save,
  Ellipsis,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Combine,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  Download,
  Upload,
  FolderDown,
  Shirt,
  Scan,
} from "lucide-react";
import { Icon, Heading, Dialog, Menu, useT } from "../ui";
import { useHub, beforeLeave } from "../beyond/hub";
import { Slider, Back, Drop } from "../beyond/widgets";
import { saveAs, jsonFile, bitmap } from "../beyond/media";
import { stage, equip, type Cosmetic } from "./types";
import { Viewport } from "./Viewport";
import { MiniLayer, PixelSurface } from "./PixelSurface";
import {
  encode,
  fromTexture,
  flatten,
  tools,
  rgba,
  toHex,
  packDocument,
  unpackDocument,
  replaceLayer,
  removeLayer,
  newLayer,
  shiftLayer,
  merge,
  type DocumentState,
  type Tool,
} from "./pixels";
const keys = ["B", "E", "G", "I", "R", "L", "S", "V"];
const icons = [
  Pencil,
  Eraser,
  PaintBucket,
  Pipette,
  Square,
  Slash,
  BoxSelect,
  Move,
];
const swatches = [
  "#191825",
  "#343244",
  "#5b596e",
  "#a7a5bc",
  "#ddddef",
  "#ffffff",
  "#473195",
  "#7550db",
  "#985cf3",
  "#bda5ff",
  "#fad1e9",
  "#f6c1a8",
  "#ff805b",
  "#ef536d",
  "#ffce7e",
  "#69cba2",
  "#66dff4",
  "#518ae2",
];
type Project = { doc: DocumentState; item: Cosmetic };
export function TextureEditor() {
  const { items, textureId, error } = useHub(),
    t = useT();
  const [start, load] = useState<Project>();
  const generation = useRef(0);
  async function open(id: string) {
    const key = ++generation.current;
    const item = items.find((i) => i.id === id) ?? items[0];
    try {
      if (!item.texture) throw Error("invalidPng");
      const doc = fromTexture(t.baseLayer, await bitmap(item.texture));
      if (generation.current === key) load({ item, doc });
    } catch (e) {
      error(e);
    }
  }
  useEffect(() => {
    void open(textureId || "lune");
  }, [textureId]);
  return start ? (
    <Editor key={start.doc.active} initial={start} choose={open} load={load} />
  ) : (
    <p>{t.loading}</p>
  );
}
function Editor({
  initial,
  choose,
  load,
}: {
  initial: Project;
  choose: (id: string) => void;
  load: (project: Project) => void;
}) {
  const { items, look, go, notify, change, confirm, error } = useHub(),
    t = useT();
  const { item } = initial;
  const [doc, update] = useState(initial.doc),
    [past, history] = useState<DocumentState[]>([]),
    [future, redoStack] = useState<DocumentState[]>([]);
  const [tool, set] = useState<Tool>("pencil"),
    [color, tint] = useState("#985cf3"),
    [size, setSize] = useState(1),
    [opacity, alpha] = useState(100),
    [mirror, flip] = useState(false);
  const [dialog, open] = useState<"save" | "open">(),
    [name, rename] = useState((item.name + " 2").slice(0, 48));
  const [scene, view] = useState(() => ({
      ...stage(),
      zoom: 1.16,
      yaw: item.slot === "cape" ? 2.84 : -0.34,
      grid: false,
      background: "transparent" as const,
    })),
    [solo, isolate] = useState(true);
  const flat = useMemo(() => flatten(doc), [doc]);
  const dirty = useRef(false);
  const selected = doc.layers.find((l) => l.id === doc.active)!;
  const selectedIndex = doc.layers.indexOf(selected);
  const library = useMemo(
    () => (items.some((i) => i.id === item.id) ? items : items.concat(item)),
    [items, item],
  );
  const worn = equip(
    solo
      ? {
          slim: look.slim,
          items: { skin: look.items.skin || "lune", hat: look.items.hat },
          transforms: {},
        }
      : look,
    item.slot,
    item.id,
  );
  const brush = { color: rgba(color, opacity), size, mirror };
  function commit(before: DocumentState, after: DocumentState) {
    if (before === after) return;
    dirty.current = true;
    history((prev) => [...prev.slice(-49), before]);
    redoStack([]);
    update(after);
  }
  function edit(after: DocumentState) {
    commit(doc, after);
  }
  function undo() {
    const x = past.at(-1);
    if (!x) return;
    redoStack([doc, ...future]);
    history(past.slice(0, -1));
    update(x);
    dirty.current = x !== initial.doc;
  }
  function redo() {
    const x = future[0];
    if (!x) return;
    history([...past, doc]);
    redoStack(future.slice(1));
    update(x);
    dirty.current = true;
  }
  async function exportFile(project: boolean) {
    const ok = await saveAs(
      item.name,
      project ? "astraltexture" : "png",
      project ? packDocument(doc, item) : encode(flat),
    );
    if (ok) {
      if (project) dirty.current = false;
      notify();
    }
  }
  function save() {
    if (!name.trim()) return;
    const next = {
      ...item,
      name: name.trim(),
      id: crypto.randomUUID(),
      texture: encode(flat),
    };
    const equipped = equip(look, item.slot, next.id);
    if (
      !change((prev) => ({
        ...prev,
        cosmetics: [next, ...prev.cosmetics],
        ...(prev.active
          ? {
              profiles: prev.profiles.map((p) =>
                p.id === prev.active ? { ...p, look: equipped } : p,
              ),
            }
          : { guest: equipped }),
      }))
    )
      return;
    dirty.current = false;
    open(undefined);
    go("studio");
    notify();
  }
  useEffect(() => {
    function leave(event: Event) {
      if (!dirty.current || event.defaultPrevented) return;
      event.preventDefault();
      const apply = (event as CustomEvent<() => void>).detail;
      confirm({
        title: t.textureEditor,
        text: "discard",
        button: "close",
        run: () => {
          dirty.current = false;
          apply();
        },
      });
    }
    function press(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        const k = e.code;
        if (k === "KeyS") {
          e.preventDefault();
          open("save");
        }
        if (k === "KeyZ" || k === "KeyY") {
          e.preventDefault();
          if (e.shiftKey || k === "KeyY") redo();
          else undo();
        }
        return;
      }
      const idx = keys.indexOf(e.code.slice(3));
      if (idx !== -1) set(tools[idx]);
    }
    window.addEventListener("astral-leave", leave);
    window.addEventListener("keydown", press);
    return () => {
      window.removeEventListener("astral-leave", leave);
      window.removeEventListener("keydown", press);
    };
  });
  return (
    <section className="editor-page">
      <div className="row section-head">
        <Back onClick={() => go("studio")} />
        <Pencil />
        <Heading id="textureEditor">
          <select
            value={item.id}
            aria-label={t.texture}
            onChange={(e) => {
              const id = e.target.value;
              beforeLeave(() => choose(id));
            }}
          >
            {library
              .filter((i) => i.texture)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}.png{" "}
                  {item.id === c.id && "(" + doc.w + " × " + doc.h + ")"}
                </option>
              ))}
          </select>
          <Icon id="undo" disabled={!past.length} onClick={undo}>
            <Undo2 />
          </Icon>
          <Icon id="redo" disabled={!future.length} onClick={redo}>
            <Redo2 />
          </Icon>
          <button className="primary" onClick={() => open("save")}>
            <Save />
            {t.save}
          </button>
          <Menu title={t.more} side="end" label={<Ellipsis />}>
            <button onClick={() => exportFile(false).catch(error)}>
              <Download />
              {t.exportPng}
            </button>
            <button onClick={() => exportFile(true).catch(error)}>
              <FolderDown />
              {t.exportProject}
            </button>
            <button onClick={() => beforeLeave(() => open("open"))}>
              <Upload />
              {t.importProject}
            </button>
          </Menu>
        </Heading>
      </div>
      <div className="pixel-layout">
        <div className="tools-panel">
          <div className="tool-list">
            {tools.map((k, i) => {
              const I = icons[i];
              return (
                <button
                  aria-pressed={tool === k}
                  key={k}
                  className={tool === k ? "picked" : ""}
                  title={
                    (k === "move" ? t.translateLayer : t[k]) +
                    " (" +
                    keys[i] +
                    ")"
                  }
                  onClick={() => set(k)}
                >
                  <I />
                  <span className="grow">
                    {k === "move" ? t.translateLayer : t[k]}
                  </span>
                  <kbd>{keys[i]}</kbd>
                </button>
              );
            })}
          </div>
          <div className="brush-settings fields">
            <div className="row">
              <label htmlFor="brushSize" className="grow">
                {t.size}
              </label>
              <select
                id="brushSize"
                value={size}
                onChange={(e) => setSize(+e.target.value)}
              >
                {[1, 2, 3, 4, 5, 8, 12, 16].map((k) => (
                  <option key={k} value={k}>
                    {k} px
                  </option>
                ))}
              </select>
            </div>
            <Slider
              label={t.opacity}
              min={0}
              max={100}
              value={opacity}
              unit="%"
              set={alpha}
            />
            <button
              className={mirror ? "picked" : ""}
              aria-pressed={mirror}
              title={t.mirror}
              onClick={() => flip(!mirror)}
            >
              <FlipHorizontal2 />
              <span>{t.mirror}</span>
            </button>
          </div>
        </div>
        <PixelSurface
          doc={doc}
          flat={flat}
          tool={tool}
          brush={brush}
          change={update}
          finish={commit}
          sample={(v) => {
            tint(toHex(v));
            alpha(Math.round((v[3] * 100) / 255));
            set("pencil");
          }}
        />
        <div className="layer-stack">
          <div className="panel palette">
            <h3>{t.palette}</h3>
            <div className="swatches">
              {swatches.map((s) => (
                <button
                  key={s}
                  title={s}
                  className={color === s ? "chosen" : ""}
                  style={{ background: s }}
                  onClick={() => tint(s)}
                />
              ))}
            </div>
            <div className="row current-color">
              <input
                type="color"
                aria-label={t.accent}
                value={color}
                onChange={(e) => tint(e.target.value)}
              />
              <input
                key={color}
                aria-label="HEX"
                defaultValue={color.toUpperCase()}
                maxLength={7}
                onBlur={(e) => {
                  const v = e.target.value;
                  if (/^#[0-9a-f]{6}$/i.test(v)) tint(v.toLowerCase());
                  else e.target.value = color;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </div>
          </div>
          <div className="panel layers-panel">
            <div className="row">
              <h3 className="grow">{t.layers}</h3>
              <Icon
                id="new"
                disabled={doc.layers.length === 12}
                onClick={() =>
                  edit(newLayer(doc, t.layer + " " + (doc.layers.length + 1)))
                }
              >
                <Plus />
              </Icon>
            </div>
            <div className="layers">
              {doc.layers
                .slice()
                .reverse()
                .map((l) => (
                  <div
                    key={l.id}
                    className={
                      "row layer" + (l.id === doc.active ? " picked" : "")
                    }
                  >
                    <Icon
                      id="visible"
                      onClick={() =>
                        edit(replaceLayer(doc, { visible: !l.visible }, l.id))
                      }
                    >
                      {l.visible ? <Eye /> : <EyeOff />}
                    </Icon>
                    <button
                      className="grow"
                      onClick={() => update({ ...doc, active: l.id })}
                    >
                      <MiniLayer layer={{ w: doc.w, h: doc.h, rgba: l.data }} />
                      <span className="grow">{l.name}</span>
                    </button>
                  </div>
                ))}
            </div>
            <input
              aria-label={t.name}
              key={selected.id + selected.name}
              maxLength={48}
              defaultValue={selected.name}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== selected.name)
                  edit(replaceLayer(doc, { name }));
                else e.target.value = selected.name;
              }}
            />
            <Slider
              label={t.opacity}
              min={0}
              max={100}
              value={Math.round(selected.opacity * 100)}
              unit="%"
              set={(v) => edit(replaceLayer(doc, { opacity: v / 100 }))}
            />
            <div className="row">
              <Icon
                id="layerUp"
                disabled={selectedIndex === doc.layers.length - 1}
                onClick={() => edit(shiftLayer(doc, 1))}
              >
                <ArrowUp />
              </Icon>
              <Icon
                id="layerDown"
                disabled={!selectedIndex}
                onClick={() => edit(shiftLayer(doc, -1))}
              >
                <ArrowDown />
              </Icon>
              <Icon
                id="merge"
                disabled={!selectedIndex}
                onClick={() => edit(merge(doc))}
              >
                <Combine />
              </Icon>
              <Icon
                id="delete"
                disabled={doc.layers.length < 2}
                onClick={() => edit(removeLayer(doc))}
              >
                <Trash2 />
              </Icon>
            </div>
          </div>
        </div>
        <div className="panel live">
          <h3>{t.preview}</h3>
          <Viewport
            scene={scene}
            set={(v) =>
              view((s) => ({ ...s, ...v, background: "transparent" }))
            }
            look={worn}
            items={library}
            tools={false}
            draft={{ slot: item.slot, tex: flat }}
          />
          <div className="row">
            <Icon
              id="prev"
              onClick={() => view({ ...scene, yaw: scene.yaw - 0.48 })}
            >
              <RotateCcw />
            </Icon>
            <Icon
              id="next"
              onClick={() => view({ ...scene, yaw: scene.yaw + 0.48 })}
            >
              <RotateCw />
            </Icon>
            <Icon id="cosmetics" active={!solo} onClick={() => isolate(!solo)}>
              <Shirt />
            </Icon>
            <Icon
              id="fit"
              onClick={() =>
                view({
                  ...scene,
                  zoom: 1.16,
                  pitch: 0.1,
                  yaw: -0.35,
                  dx: 0,
                  dy: 0,
                })
              }
            >
              <Scan />
            </Icon>
          </div>
        </div>
      </div>
      {dialog === "save" && (
        <Dialog title={t.saveCopy} close={() => open(undefined)}>
          <p>{t.editHint}</p>
          <div className="fields">
            <label>
              {t.name}
              <input
                autoFocus
                maxLength={48}
                value={name}
                onChange={(e) => rename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                }}
              />
            </label>
          </div>
          <footer>
            <button onClick={() => open(undefined)}>{t.cancel}</button>
            <button disabled={!name.trim()} className="primary" onClick={save}>
              <Save />
              {t.save}
            </button>
          </footer>
        </Dialog>
      )}
      {dialog === "open" && (
        <Dialog title={t.importProject} close={() => open(undefined)}>
          <Drop
            accept=".astraltexture,.json"
            onFile={async (file) =>
              load(await unpackDocument(await jsonFile(file)))
            }
          />
        </Dialog>
      )}
    </section>
  );
}
