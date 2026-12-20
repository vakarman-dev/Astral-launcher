import { useState } from "react";
import {
  Pencil,
  Plus,
  Download,
  Upload,
  UserRound,
  Ellipsis,
  Box,
  Trash2,
  Check,
  ArrowRight,
  CalendarDays,
  UserRoundCheck,
  Shirt,
} from "lucide-react";
import { useT, Icon, Heading, Dialog, Menu } from "../ui";
import { useHub } from "./hub";
import { Avatar, Back, Drop, Favorite } from "./widgets";
import { equip, type Local } from "../studio/types";
import { jsonFile, normalize, saveAs, legacySkin } from "./media";
import { packLook, unpackLook } from "./portable";

function ProfileDialog({
  profile,
  close,
}: {
  profile?: Local;
  close: () => void;
}) {
  const { a, c, look, items, change, notify } = useHub(),
    t = useT();
  const [p, set] = useState<Local>(
    () =>
      profile ?? {
        id: crypto.randomUUID(),
        name: "",
        look,
        avatar: "",
        created: Date.now(),
        instance: c.selected,
      },
  );
  const legacy = legacySkin(
    items.find((i) => i.id === p.look.items.skin)?.texture,
  );
  const patch = (u: Partial<Local>) => set((prev) => ({ ...prev, ...u }));
  const clash = a.profiles.some(
    (x) =>
      x.id !== p.id && x.name.toLowerCase() === p.name.trim().toLowerCase(),
  );
  function save() {
    if (clash || !p.name.trim()) return;
    const edited = { ...p, name: p.name.trim() };
    if (
      !change((prev) => ({
        ...prev,
        profiles: profile
          ? prev.profiles.map((i) => (i.id === edited.id ? edited : i))
          : [edited, ...prev.profiles],
        active: profile ? prev.active : p.id,
      }))
    )
      return;
    close();
    notify();
  }
  return (
    <Dialog title={profile ? t.editProfile : t.newProfile} close={close}>
      <div className="fields profile-fields">
        <label>
          {t.nickname}
          <input
            maxLength={24}
            autoFocus
            value={p.name}
            onChange={(e) => patch({ name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
            }}
          />
        </label>
        {clash && <span className="danger">{t.duplicateName}</span>}
        <div className="row avatar-tools">
          <Avatar profile={p} />
          <div className="fields">
            <b>{t.avatar}</b>
            <div className="row">
              <Drop
                accept="image/png,image/jpeg"
                small
                onFile={async (file) =>
                  patch({ avatar: await normalize(file, "avatar") })
                }
              >
                <Upload />
                {t.drop}
              </Drop>
              <button
                disabled={!p.avatar}
                onClick={() => patch({ avatar: "" })}
              >
                {t.reset}
              </button>
            </div>
          </div>
        </div>
        <div className="row">
          <label className="grow">
            {t.skin}
            <select
              value={p.look.items.skin || ""}
              onChange={(e) =>
                patch({ look: equip(p.look, "skin", e.target.value) })
              }
            >
              {!p.look.items.skin && <option value="">{t.none}</option>}
              {items
                .filter((i) => i.slot === "skin")
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="grow">
            {t.model}
            <select
              disabled={legacy}
              value={p.look.slim && !legacy ? "slim" : "classic"}
              onChange={(e) =>
                patch({ look: { ...p.look, slim: e.target.value === "slim" } })
              }
            >
              <option value="classic">Classic</option>
              <option value="slim">Slim</option>
            </select>
          </label>
        </div>
        {legacy && <small className="legacy-note">{t.legacyClassic}</small>}
        {a.outfits.length > 0 && (
          <label>
            {t.outfits}
            <select
              value={a.outfits.find((o) => o.look === p.look)?.id || ""}
              onChange={(e) =>
                patch({
                  look:
                    a.outfits.find((o) => o.id === e.target.value)?.look ??
                    look,
                })
              }
            >
              <option value="">{t.appearance}</option>
              {a.outfits.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <footer>
        <button onClick={close}>{t.cancel}</button>
        <button
          className="primary"
          disabled={clash || !p.name.trim()}
          onClick={save}
        >
          {profile ? t.save : t.new}
        </button>
      </footer>
    </Dialog>
  );
}
export function Profiles({ embedded = false }: { embedded?: boolean }) {
  const {
      a,
      c,
      change,
      go,
      items,
      profile,
      switchLocal,
      confirm,
      notify,
      error,
    } = useHub(),
    t = useT();
  const [editing, edit] = useState<Local | null>(),
    [adding, add] = useState(false);
  const sorted = a.profiles
    .slice()
    .sort(
      (x, y) =>
        Number(a.favorites.includes(y.id)) - Number(a.favorites.includes(x.id)),
    );
  function remove(p: Local) {
    confirm({
      title: p.name,
      text: "profileDelete",
      button: "delete",
      run: () =>
        change((prev) => ({
          ...prev,
          profiles: prev.profiles.filter((i) => i.id !== p.id),
          favorites: prev.favorites.filter((id) => id !== p.id),
          active: prev.active === p.id ? "" : prev.active,
        })),
    });
  }
  async function importProfile(f: File) {
    const { extra, name, avatar, look } = await unpackLook(
      await jsonFile(f),
      "profile",
      items,
    );
    let title = name,
      i = 1;
    while (
      a.profiles.some((p) => p.name.toLowerCase() === title.toLowerCase())
    ) {
      const tail = " (" + ++i + ")";
      title = name.slice(0, 24 - tail.length) + tail;
    }
    const id = crypto.randomUUID();
    if (
      !change((prev) => ({
        ...prev,
        cosmetics: [...prev.cosmetics, ...extra],
        active: id,
        profiles: [
          {
            id,
            name: title,
            avatar,
            look,
            created: Date.now(),
            instance: c.selected,
          },
          ...prev.profiles,
        ],
      }))
    )
      return;
    add(false);
    notify();
  }
  function download(p: Local) {
    saveAs(p.name, "astralprofile", packLook(p.name, p.look, items, p.avatar))
      .then((ok) => {
        if (ok) notify();
      })
      .catch(error);
  }
  const plus = (
    <button className="primary" onClick={() => edit(null)}>
      <Plus />
      {t.newProfile}
    </button>
  );
  return (
    <section className={embedded ? "small-profiles" : "local-profiles"}>
      {embedded ? (
        <>
          <div className="row">
            <h2 className="grow">{t.profiles}</h2>
            <button onClick={() => go("profiles")}>
              {t.view}
              <ArrowRight />
            </button>
            {plus}
          </div>
          <p>{t.profileSub}</p>
        </>
      ) : (
        <div className="row section-head">
          <Back onClick={() => go("accounts")} />
          <UserRound />
          <Heading id="profiles" sub="profileSub">
            <button onClick={() => add(true)}>
              <Upload />
              {t.import}
            </button>
            {profile && (
              <button onClick={() => download(profile)}>
                <Download />
                {t.export}
              </button>
            )}
            {plus}
          </Heading>
        </div>
      )}
      {a.profiles.length === 0 && (
        <div className="empty-bar">
          <UserRound />
          <span>{t.empty}</span>
          <button onClick={() => add(true)}>
            <Upload />
            {t.importProfile}
          </button>
        </div>
      )}
      <div className="profile-cards">
        {sorted.map((p) => {
          const active = p.id === a.active;
          return (
            <div
              key={p.id}
              className={"panel local-card " + (active ? "picked" : "")}
            >
              {!embedded && <Favorite id={p.id} />}
              <div className="row">
                <Avatar profile={p} />
                <div className="grow">
                  <b title={p.name}>{p.name}</b>
                  {!embedded && (
                    <small>
                      <i />
                      {t.local}
                    </small>
                  )}
                </div>
                {active && embedded && <span className="tag">{t.active}</span>}
                <Icon id="edit" onClick={() => edit(p)}>
                  <Pencil />
                </Icon>
              </div>
              {!embedded && (
                <>
                  <div className="row profile-state">
                    {active && (
                      <span className="tag">
                        <Check />
                        {t.active}
                      </span>
                    )}
                  </div>
                  <div className="row local-info">
                    <UserRoundCheck />
                    {t.nickname}
                    <b className="grow">{p.name}</b>
                  </div>
                  <div className="row local-info">
                    <Shirt />
                    {t.model}
                    <b className="grow">
                      {p.look.slim &&
                      !legacySkin(
                        items.find((i) => i.id === p.look.items.skin)?.texture,
                      )
                        ? "Slim"
                        : "Classic"}
                    </b>
                  </div>
                  <div className="row local-info">
                    <CalendarDays />
                    {t.created}
                    <b className="grow">
                      {new Date(p.created).toLocaleDateString(
                        c.settings.language,
                      )}
                    </b>
                  </div>
                </>
              )}
              <div className="row">
                {(!embedded || !active) && (
                  <button
                    className="grow"
                    disabled={active}
                    onClick={() => switchLocal(p.id)}
                  >
                    <Check />
                    {t.switchTo}
                  </button>
                )}
                <Menu side="end" title={t.more} label={<Ellipsis />}>
                  <button
                    onClick={() => {
                      switchLocal(p.id);
                      go("studio");
                    }}
                  >
                    <Box />
                    {t.studio}
                  </button>
                  <button onClick={() => download(p)}>
                    <Download />
                    {t.exportProfile}
                  </button>
                  <button onClick={() => remove(p)} className="danger">
                    <Trash2 />
                    {t.delete}
                  </button>
                </Menu>
              </div>
            </div>
          );
        })}
      </div>
      {profile && !embedded && (
        <footer>
          <button onClick={() => switchLocal("")}>
            <UserRound />
            {t.guest}
          </button>
          <button onClick={() => go("studio")}>
            <Box />
            {t.studio}
          </button>
        </footer>
      )}
      {editing !== undefined && (
        <ProfileDialog
          profile={editing || undefined}
          close={() => edit(undefined)}
        />
      )}
      {adding && (
        <Dialog title={t.importProfile} close={() => add(false)}>
          <p>{t.profileSub}</p>
          <Drop accept=".astralprofile,.json" onFile={importProfile} />
        </Dialog>
      )}
    </section>
  );
}
