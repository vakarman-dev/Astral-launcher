import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Box,
  Layers,
  Anvil,
  Hammer,
  Plus,
  Upload,
  Star,
  Ellipsis,
  Play,
  Copy,
  FolderOpen,
  Pencil,
  FileArchive,
  Trash2,
  Check,
  ShieldCheck,
  Files,
  Search,
  Download,
  Blocks,
  Info,
  ScrollText,
  Zap,
  History as HistoryIcon,
  HardDrive,
  RefreshCw,
} from "lucide-react";
import { Heading, Icon, useT } from "./ui";
import {
  call,
  describe,
  fmt,
  loaders,
  order,
  type Action,
  type Instance,
  desktop,
  type Update,
  type Kind,
  type Hit,
} from "./model";
import { Block } from "./beyond/Block";
import { Tabs } from "./beyond/widgets";
import { useHub, beforeLeave } from "./beyond/hub";
import { Installed } from "./beyond/Addons";
import { duration, type Session } from "./beyond/metrics";
function Cover({ id }: { id: number }) {
  return (
    <img
      className={"art" + id}
      alt=""
      src={id ? "/worlds.png" : "/valley.png"}
    />
  );
}
const actions = {
  edit: Pencil,
  verify: ShieldCheck,
  files: Files,
  folder: FolderOpen,
  duplicate: Copy,
  export: FileArchive,
  delete: Trash2,
};
export function Library({
  items,
  selected,
  action,
  create,
  importZip,
}: {
  items: Instance[];
  selected: string;
  action: Action;
  create: () => void;
  importZip: () => void;
}) {
  const { c } = useHub(),
    light = c.settings.theme === "light";
  const t = useT(),
    [menu, set] = useState<{ p: Instance; x: number; y: number }>(),
    [filter, search] = useState("");
  function menuAt(x: number, y: number, p: Instance) {
    set({
      p,
      x: Math.min(x, innerWidth - 270),
      y: Math.max(8, Math.min(y, innerHeight - 335)),
    });
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") set(undefined);
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);
  const list = order(items).filter((i) =>
    (i.name + " " + i.version + " " + i.loader + " " + (i.description || ""))
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <>
      <Heading id="library" sub="librarySub">
        <button onClick={importZip}>
          <Upload />
          {t.import}
        </button>
        <button className="primary" onClick={create}>
          <Plus />
          {t.create}
        </button>
      </Heading>
      {items.length > 3 && (
        <input
          type="search"
          placeholder={t.search}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div className="cards">
        {list.map((p) => (
          <article
            key={p.id}
            onContextMenu={(e) => {
              e.preventDefault();
              menuAt(e.clientX, e.clientY, p);
            }}
            className={p.id === selected ? "current" : ""}
          >
            {light ? (
              <div className="light-instance">
                <button
                  className="select-block"
                  aria-label={t.select + " " + p.name}
                  title={t.select}
                  onClick={() => action("select", p)}
                  onDoubleClick={() => action("files", p)}
                >
                  <Block id={p.cover} />
                  {p.id === selected && <Check className="block-selected" />}
                </button>
                <button
                  className="instance-label grow"
                  title={t.files}
                  onClick={() => action("files", p)}
                >
                  <b>{p.name}</b>
                  <small>
                    {p.version} · {p.loader}
                  </small>
                  {p.description && (
                    <small title={p.description}>{p.description}</small>
                  )}
                </button>
                <div className="row">
                  <Icon
                    id="favorite"
                    active={p.favorite}
                    onClick={() => action("favorite", p)}
                  >
                    <Star fill={p.favorite ? "currentColor" : "none"} />
                  </Icon>
                  <Icon id="play" onClick={() => action("play", p)}>
                    <Play className="inline-play" fill="currentColor" />
                  </Icon>
                  <button
                    className="icon"
                    title={t.more}
                    onClick={(e) => menuAt(e.clientX, e.clientY, p)}
                  >
                    <Ellipsis />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  className="cover"
                  onDoubleClick={() => action("files", p)}
                  aria-label={t.select + " " + p.name}
                  onClick={() => action("select", p)}
                >
                  <Cover id={p.cover || 0} />
                  {p.id === selected && (
                    <span>
                      <Check />
                      {t.selected}
                    </span>
                  )}
                </button>
                <div className="fav">
                  <Icon
                    id="favorite"
                    active={p.favorite}
                    onClick={() => action("favorite", p)}
                  >
                    <Star fill={p.favorite ? "currentColor" : "none"} />
                  </Icon>
                </div>
                <div className="details">
                  <div className="row">
                    <button
                      className="instance-label grow"
                      title={p.description || t.files}
                      onClick={() => action("files", p)}
                    >
                      <strong>{p.name}</strong>
                    </button>
                    <button
                      className="icon"
                      title={t.more}
                      onClick={(e) => menuAt(e.clientX, e.clientY, p)}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                  <div className="row">
                    <small className="grow">
                      {p.version} · {p.loader}
                    </small>
                    <button
                      title={t.play}
                      className="primary mini"
                      onClick={() => action("play", p)}
                    >
                      <Play fill="currentColor" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
      {!list.length && <p>{filter ? t.nothing : t.empty}</p>}
      {menu && (
        <div
          className="shade"
          onClick={() => set(undefined)}
          onContextMenu={(e) => {
            e.preventDefault();
            set(undefined);
          }}
        >
          <div className="popup" style={{ left: menu.x, top: menu.y }}>
            {(Object.keys(actions) as (keyof typeof actions)[]).map((k) => {
              const I = actions[k];
              return (
                <button
                  key={k}
                  className={k === "delete" ? "danger" : ""}
                  onClick={() => action(k, menu.p)}
                >
                  <I />
                  {t[k]}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
export function Editor({
  profile,
  versions,
  save,
  close,
}: {
  profile?: Instance;
  versions: string[];
  save: (p: Instance) => void;
  close: () => void;
}) {
  const t = useT(),
    [p, set] = useState<Instance>(
      () =>
        profile || {
          id: crypto.randomUUID(),
          name: "",
          version: versions[0],
          loader: "Vanilla",
          favorite: false,
        },
    );
  return (
    <>
      <Heading
        id={profile ? "edit" : "create"}
        sub={profile ? "editSub" : "createSub"}
      >
        <Icon id="prev" onClick={close}>
          <ArrowLeft />
        </Icon>
      </Heading>
      <form
        className="instance-edit"
        onSubmit={(e) => {
          e.preventDefault();
          if (p.name.trim()) save({ ...p, name: p.name.trim() });
        }}
      >
        <label>
          {t.rename}
          <input
            autoFocus
            required
            maxLength={54}
            value={p.name}
            onChange={(e) => set({ ...p, name: e.target.value })}
          />
        </label>
        <label>
          {t.version}
          <select
            value={p.version}
            onChange={(e) => set({ ...p, version: e.target.value })}
          >
            {[...new Set([...versions, p.version])].map((v, i) => (
              <option key={v} value={v}>
                {v}
                {!i ? " · " + t.latest : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="loaderOptions">
          <b>{t.loader}</b>
          <div>
            {loaders.map((l, i) => {
              const I = [Box, Layers, Anvil, Hammer][i];
              return (
                <button
                  type="button"
                  className={l === p.loader ? "chosen" : ""}
                  key={l}
                  onClick={() => set({ ...p, loader: l })}
                >
                  <I />
                  {l}
                  <i />
                </button>
              );
            })}
          </div>
        </div>
        <div className="loaderOptions covers">
          <b>{t.cover}</b>
          <div>
            {[0, 1, 2].map((n) => (
              <button
                type="button"
                key={n}
                className={(p.cover || 0) === n ? "chosen" : ""}
                aria-label={t.cover + " " + (n + 1)}
                onClick={() => set({ ...p, cover: n })}
              >
                <Cover id={n} />
              </button>
            ))}
          </div>
        </div>
        <label>
          {t.description}
          <textarea
            maxLength={500}
            rows={2}
            value={p.description || ""}
            onChange={(e) => set({ ...p, description: e.target.value })}
          />
        </label>
        <footer>
          <button type="button" onClick={close}>
            {t.cancel}
          </button>
          <button className="primary" disabled={!p.name.trim()}>
            {profile ? t.save : t.new}
          </button>
        </footer>
      </form>
    </>
  );
}
const detailTabs = [
  "overview",
  "mod",
  "resourcepack",
  "shader",
  "saves",
  "config",
] as const;
type FileItem = {
  name: string;
  folder: "mods" | "resourcepacks" | "shaderpacks" | "saves" | "config";
  directory: boolean;
  size: number;
};
export function FileView({
  p,
  close,
  queueUpdate,
}: {
  p: Instance;
  close: () => void;
  queueUpdate: (u: Update[], p: Instance) => void;
}) {
  const { c, go, action, select, notify, error, busy } = useHub(),
    t = useT(),
    lang = c.settings.language;
  const [tab, choose] = useState<(typeof detailTabs)[number]>("overview"),
    [dir, setDir] = useState(""),
    [files, setFiles] = useState<FileItem[]>([]),
    [time, setTime] = useState<Session[]>([]),
    [loading, wait] = useState(false),
    [failure, fail] = useState("");
  const date = p.last
    ? new Date(p.last).toLocaleString(lang, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
  const [reload, tick] = useState(0);
  useEffect(() => {
    if (
      !desktop ||
      !(["overview", "config", "saves"] as string[]).includes(tab)
    )
      return;
    let current = true;
    wait(true);
    fail("");
    Promise.all([
      call<string>("gamePath", { instance: p }),
      call<FileItem[]>("list", { instance: p }),
      call<Session[]>("history"),
    ])
      .then(([path, list, rows]) => {
        if (current) {
          setDir(path);
          setFiles(list);
          setTime(rows.filter((i) => i.instance === p.id));
        }
      })
      .catch((e) => {
        if (current) fail(describe(e, t));
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [p.id, tab, reload, t]);
  const jump = (page: "backups" | "history" | "catalog") =>
    beforeLeave(() => {
      select({ selected: p.id });
      go(page);
    });
  const shown = files
    .filter((i) => i.folder === tab)
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <div className="instance-page">
      <button className="crumb" onClick={() => beforeLeave(close)}>
        <ArrowLeft />
        {t.library}
      </button>
      <header className="instance-title">
        <Block id={p.cover} />
        <div className="grow">
          <h1 title={p.name}>{p.name}</h1>
          <div className="row">
            <span>Minecraft {p.version}</span>
            <b className="badge">{p.loader}</b>
            <small>
              {t.last} · {date}
            </small>
          </div>
        </div>
        <button
          className="primary"
          disabled={busy(p)}
          onClick={() => beforeLeave(() => action("play", p))}
        >
          <Play fill="currentColor" />
          {t.play}
        </button>
        <Icon
          id="edit"
          disabled={busy(p)}
          onClick={() => beforeLeave(() => action("edit", p))}
        >
          <Pencil />
        </Icon>
      </header>
      <Tabs
        value={tab}
        options={detailTabs}
        set={(k) => {
          if (k !== tab) beforeLeave(() => choose(k));
        }}
      />
      {failure && (
        <p role="alert" className="danger">
          {failure}
        </p>
      )}
      {tab === "overview" ? (
        <div className="instance-layout">
          <div>
            <div className="panel">
              <h3>
                <Info />
                {t.instanceInfo}
              </h3>
              <dl>
                <dt>{t.rename}</dt>
                <dd>{p.name}</dd>
                <dt>{t.version}</dt>
                <dd>{p.version}</dd>
                <dt>{t.loader}</dt>
                <dd>{p.loader}</dd>
                <dt>{t.gameDirectory}</dt>
                <dd className="row">
                  <span title={dir} className="grow">
                    {dir || "—"}
                  </span>
                  {dir && (
                    <>
                      <Icon
                        id="copyPath"
                        onClick={() =>
                          navigator.clipboard
                            .writeText(dir)
                            .then(() => notify())
                            .catch(error)
                        }
                      >
                        <Copy />
                      </Icon>
                      <Icon id="folder" onClick={() => action("folder", p)}>
                        <FolderOpen />
                      </Icon>
                    </>
                  )}
                </dd>
                <dt>{t.playtime}</dt>
                <dd>
                  {time.length
                    ? duration(
                        time.reduce((n, r) => n + (r.durationMs || 0), 0),
                        lang,
                      )
                    : "—"}
                </dd>
              </dl>
            </div>
            <div className="panel instance-description">
              <h3>
                <ScrollText />
                {t.description}
                <span className="grow" />
                <Icon id="edit" onClick={() => action("edit", p)}>
                  <Pencil />
                </Icon>
              </h3>
              <p>{p.description || "—"}</p>
            </div>
          </div>
          <div className="panel quick-actions">
            <h3>
              <Zap />
              {t.quickActions}
            </h3>
            {(["edit", "folder", "duplicate", "export", "verify"] as const).map(
              (k) => {
                const I = actions[k];
                return (
                  <button key={k} onClick={() => action(k, p)}>
                    <I />
                    {t[k]}
                  </button>
                );
              },
            )}
            <button onClick={() => jump("backups")}>
              <HardDrive />
              {t.backups}
            </button>
            <button onClick={() => jump("history")}>
              <HistoryIcon />
              {t.history}
            </button>
          </div>
        </div>
      ) : tab === "config" || tab === "saves" ? (
        <>
          <div className="row file-actions">
            {tab === "saves" && (
              <button className="primary" onClick={() => jump("backups")}>
                <HardDrive />
                {t.backups}
              </button>
            )}
            <span className="grow" />
            <Icon
              id="refresh"
              disabled={loading || !desktop}
              onClick={() => tick((n) => n + 1)}
            >
              <RefreshCw />
            </Icon>
            <button
              disabled={!desktop}
              onClick={() =>
                call("folder", { instance: p, sub: tab }).catch(error)
              }
            >
              <FolderOpen />
              {t.folder}
            </button>
          </div>
          {!desktop ? (
            <p>{t.desktop}</p>
          ) : loading ? (
            <p>{t.loading}</p>
          ) : shown.length ? (
            shown.map((f) => (
              <div className="item" key={f.name}>
                {f.directory ? <FolderOpen /> : <Files />}
                <span className="grow" title={f.name}>
                  {f.name}
                </span>
                <small>{f.directory ? t.directoryItem : fmt(f.size)}</small>
              </div>
            ))
          ) : (
            !failure && <p>{t.folderEmpty}</p>
          )}
        </>
      ) : (
        <>
          <Installed key={tab} p={p} kind={tab} queueUpdate={queueUpdate} />
          <footer>
            <button onClick={() => jump("catalog")}>
              <Download />
              {t.catalog}
            </button>
          </footer>
        </>
      )}
    </div>
  );
}

export function Catalog({
  items,
  p,
  select,
  install,
  create,
}: {
  items: Instance[];
  p?: Instance;
  select: (id: string) => void;
  install: (hit: Hit, k: Kind) => void;
  create: () => void;
}) {
  const t = useT(),
    [kind, set] = useState<Kind>("mod"),
    [query, search] = useState(""),
    [offset, page] = useState(0),
    [result, show] = useState<{ hits: Hit[]; total_hits: number }>(),
    [err, fail] = useState("");
  const { c } = useHub(),
    lang = c.settings.language;
  const vanilla = p?.loader === "Vanilla" && kind === "mod";
  useEffect(() => {
    show(undefined);
    fail("");
    if (!p || vanilla) return;
    let valid = true;
    const timer = setTimeout(
      () =>
        call<{ hits: Hit[]; total_hits: number }>("search", {
          instance: p,
          kind,
          query,
          offset,
        })
          .then((r) => {
            if (valid) show(r);
          })
          .catch((e) => {
            if (valid) fail(describe(e, t));
          }),
      360,
    );
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [kind, p?.id, query, offset, t]);
  return (
    <>
      <Heading id="catalog" sub="catalogSub">
        {p ? (
          <select
            value={p.id}
            onChange={(e) => {
              select(e.target.value);
              page(0);
            }}
          >
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {i.version} · {i.loader}
              </option>
            ))}
          </select>
        ) : (
          <button onClick={create}>{t.create}</button>
        )}
      </Heading>
      <div className="row wrap">
        <div className="tabs">
          {(["mod", "resourcepack", "shader"] as const).map((k) => (
            <button
              key={k}
              onClick={() => {
                set(k);
                page(0);
              }}
              className={kind === k ? "primary" : ""}
            >
              {t[k]}
            </button>
          ))}
        </div>
        <label className="find">
          <Search />
          <input
            placeholder={t.search}
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              page(0);
            }}
          />
        </label>
      </div>
      {kind === "shader" && <p>{t.helpMods}</p>}
      {!p ? (
        <p>{t.choose}</p>
      ) : vanilla ? (
        <div className="item">
          <Blocks />
          <p className="grow">{t.noMods}</p>
          <button onClick={create}>
            <Plus />
            {t.create}
          </button>
        </div>
      ) : err ? (
        <p className="danger">{err}</p>
      ) : !result ? (
        <p>{t.loading}</p>
      ) : !result.hits.length ? (
        <p>{t.nothing}</p>
      ) : (
        <>
          <p className="catalog-results">
            {t.totalResults} · {result.total_hits.toLocaleString(lang)} ·
            Modrinth
          </p>
          {result.hits.map((h) => (
            <div className="item catalog-card" key={h.project_id}>
              {h.icon_url?.startsWith("https://cdn.modrinth.com/") ? (
                <img
                  width="42"
                  height="42"
                  alt=""
                  src={h.icon_url}
                  loading="lazy"
                />
              ) : (
                <Box />
              )}
              <div className="grow">
                <div className="row">
                  <b>{h.title}</b>
                  {h.author && <small>{h.author}</small>}
                </div>
                <small title={h.description}>{h.description}</small>
              </div>
              {typeof h.downloads === "number" && (
                <span
                  className="mod-stat"
                  title={h.downloads.toLocaleString(lang)}
                >
                  <Download />
                  {new Intl.NumberFormat(lang, {
                    notation: "compact",
                    maximumFractionDigits: 1,
                  }).format(h.downloads)}
                </span>
              )}
              <span className="badge">
                {p.version}
                {kind === "mod" ? " · " + p.loader : ""}
              </span>
              <button className="primary" onClick={() => install(h, kind)}>
                <Download />
                {t.install}
              </button>
            </div>
          ))}
          <footer>
            <button disabled={!offset} onClick={() => page(offset - 20)}>
              {t.prev}
            </button>
            {offset / 20 + 1}
            <button
              disabled={offset + 20 >= result.total_hits}
              onClick={() => page(offset + 20)}
            >
              {t.next}
            </button>
          </footer>
        </>
      )}
    </>
  );
}
