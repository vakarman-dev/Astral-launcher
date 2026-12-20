import { useState } from "react";
import {
  Plus,
  Download,
  Upload,
  Star,
  Trash2,
  Pencil,
  Box,
  Check,
  Shirt,
} from "lucide-react";
import { describe } from "../model";
import { useT, Icon, Dialog, Heading } from "../ui";
import { useHub } from "./hub";
import { Back, Favorite, SearchBox, Drop } from "./widgets";
import { jsonFile, saveAs } from "./media";
import { packLook, unpackLook } from "./portable";
import { Art, snapshot, Viewport } from "../studio/Viewport";
import { equip, slots, stage, type Look, type Outfit } from "../studio/types";
export function OutfitDialog({
  close,
  current,
  look: origin,
  exporting = false,
  onSave,
}: {
  close: () => void;
  look: Look;
  current?: Outfit;
  exporting?: boolean;
  onSave?: (id: string) => void;
}) {
  const { items, change, notify, a } = useHub(),
    t = useT();
  const [name, set] = useState(current?.name || "");
  const [look, update] = useState(origin),
    [image, include] = useState(true);
  const [busy, wait] = useState(false),
    [failure, fail] = useState("");
  const included = slots.filter((k) => origin.items[k]);
  async function save() {
    if (!name.trim() || busy) return;
    wait(true);
    fail("");
    const id = current?.id || crypto.randomUUID();
    try {
      if (exporting) {
        const preview = image
          ? await snapshot(
              { items, look },
              { ...stage(), background: "transparent", grid: false },
              a.wallpaper,
              0,
              512,
            )
          : undefined;
        const data = packLook(
          current?.name || name.trim(),
          look,
          items,
          undefined,
          preview,
        );
        if (!(await saveAs(name, "astraloutfit", data))) return;
      } else {
        if (
          !change((prev) => ({
            ...prev,
            outfits: [
              { id, name: name.trim(), look },
              ...prev.outfits.filter((o) => o.id !== id),
            ],
          }))
        )
          return;
        onSave?.(id);
      }
      close();
      notify();
    } catch (e) {
      fail(describe(e, t));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      title={exporting ? t.exportOutfit : current ? t.edit : t.createOutfit}
      close={close}
    >
      <div className="outfit-dialog">
        <Art look={look} />
        <div className="fields">
          <label>
            {exporting ? t.fileName : t.name}
            <input
              autoFocus
              value={name}
              maxLength={48}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && Object.keys(look.items).length)
                  void save();
              }}
            />
          </label>
          {exporting && <small>ASTRAL Outfit · .astraloutfit</small>}
          <strong>{t.include}</strong>
          {included.map((k) => (
            <label key={k} className="row">
              <input
                type="checkbox"
                checked={!!look.items[k]}
                onChange={(e) =>
                  update(
                    e.target.checked
                      ? {
                          ...look,
                          items: { ...look.items, [k]: origin.items[k] },
                          transforms: {
                            ...look.transforms,
                            [k]: origin.transforms[k],
                          },
                        }
                      : equip(look, k),
                  )
                }
              />
              {t[k]}
            </label>
          ))}
        </div>
      </div>
      {exporting && (
        <label className="row">
          <input
            type="checkbox"
            checked={image}
            onChange={(e) => include(e.target.checked)}
          />
          {t.withPreview}
        </label>
      )}
      {failure && (
        <p role="alert" className="danger">
          {failure}
        </p>
      )}
      <footer>
        <button onClick={close}>{t.cancel}</button>
        <button
          className="primary"
          disabled={!name.trim() || !Object.keys(look.items).length || busy}
          onClick={save}
        >
          {busy ? t.loading : exporting ? t.export : current ? t.save : t.new}
        </button>
      </footer>
    </Dialog>
  );
}
export function Outfits() {
  const { a, c, look, items, wear, go, confirm, change, notify } = useHub(),
    t = useT();
  const [chosen, set] = useState(a.outfits[0]?.id),
    [q, search] = useState(""),
    [fav, filter] = useState(false);
  const [dialog, open] = useState<"save" | "edit" | "export" | "import">();
  const [scene, update] = useState(() => stage(c.settings.motion));
  const list = a.outfits.filter(
    (o) =>
      (!fav || a.favorites.includes(o.id)) &&
      o.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const selected = list.find((o) => o.id === chosen) ?? list[0];
  const current = selected?.look || look;
  function remove(o: Outfit) {
    confirm({
      title: o.name,
      text: "outfitDelete",
      button: "delete",
      run: () =>
        change((prev) => ({
          ...prev,
          outfits: prev.outfits.filter((i) => i.id !== o.id),
          favorites: prev.favorites.filter((id) => id !== o.id),
        })),
    });
  }
  const select = (id: string) => {
    filter(false);
    search("");
    set(id);
  };
  return (
    <>
      <div className="row section-head">
        <Back onClick={() => go("cosmetics")} />
        <Shirt />
        <Heading id="outfitLibrary" sub="outfitSub">
          <button onClick={() => open("import")}>
            <Upload />
            {t.import}
          </button>
          <button className="primary" onClick={() => open("save")}>
            <Plus />
            {t.createOutfit}
          </button>
        </Heading>
      </div>
      <div className="outfit-layout">
        <div className="outfit-menu">
          <div className="row">
            <SearchBox value={q} set={search} />
            <Icon id="favorites" active={fav} onClick={() => filter(!fav)}>
              <Star fill={fav ? "currentColor" : "none"} />
            </Icon>
          </div>
          {list.map((o) => (
            <div
              className={"row set-row " + (o === selected ? "picked" : "")}
              key={o.id}
            >
              <button className="grow" onClick={() => set(o.id)}>
                <Art
                  item={items.find((i) => i.id === o.look.items.skin)}
                  look={o.look}
                />
                <span className="grow">
                  {o.name}
                  <small>
                    {t.items} · {Object.keys(o.look.items).length}
                  </small>
                </span>
              </button>
              <Favorite id={o.id} />
            </div>
          ))}
          {!list.length && <p>{q || fav ? t.nothing : t.empty}</p>}
        </div>
        <Viewport
          scene={scene}
          set={(v) => update({ ...scene, ...v })}
          look={current}
          tools={false}
        />
        <div className="outfit-props panel">
          <div className="row">
            <h2 className="grow">{selected?.name || t.preview}</h2>
            {selected && <Favorite id={selected.id} />}
          </div>
          <small>
            {current.slim ? "Slim" : "Classic"} · {t.items}{" "}
            {Object.keys(current.items).length}
          </small>
          {slots
            .filter((k) => current.items[k])
            .map((k) => {
              const item = items.find((i) => i.id === current.items[k]);
              return (
                item && (
                  <div className="row worn" key={k}>
                    <Art item={item} />
                    <span className="grow">
                      <small>{t[k]}</small>
                      {item.name}
                    </span>
                  </div>
                )
              );
            })}
        </div>
      </div>
      <footer>
        {selected && (
          <>
            <Icon id="delete" onClick={() => remove(selected)}>
              <Trash2 />
            </Icon>
            <button onClick={() => open("edit")}>
              <Pencil />
              {t.edit}
            </button>
            <button onClick={() => open("export")}>
              <Download />
              {t.exportOutfit}
            </button>
          </>
        )}
        <button
          onClick={() => {
            if (wear(current)) go("studio");
          }}
        >
          <Box />
          {t.studio}
        </button>
        {selected && (
          <button
            className="primary"
            onClick={() => {
              if (wear(selected.look)) notify();
            }}
          >
            <Check />
            {t.useOutfit}
          </button>
        )}
      </footer>
      {dialog === "import" ? (
        <Dialog title={t.import} close={() => open(undefined)}>
          <Drop
            accept=".astraloutfit,.json"
            onFile={async (file) => {
              const x = await unpackLook(await jsonFile(file), "outfit", items),
                id = crypto.randomUUID();
              if (
                !change((prev) => ({
                  ...prev,
                  cosmetics: [...prev.cosmetics, ...x.extra],
                  outfits: [
                    { id, name: x.name, look: x.look },
                    ...prev.outfits,
                  ],
                }))
              )
                return;
              select(id);
              open(undefined);
              notify();
            }}
          />
        </Dialog>
      ) : (
        dialog && (
          <OutfitDialog
            close={() => open(undefined)}
            current={dialog === "save" ? undefined : selected}
            look={dialog === "save" ? look : current}
            exporting={dialog === "export"}
            onSave={select}
          />
        )
      )}
    </>
  );
}
