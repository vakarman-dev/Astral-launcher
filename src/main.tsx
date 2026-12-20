import { useMemo, useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { X, TriangleAlert, CheckCircle2 } from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/orbitron/latin-700.css";
import "./style.css";

import { Cosmetics } from "./beyond/Cosmetics";
import { Outfits } from "./beyond/Outfits";
import { Profiles } from "./beyond/Profiles";
import { SaveQueue, validateChanges } from "./beyond/persistence";
const TextureEditor = lazy(() =>
  import("./studio/TextureEditor").then((m) => ({ default: m.TextureEditor })),
);
import { History } from "./beyond/History";
import { Addons } from "./beyond/Addons";
const Backups = lazy(() =>
  import("./beyond/Backups").then((m) => ({ default: m.Backups })),
);
import "./beyond/manager.css";
const ModelEditor = lazy(() =>
  import("./studio/ModelEditor").then((m) => ({ default: m.ModelEditor })),
);
const Studio = lazy(() =>
  import("./studio/Studio").then((m) => ({ default: m.Studio })),
);
import "./beyond/skin.css";
import "./studio/studio.css";
import "./studio/editor.css";
import { originals } from "./studio/originals";
import { fresh, wear, type Atelier } from "./studio/types";
import { loadStore, saveStore, decodeStore } from "./beyond/portable";
import { themeStyle } from "./beyond/themes";
import { Themes } from "./beyond/Themes";
import { Hub, beforeLeave, type Alert } from "./beyond/hub";
import { Locale, Dialog, Home, Shell } from "./ui";
import { Library, Editor, Catalog, FileView } from "./Library";
import { Preferences, Accounts, Downloads, About, Logs } from "./Panels";
import {
  desktop,
  finishWrites,
  call,
  change,
  validate,
  languages,
  initial,
  versions,
  busy,
  upsert,
  remove,
  describe,
  type Settings,
  type Entry,
  type Task,
  type Update,
  type Page,
  type Key,
  type Progress,
  type Account,
  type Instance,
  type Action,
  type Info,
  type Config,
} from "./model";

type Confirm = { title: string; text: Key; button: Key; run: () => void };
type Device = { url: string; code: string };
const root = createRoot(document.getElementById("root")!);
const base = originals();
function App({ info, art }: { info: Info; art: Atelier }) {
  const [a, setArt] = useState(art),
    artRef = useRef(art);
  const itemsAll = useMemo(() => base.concat(a.cosmetics), [a.cosmetics]);
  const profile = a.profiles.find((p) => p.id === a.active);
  const [meshId, setMeshId] = useState<string>();
  const [textureId, setTextureId] = useState<string>();
  const [alerts, push] = useState<Alert[]>([]);
  function changeArt(fn: (a: Atelier) => Atelier) {
    const value = fn(artRef.current);
    if (value === artRef.current) return true;
    const failure = validateChanges(value);
    if (failure) {
      error(failure);
      return false;
    }
    artRef.current = value;
    setArt(value);
    void librarySave.push(value);
    return true;
  }
  function switchLocal(id: string) {
    const next = a.profiles.find((i) => i.id === id);
    changeArt((prev) => ({ ...prev, active: next?.id || "" }));
    if (next && c.instances.some((i) => i.id === next.instance))
      select({ selected: next.instance });
  }
  const [c, set] = useState<Config>(() => info.config || initial(info.client)),
    s = c.settings,
    t = languages[s.language];
  const [page, show] = useState<Page>("home"),
    [editing, edit] = useState<Instance | null>(),
    [files, view] = useState<Instance>();
  const [items, setItems] = useState(versions),
    [modal, ask] = useState<Confirm>(),
    [toast, tell] = useState<{ text: string; bad: boolean }>();
  const [device, code] = useState<Device | null>(),
    [tasks, queue] = useState<Task[]>([]),
    [progress, report] = useState<Progress>(),
    [bytes, amount] = useState<number[]>();
  const [games, track] = useState<Record<number, string>>({});
  const [entries, log] = useState<Entry[]>(() => {
    try {
      return s.remember
        ? JSON.parse(localStorage.getItem("history") || "[]")
        : [];
    } catch {
      return [];
    }
  });
  const working = useRef(false),
    language = useRef(t);
  language.current = t;
  const [writeErrors, setWriteErrors] = useState<Record<string, string>>({});
  function saveReport(key: string) {
    return (e?: unknown) => {
      const message =
        e === undefined
          ? ""
          : language.current.errorSave + " · " + describe(e, language.current);
      setWriteErrors((prev) => ({ ...prev, [key]: message }));
      if (message) error(message);
    };
  }
  const [librarySave] = useState(
    () => new SaveQueue<Atelier>(saveStore, saveReport("atelier")),
  );
  const [settingsSave] = useState(
    () =>
      new SaveQueue<Config>(
        (value) => call("save", value),
        saveReport("settings"),
      ),
  );
  const failures = Object.values(writeErrors).filter(Boolean);
  function retrySave() {
    void librarySave.retry();
    void settingsSave.retry();
  }
  const p = c.instances.find((a) => a.id === c.selected),
    account = c.accounts.find((a) => a.id === c.account);
  const pending = tasks.filter(busy),
    playing = (i: Instance) => Object.values(games).includes(i.id);
  function record(key: Key, detail = "") {
    log((prev) => [
      ...prev.slice(-249),
      { time: new Date().toLocaleTimeString(), key, detail },
    ]);
  }
  function notify(text = t.done, bad = false) {
    tell({ text, bad });
    push((prev) => [{ text, bad, at: Date.now() }, ...prev.slice(0, 29)]);
  }
  function error(e: unknown) {
    const message = describe(e, language.current);
    notify(message, true);
    record("failed", message);
  }
  function select(patch: Partial<Config>) {
    set((c) => ({ ...c, ...patch }));
  }
  function update(patch: Partial<Settings>) {
    set((c) => ({ ...c, settings: { ...c.settings, ...patch } }));
  }
  function go(page: Page) {
    beforeLeave(() => {
      show(page);
      edit(undefined);
      view(undefined);
      tell(undefined);
    });
  }
  function create() {
    beforeLeave(() => {
      show("library");
      view(undefined);
      edit(null);
    });
  }
  function close() {
    const destroy = () => getCurrentWindow().destroy().catch(error);
    const quit = async () => {
      await finishWrites();
      await Promise.all([settingsSave.drain(), librarySave.drain()]);
      if (settingsSave.failed || librarySave.failed)
        ask({
          title: t.errorSave,
          text: "unsavedQuit",
          button: "close",
          run: destroy,
        });
      else await destroy();
    };
    if (pending.length || device !== undefined || Object.keys(games).length)
      ask({
        title: t.close,
        text: Object.keys(games).length ? "quitGame" : "quit",
        button: "close",
        run: quit,
      });
    else quit();
  }
  const closeHandler = useRef(close);
  closeHandler.current = close;
  useEffect(() => {
    if (!desktop) return;
    const listener = getCurrentWindow().onCloseRequested((event) => {
      event.preventDefault();
      beforeLeave(() => closeHandler.current());
    });
    return () => {
      void listener.then((stop) => stop());
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = s.language;
    if (profile && profile.instance !== c.selected) {
      changeArt((prev) => ({
        ...prev,
        profiles: prev.profiles.map((i) =>
          i.id === prev.active ? { ...i, instance: c.selected } : i,
        ),
      }));
    }
    void settingsSave.push(c);
  }, [c]);
  useEffect(() => {
    if (s.remember) localStorage.setItem("history", JSON.stringify(entries));
    else localStorage.removeItem("history");
  }, [entries, s.remember]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => tell(undefined), toast.bad ? 8000 : 3000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    record("start");
    if (desktop && s.notifyUpdates && p && p.loader !== "Vanilla") {
      call<Update[]>("modUpdates", { instance: p })
        .then((list) => {
          const count = list.filter((u) => u.release).length;
          if (count)
            notify(
              language.current.availableUpdates +
                " · " +
                p.name +
                " · " +
                count,
            );
        })
        .catch((e) => record("failed", describe(e, language.current)));
    }
    call<string[]>("versions")
      .then((v) => {
        if (v.length) {
          setItems(v);
          if (!info.config && v[0] !== versions[0])
            set((old) => ({
              ...old,
              instances: old.instances.map((i) =>
                i.id === c.selected && i.version === versions[0]
                  ? { ...i, version: v[0] }
                  : i,
              ),
            }));
        }
      })
      .catch(() => record("offline"));
    if (!desktop) return;
    const listeners = [
      listen<string>("session-error", (e) => error(e.payload)),
      listen<Progress>("progress", (e) => {
        report(e.payload);
        amount(undefined);
      }),
      listen<number[]>("bytes", (e) => amount(e.payload)),
      listen<string>("java-error", (e) => {
        record("failed", e.payload);
        notify(e.payload, true);
      }),
      listen<Device>("device", (e) => code(e.payload)),
      listen<{ pid: number; code: number }>("exit-game", (e) => {
        track((prev) => {
          const next = { ...prev };
          delete next[e.payload.pid];
          return next;
        });
        record("exited", String(e.payload.code));
        if (e.payload.code)
          notify(language.current.exited + " " + e.payload.code, true);
      }),
    ];
    return () => listeners.forEach((f) => f.then((stop) => stop()));
  }, []);
  function login() {
    if (!s.client) {
      ask({
        title: t.microsoft,
        text: "needClient",
        button: "settings",
        run: () => go("settings"),
      });
      return;
    }
    if (working.current || device !== undefined) {
      notify(t.busy, true);
      return;
    }
    code(null);
    call<Account>("login", { client: s.client })
      .then((a) => {
        set((c) => ({
          ...c,
          accounts: [...c.accounts.filter((i) => i.id !== a.id), a],
          account: a.id,
        }));
        notify(language.current.done);
      })
      .catch(error)
      .finally(() => code(undefined));
  }
  function forget(a: Account) {
    if (pending.some((i) => i.op === "play")) {
      notify(t.busy, true);
      return;
    }
    ask({
      title: a.name,
      text: "forgetAsk",
      button: "forget",
      run: () =>
        call("forget", { id: a.id })
          .then(() =>
            set((c) => ({
              ...c,
              accounts: c.accounts.filter((i) => i.id !== a.id),
              account: c.account === a.id ? "" : c.account,
            })),
          )
          .catch(error),
    });
  }
  function add(x: Omit<Task, "id" | "state">) {
    if (!desktop) {
      error("desktop");
      return;
    }
    if (
      playing(x.instance) ||
      pending.some(
        (q) =>
          q.instance.id === x.instance.id &&
          q.op === x.op &&
          q.project === x.project,
      )
    ) {
      notify(t.busy, true);
      return;
    }
    queue((old) => [...old, { ...x, id: crypto.randomUUID(), state: "queue" }]);
    go("downloads");
  }
  function queueUpdate(updates: Update[], i: Instance) {
    const unique = Array.from(
      new Map(
        updates.filter((u) => u.release).map((u) => [u.project, u]),
      ).values(),
    );
    if (!unique.length) return;
    const first = unique[0];
    ask({
      title:
        unique.length === 1
          ? first.file + " → " + first.version
          : t.updateAll + " · " + i.name + " · " + unique.length,
      text: "modUpdateAsk",
      button: "update",
      run: () => {
        if (
          !desktop ||
          playing(i) ||
          pending.some((x) => x.instance.id === i.id)
        ) {
          error("busy");
          return;
        }
        const next: Task[] = unique.map((u) => ({
          instance: i,
          op: "install",
          name: u.file + " → " + u.version,
          kind: "mod",
          project: u.project,
          update: u,
          id: crypto.randomUUID(),
          state: "queue",
        }));
        queue((old) => old.concat(next));
        go("downloads");
      },
    });
  }
  function patch(x: Task, state: Task["state"], error?: string) {
    queue((all) =>
      all.map((v) => (v.id === x.id ? { ...v, state, error } : v)),
    );
  }
  function control(x: Task, k: Key) {
    if (k === "prev" || k === "next") {
      const list = tasks.filter((v) => v.state === "queue");
      const other = list[list.indexOf(x) + (k === "next" ? 1 : -1)];
      if (other)
        queue(tasks.map((v) => (v === other ? x : v === x ? other : v)));
      return;
    }
    if (k === "retry") {
      if (x.op === "play" && !account) {
        go("accounts");
        return;
      }
      if (
        !c.instances.some((i) => i.id === x.instance.id) ||
        playing(x.instance)
      ) {
        notify(t.busy, true);
        return;
      }
      patch(x, "queue");
      return;
    }
    if (x.state === "queue") {
      patch(x, "cancelled");
      return;
    }
    change(k === "pause" ? 1 : k === "resume" ? 0 : 2)
      .then(() => {
        if (k !== "cancel")
          queue((all) =>
            all.map((v) =>
              v.id === x.id && busy(v)
                ? { ...v, state: k === "pause" ? "paused" : "running" }
                : v,
            ),
          );
      })
      .catch(error);
  }
  useEffect(() => {
    if (working.current || device !== undefined) return;
    const x = tasks.find((v) => v.state === "queue");
    if (!x) return;
    working.current = true;
    report(undefined);
    amount(undefined);
    patch(x, "running");
    record("running", x.name);
    const latest = c.instances.find((i) => i.id === x.instance.id);
    const execute = async () => {
      if (
        !latest ||
        playing(x.instance) ||
        latest.version !== x.instance.version ||
        latest.loader !== x.instance.loader
      )
        throw Error("busy");
      if (x.op === "play" && !account) throw Error("login");
      const result = await call<number>(x.op, {
        instance: x.instance,
        kind: x.kind,
        project: x.project,
        update: x.update,
        settings: s,
        account: c.account,
      });
      if (x.op === "play") {
        track((prev) => ({ ...prev, [result]: x.instance.id }));
        set((c) => ({
          ...c,
          instances: c.instances.map((i) =>
            i.id === x.instance.id ? { ...i, last: Date.now() } : i,
          ),
        }));
      }
      patch(x, "completed");
      record("completed", x.name);
      notify(language.current.completed + " · " + x.name);
    };
    execute()
      .catch((e) => {
        if (String(e) === "Cancelled") {
          patch(x, "cancelled");
          record("cancelled", x.name);
        } else {
          patch(x, "failed", describe(e, language.current));
          error(e);
        }
      })
      .finally(() => {
        working.current = false;
        report(undefined);
        amount(undefined);
      });
  }, [tasks, device]);
  const action: Action = (k, i) => {
    if (
      ["edit", "delete", "export", "files"].includes(k) &&
      (playing(i) || pending.some((x) => x.instance.id === i.id))
    ) {
      notify(t.busy, true);
      return;
    }
    switch (k) {
      case "select":
        select({ selected: i.id });
        break;
      case "edit":
        show("library");
        view(undefined);
        edit(i);
        break;
      case "files":
        show("library");
        edit(undefined);
        view(i);
        break;
      case "favorite":
        set((c) => ({
          ...c,
          instances: c.instances.map((a) =>
            a.id === i.id ? { ...a, favorite: !a.favorite } : a,
          ),
        }));
        break;
      case "play":
        select({ selected: i.id });
        if (!account) {
          go("accounts");
          return;
        }
        add({ instance: i, op: "play", name: i.name });
        break;
      case "verify":
        add({ instance: i, op: "verify", name: i.name });
        break;
      case "duplicate":
        view(undefined);
        set((c) =>
          upsert(c, {
            ...i,
            id: crypto.randomUUID(),
            name: i.name.slice(0, 50) + " (2)",
            cover: ((i.cover || 0) + 1) % 3,
            last: undefined,
            favorite: false,
          }),
        );
        break;
      case "delete":
        ask({
          title: t.delete + " · " + i.name,
          text: "deleteAsk",
          button: "delete",
          run: () =>
            call("remove", { instance: i })
              .then(() => set((c) => remove(c, i.id)))
              .catch(error),
        });
        break;
      case "export":
        ask({
          title: t.export,
          text: "exportNote",
          button: "export",
          run: () =>
            call("export", { instance: i })
              .then((ok) => {
                if (ok) notify();
              })
              .catch(error),
        });
        break;
      case "folder":
        call("folder", { instance: i }).catch(error);
    }
  };
  function importZip() {
    ask({
      title: t.import,
      text: "trust",
      button: "import",
      run: () =>
        call<Instance | null>("import", {
          instance: { id: crypto.randomUUID() },
        })
          .then((i) => {
            if (i) set((c) => upsert(c, i));
          })
          .catch(error),
    });
  }
  const play = () => (p ? action("play", p) : create());
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        modal ||
        device !== undefined ||
        !e.ctrlKey ||
        e.repeat ||
        document.querySelector("dialog[open]")
      )
        return;
      const fn = (
        {
          KeyN: create,
          KeyB: () => update({ compact: !s.compact }),
          Comma: () => go("settings"),
          Enter: () => beforeLeave(play),
        } as Record<string, () => void>
      )[e.code];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <Hub.Provider
      value={{
        a,
        c,
        p,
        profile,
        items: itemsAll,
        look: profile?.look || a.guest,
        change: changeArt,
        wear: (look) => changeArt((prev) => wear(prev, look)),
        update,
        select,
        switchLocal,
        go,
        action,
        confirm: ask,
        error,
        notify,
        busy: (i) => playing(i) || pending.some((x) => x.instance.id === i.id),
        alerts,
        read: () => push([]),
        meshId,
        editMesh: (id) => {
          setMeshId(id);
          go("mesh");
        },
        errorMessage: toast?.bad ? toast.text : undefined,
        textureId,
        editTexture: (id) => {
          setTextureId(id);
          go("texture");
        },
      }}
    >
      <Locale.Provider value={t}>
        <div
          className={
            "app " + (s.motion ? "motion" : "still") + (s.dense ? " dense" : "")
          }
          data-theme={s.theme}
          style={themeStyle(s)}
        >
          <Shell
            page={page}
            go={go}
            compact={s.compact}
            toggle={() => update({ compact: !s.compact })}
            count={pending.length}
            close={() => beforeLeave(close)}
          >
            <Suspense fallback={<p role="status">{t.loading}</p>}>
              {page === "home" && (
                <Home
                  c={c}
                  account={account}
                  instance={p}
                  go={go}
                  select={select}
                  create={create}
                  play={play}
                  login={login}
                  running={!!p && playing(p)}
                />
              )}
              {page === "library" &&
                (editing !== undefined ? (
                  <Editor
                    profile={editing || undefined}
                    versions={items}
                    close={() => edit(undefined)}
                    save={(i) => {
                      set((c) => upsert(c, i));
                      edit(undefined);
                    }}
                  />
                ) : files ? (
                  <FileView
                    p={c.instances.find((i) => i.id === files.id) || files}
                    close={() => view(undefined)}
                    queueUpdate={queueUpdate}
                  />
                ) : (
                  <Library
                    items={c.instances}
                    selected={c.selected}
                    action={action}
                    create={create}
                    importZip={importZip}
                  />
                ))}
              {page === "catalog" && (
                <Catalog
                  items={c.instances}
                  p={p}
                  create={create}
                  select={(selected) => select({ selected })}
                  install={(hit, kind) =>
                    p &&
                    ask({
                      title: hit.title,
                      text: kind === "mod" ? "trust" : "addPack",
                      button: "install",
                      run: () =>
                        add({
                          op: "install",
                          name: hit.title,
                          instance: p,
                          kind,
                          project: hit.project_id,
                        }),
                    })
                  }
                />
              )}
              {page === "accounts" && (
                <>
                  <Accounts
                    items={c.accounts}
                    selected={c.account}
                    login={login}
                    select={(account) => select({ account })}
                    forget={forget}
                  />
                  <Profiles embedded />
                </>
              )}
              {page === "downloads" && (
                <Downloads
                  tasks={tasks}
                  progress={progress}
                  bytes={bytes}
                  act={control}
                  clear={() => queue(tasks.filter(busy))}
                />
              )}
              {page === "addons" && <Addons queueUpdate={queueUpdate} />}
              {page === "history" && <History />}
              {page === "backups" && <Backups />}
              {page === "profiles" && <Profiles />}
              {page === "texture" && <TextureEditor />}
              {page === "studio" && <Studio />}
              {page === "mesh" && <ModelEditor />}
              {page === "cosmetics" && <Cosmetics />}
              {page === "outfits" && <Outfits />}
              {page === "themes" && <Themes />}
              {page === "settings" && (
                <Preferences
                  s={s}
                  update={update}
                  dir={info.dir}
                  error={error}
                  notice={() => notify()}
                />
              )}
              {page === "logs" && (
                <Logs
                  entries={entries}
                  error={error}
                  clear={() => log([])}
                  folder={
                    p
                      ? () =>
                          call("folder", { instance: p, sub: "logs" }).catch(
                            error,
                          )
                      : undefined
                  }
                  notice={() => notify()}
                />
              )}
              {page === "about" && <About />}
            </Suspense>
          </Shell>
          {!!failures.length && (
            <div className="write-error" role="alert">
              <TriangleAlert />
              <span>{failures.join(" · ")}</span>
              <button onClick={retrySave}>{t.retry}</button>
            </div>
          )}
          {modal && (
            <Dialog title={modal.title} close={() => ask(undefined)}>
              <p>{t[modal.text]}</p>
              <footer>
                <button onClick={() => ask(undefined)}>{t.cancel}</button>
                <button
                  className={modal.button === "delete" ? "red" : "primary"}
                  onClick={() => {
                    ask(undefined);
                    modal.run();
                  }}
                >
                  {t[modal.button]}
                </button>
              </footer>
            </Dialog>
          )}
          {device !== undefined && (
            <Dialog title={t.microsoft} close={() => change(2).catch(error)}>
              {device ? (
                <>
                  <p>{t.device}</p>
                  <p>{device.url}</p>
                  <code>{device.code}</code>
                </>
              ) : (
                <p>{t.loading}</p>
              )}
              <footer>
                <button onClick={() => change(2).catch(error)}>
                  {t.cancel}
                </button>
              </footer>
            </Dialog>
          )}
          {toast && (
            <button
              role="status"
              className={"toast " + (toast.bad ? "danger" : "")}
              onClick={() => tell(undefined)}
            >
              {toast.bad ? <TriangleAlert /> : <CheckCircle2 />}
              {toast.text}
              <X />
            </button>
          )}
        </div>
      </Locale.Provider>
    </Hub.Provider>
  );
}
function Recovery({ reason }: { reason: unknown }) {
  const [previous, setPrevious] = useState<Config>();
  const [message, show] = useState(reason);
  const [running, setRunning] = useState(false);
  const locale = navigator.language.split("-")[0] as keyof typeof languages;
  const t = languages[previous?.settings.language ?? locale] ?? languages.ru;
  useEffect(() => {
    call<Config>("previous")
      .then((data) => {
        validate(data);
        setPrevious(data);
      })
      .catch(() => setPrevious(undefined));
  }, []);
  function restore() {
    setRunning(true);
    call("restore", previous)
      .then(() => location.reload())
      .catch((e: unknown) => {
        show(e);
        setRunning(false);
      });
  }
  return (
    <div className="fatal">
      <div className="row">
        <img width="56" src="/astral.svg" alt="" />
        <h2>ASTRAL Launcher</h2>
      </div>
      <p className="danger">{t.unsupported}</p>
      {String(message) !== "unsupported" && <p>{describe(message, t)}</p>}
      {previous && <p>{t.restoreHint}</p>}
      <footer>
        {desktop && (
          <button onClick={() => getCurrentWindow().close()}>{t.close}</button>
        )}
        {desktop && (
          <button onClick={() => call("root").catch(show)}>{t.folder}</button>
        )}
        <button onClick={() => location.reload()}>{t.retry}</button>
        {previous && (
          <button className="primary" disabled={running} onClick={restore}>
            {t.restore}
          </button>
        )}
      </footer>
    </div>
  );
}
function ArtRecovery({ info }: { info: Info }) {
  const t = languages[info.config?.settings.language || "ru"];
  const [message, set] = useState("");
  const recover = async (usePrevious: boolean) => {
    try {
      const data = usePrevious
        ? await decodeStore(await call("atelierPrevious"), base)
        : fresh();
      await call("atelierRecover", data);
      location.reload();
    } catch (e) {
      set(describe(e, t));
    }
  };
  return (
    <div className="fatal">
      <h2>ASTRAL Studio</h2>
      <p>{t.libraryError}</p>
      <p className="danger">{message}</p>
      <footer>
        {desktop && (
          <>
            <button
              onClick={() => call("root").catch((e) => set(describe(e, t)))}
            >
              {t.folder}
            </button>
            <button onClick={() => recover(false)}>{t.reset}</button>
            <button onClick={() => recover(true)}>{t.revert}</button>
          </>
        )}
        <button onClick={() => location.reload()}>{t.retry}</button>
      </footer>
    </div>
  );
}
call<Info>("load")
  .then(async (info) => {
    if (info.config !== null) info.config = validate(info.config);
    try {
      const art = await loadStore(base);
      root.render(<App info={info} art={art ?? fresh()} />);
    } catch {
      root.render(<ArtRecovery info={info} />);
    }
  })
  .catch((reason) => root.render(<Recovery reason={reason} />));
