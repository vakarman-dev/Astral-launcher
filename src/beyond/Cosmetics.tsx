import { Bridge } from "./Bridge";
import { useEffect, useState } from "react";
import {
  Star,
  Shirt,
  Download,
  Upload,
  Box,
  Trash2,
  Pencil,
  Check,
  Archive,
  Gamepad2,
  Ellipsis,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { Heading, Icon, useT, Dialog, Menu } from "../ui";
import { describe } from "../model";
import { useHub } from "./hub";
import { Drop, Favorite, SearchBox } from "./widgets";
import { normalize, saveAs, jsonFile } from "./media";
import { packItem, unpackItem } from "./portable";
import { Art, Viewport } from "../studio/Viewport";
import {
  slots,
  stage,
  equip,
  removeCosmetic,
  type Cosmetic,
  type Slot,
} from "../studio/types";
import { OutfitDialog } from "./Outfits";

export function CosmeticPicker({
  slot,
  close,
  pick,
}: {
  slot: Slot;
  close: () => void;
  pick: (id: string) => void;
}) {
  const { items, look } = useHub(),
    t = useT(),
    pageSize = 6;
  const list = items.filter((i) => i.slot === slot);
  const [id, select] = useState(look.items[slot] || list[0]?.id);
  const [page, set] = useState(
    Math.max(0, Math.floor(list.findIndex((i) => i.id === id) / pageSize)),
  );
  const n = Math.ceil(list.length / pageSize);
  return (
    <Dialog title={t.selectItem + " · " + t[slot]} close={close}>
      <div className="picker-grid">
        {list.slice(page * pageSize, (page + 1) * pageSize).map((item) => (
          <button
            key={item.id}
            title={item.name}
            className={id === item.id ? "picked" : ""}
            onClick={() => select(item.id)}
            onDoubleClick={() => {
              pick(item.id);
              close();
            }}
          >
            <Art item={item} />
            <small>{item.name}</small>
          </button>
        ))}
      </div>
      {n > 1 && (
        <div className="row pager">
          <Icon id="prev" disabled={!page} onClick={() => set(page - 1)}>
            <ChevronLeft />
          </Icon>
          {page + 1} / {n}
          <Icon
            id="next"
            disabled={page === n - 1}
            onClick={() => set(page + 1)}
          >
            <ChevronRight />
          </Icon>
        </div>
      )}
      <footer>
        <button onClick={close}>{t.cancel}</button>
        <button
          className="primary"
          disabled={!id}
          onClick={() => {
            pick(id);
            close();
          }}
        >
          {t.select}
        </button>
      </footer>
    </Dialog>
  );
}
export function ImportItem({
  close,
  file,
  onDone,
  initial,
}: {
  close: () => void;
  file?: File;
  onDone?: (item: Cosmetic) => void;
  initial?: Slot;
}) {
  const { change, notify } = useHub(),
    t = useT();
  const [chosen, set] = useState<File | undefined>(file),
    [kind, type] = useState<"skin" | "cape">(
      initial === "cape" ? "cape" : "skin",
    );
  const [item, show] = useState<Cosmetic>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [name, rename] = useState("");
  const model = !!chosen && !/\.png$/i.test(chosen.name);
  useEffect(() => {
    show(undefined);
    fail("");
    if (!chosen) return;
    let current = true;
    wait(true);
    (async () => {
      const parsed: Cosmetic = model
        ? await unpackItem(await jsonFile(chosen))
        : {
            id: crypto.randomUUID(),
            slot: kind,
            texture: await normalize(chosen, kind),
            name: chosen.name
              .replace(/\.png$/i, "")
              .slice(0, 48)
              .trim(),
          };
      if (current) {
        show(parsed);
        rename(parsed.name);
      }
    })()
      .catch((e) => {
        if (current) fail(describe(e, t));
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [chosen, kind]);
  return (
    <Dialog title={t.importCosmetic} close={close}>
      <p>{t.categoryHint}</p>
      <div className="tabs">
        {(["skin", "cape"] as const).map((s) => (
          <button
            key={s}
            onClick={() => type(s)}
            className={s === kind ? "primary" : ""}
          >
            {t[s]} · PNG
          </button>
        ))}
      </div>
      <Drop
        accept=".png,.astralcosmetic,.json"
        prompt="PNG · .astralcosmetic"
        onFile={set}
      />
      {busy && <p>{t.loading}</p>}
      {error && (
        <p role="alert" className="danger">
          {chosen?.name} · {error}
        </p>
      )}
      {item && (
        <div className="row upload-preview">
          <Art item={item} />
          <label className="grow">
            {t[item.slot]}
            <input
              maxLength={48}
              aria-label={t.name}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
        </div>
      )}
      <footer>
        <button onClick={close}>{t.cancel}</button>
        <button
          className="primary"
          disabled={!item || !name.trim() || busy}
          onClick={() => {
            if (!item || !name.trim()) return;
            const result = { ...item, name: name.trim() };
            if (
              !change((prev) => ({
                ...prev,
                cosmetics: [result, ...prev.cosmetics],
              }))
            )
              return;
            close();
            onDone?.(result);
            notify();
          }}
        >
          <Upload />
          {t.import}
        </button>
      </footer>
    </Dialog>
  );
}
function Detail({ item, close }: { item: Cosmetic; close: () => void }) {
  const {
      c,
      look,
      wear,
      go,
      change,
      a,
      notify,
      confirm,
      error,
      editMesh,
      editTexture,
    } = useHub(),
    t = useT();
  const chosen = look.items[item.slot] === item.id;
  const newLook = equip(look, item.slot, item.id);
  const [scene, set] = useState(() => ({
    ...stage(c.settings.motion),
    yaw: ["pack", "cape"].includes(item.slot) ? 2.72 : -0.39,
  }));
  const [name, rename] = useState(item.name);
  const custom = a.cosmetics.some((i) => i.id === item.id);
  function remove() {
    close();
    confirm({
      title: item.name,
      text: "itemDelete",
      button: "delete",
      run: () => change((prev) => removeCosmetic(prev, item.id)),
    });
  }
  function save() {
    if (custom && name.trim() && name.trim() !== item.name) {
      return change((prev) => ({
        ...prev,
        cosmetics: prev.cosmetics.map((i) =>
          i.id === item.id ? { ...i, name: name.trim() } : i,
        ),
      }));
    }
    return true;
  }
  function download(png: boolean) {
    saveAs(
      name,
      png ? "png" : "astralcosmetic",
      png
        ? item.texture
        : packItem({ ...item, name: name.trim() || item.name }),
    )
      .then((ok) => {
        if (ok) {
          close();
          notify();
        }
      })
      .catch(error);
  }
  return (
    <Dialog title={t[item.slot]} close={close}>
      <div className="item-tools row">
        {custom ? (
          <input
            className="grow"
            maxLength={48}
            aria-label={t.name}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        ) : (
          <h2 className="grow">{name}</h2>
        )}
        {custom && name !== item.name && (
          <Icon
            id="save"
            disabled={!name.trim()}
            onClick={() => {
              if (save()) {
                close();
                notify();
              }
            }}
          >
            <Check />
          </Icon>
        )}
        <Favorite id={item.id} />
      </div>
      <div className="item-stage">
        <Viewport
          scene={scene}
          set={(v) => set({ ...scene, ...v })}
          look={newLook}
        />
      </div>
      <p>{t.bridgeNote}</p>
      <div className="row toolstrip">
        {custom && (
          <Icon id="delete" onClick={remove}>
            <Trash2 />
          </Icon>
        )}
        <Icon id="export" onClick={() => download(false)}>
          <Archive />
        </Icon>
        {item.parts && (
          <button
            className="mini"
            onClick={() => {
              if (save()) editMesh(item.id);
            }}
          >
            <Box />
            {t.editMesh}
          </button>
        )}
        {item.texture && (
          <>
            <button className="mini" onClick={() => download(true)}>
              <Download />
              PNG
            </button>
            <button
              className="mini"
              onClick={() => {
                if (save()) editTexture(item.id);
              }}
            >
              <Pencil />
              {t.textureEditor}
            </button>
          </>
        )}
      </div>
      <footer>
        <button
          onClick={() => {
            if (save() && wear(newLook)) go("studio");
          }}
        >
          <Box />
          {t.studio}
        </button>
        <button
          className="primary"
          onClick={() => {
            if (
              save() &&
              wear(
                chosen && item.slot !== "skin"
                  ? equip(look, item.slot)
                  : newLook,
              )
            ) {
              close();
              notify();
            }
          }}
        >
          <Check />
          {chosen && item.slot !== "skin" ? t.unequip : t.equip}
        </button>
      </footer>
    </Dialog>
  );
}
export function Cosmetics() {
  const { a, items, look, go, editMesh } = useHub(),
    t = useT();
  const [tab, set] = useState<"all" | Slot>("all"),
    [q, search] = useState(""),
    [favorites, filter] = useState(false);
  const [selected, open] = useState<Cosmetic>(),
    [bridge, show] = useState(false);
  const [adding, add] = useState<true | File>(),
    [over, hover] = useState(false),
    [outfit, save] = useState(false);
  const sorted = items
    .slice()
    .sort(
      (x, y) =>
        Number(a.favorites.includes(y.id)) - Number(a.favorites.includes(x.id)),
    );
  const results = sorted.filter(
    (i) =>
      (!favorites || a.favorites.includes(i.id)) &&
      (i.name + " " + t[i.slot]).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const list = results.filter((i) => tab === "all" || i.slot === tab);
  return (
    <section
      className={"gallery" + (over ? " over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        hover(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          hover(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        hover(false);
        if (e.dataTransfer.files[0]) add(e.dataTransfer.files[0]);
      }}
    >
      <div className="row section-head">
        <Shirt />
        <Heading id="cosmetics" sub="cosmeticsSub">
          <button onClick={() => go("outfits")}>
            <Shirt />
            {t.outfits}
          </button>
          <button className="primary" onClick={() => add(true)}>
            <Upload />
            {t.import}
          </button>
          <Menu title={t.more} side="end" label={<Ellipsis />}>
            <button onClick={() => editMesh()}>
              <Box />
              {t.newMesh}
            </button>
            <button onClick={() => show(true)}>
              <Gamepad2 />
              {t.bridge}
            </button>
            <button onClick={() => save(true)}>
              <Shirt />
              {t.createOutfit}
            </button>
            <button onClick={() => go("studio")}>
              <Box />
              {t.studio}
            </button>
          </Menu>
        </Heading>
      </div>
      <div className="row gallery-search">
        <div className="tabs">
          {(["all", ...slots] as const).map((s) => (
            <button
              key={s}
              aria-pressed={tab === s}
              className={tab === s ? "primary" : ""}
              onClick={() => set(s)}
            >
              {t[s]}{" "}
              <span>
                {s === "all"
                  ? results.length
                  : results.filter((i) => i.slot === s).length}
              </span>
            </button>
          ))}
        </div>
        <div className="row">
          <Icon
            id="favorites"
            active={favorites}
            onClick={() => filter(!favorites)}
          >
            <Star fill={favorites ? "currentColor" : "none"} />
          </Icon>
          <SearchBox value={q} set={search} />
        </div>
      </div>
      <div className="tile-grid">
        {list.map((i) => (
          <div key={i.id} className="tile">
            <button
              className="tile-body"
              onClick={() => open(i)}
              onContextMenu={(e) => {
                e.preventDefault();
                open(i);
              }}
            >
              <Art item={i} />
              <b>{i.name}</b>
              <small>{t[i.slot]}</small>
            </button>
            {look.items[i.slot] === i.id && (
              <span className="check" title={t.equipped}>
                <Check />
              </span>
            )}
            <Favorite id={i.id} />
          </div>
        ))}
      </div>
      {!list.length && <p>{t.nothing}</p>}
      {bridge && <Bridge look={look} close={() => show(false)} />}
      {selected && <Detail item={selected} close={() => open(undefined)} />}
      {adding && (
        <ImportItem
          initial={tab === "all" ? undefined : tab}
          file={adding === true ? undefined : adding}
          close={() => add(undefined)}
          onDone={(item) => {
            set(item.slot);
            filter(false);
            search("");
          }}
        />
      )}
      {outfit && <OutfitDialog close={() => save(false)} look={look} />}
    </section>
  );
}
