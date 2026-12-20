import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Upload,
  FolderOpen,
  RefreshCw,
  Trash2,
  PackageOpen,
  Check,
  CircleHelp,
  TriangleAlert,
  Download,
} from "lucide-react";
import {
  call,
  describe,
  desktop,
  fmt,
  type Instance,
  type Update,
  type Kind,
  type Key,
} from "../model";
import { useT, Heading, Icon } from "../ui";
import { useHub, beforeLeave } from "./hub";
import { InstancePicker, SearchBox, Tabs, Toggle } from "./widgets";
export type Mod = {
  file: string;
  name: string;
  id: string;
  enabled: boolean;
  size: number;
  status: Key;
  detail: string;
  loader: string;
  version: string;
};
export type Pack = {
  name: string;
  size: number;
  enabled: boolean;
  order: number;
  valid: boolean;
  format: string;
  directory: boolean;
};
export function Addons({
  queueUpdate,
}: {
  queueUpdate: (u: Update[], p: Instance) => void;
}) {
  const { p, go } = useHub(),
    t = useT(),
    [tab, set] = useState<Kind>("mod");
  return (
    <>
      <div className="row section-head">
        <PackageOpen />
        <Heading id="addons" sub="addonSub">
          {p && <InstancePicker />}
          <button onClick={() => go("catalog")}>
            <Download />
            {t.catalog}
          </button>
        </Heading>
      </div>
      <Tabs
        value={tab}
        options={["mod", "resourcepack", "shader"] as const}
        set={(k) => {
          if (k !== tab) beforeLeave(() => set(k));
        }}
      />
      {p ? (
        <Installed
          key={p.id + tab}
          p={p}
          kind={tab}
          queueUpdate={queueUpdate}
        />
      ) : (
        <button onClick={() => go("library")}>{t.create}</button>
      )}
    </>
  );
}
export function Installed({
  p,
  kind,
  queueUpdate,
}: {
  p: Instance;
  kind: Kind;
  queueUpdate: (u: Update[], p: Instance) => void;
}) {
  const { busy, confirm, error, notify } = useHub(),
    t = useT();
  const [loading, wait] = useState(false),
    [failure, fail] = useState(""),
    [q, search] = useState(""),
    [status, filter] = useState("all");
  const [mods, setMods] = useState<Mod[]>([]),
    [packs, setPacks] = useState<Pack[]>([]),
    [checked, setChecked] = useState<Update[]>();
  const [selected, select] = useState<string[]>([]);
  const [dirty, mark] = useState(false),
    changed = useRef(false);
  const mod = kind === "mod",
    shader = kind === "shader",
    missing = mod && p.loader === "Vanilla";
  const blocked = !desktop || loading || busy(p),
    sub = mod ? "mods" : shader ? "shaderpacks" : "resourcepacks";
  const input = { instance: p, kind };
  async function run(op = "", name = "", files: string[] = []) {
    if (!desktop || loading) return;
    wait(true);
    fail("");
    try {
      if (op === "modUpdates") {
        const rows = await call<Update[]>(op, input);
        setChecked(rows);
        notify(
          t.availableUpdates + " · " + rows.filter((r) => r.release).length,
        );
      } else {
        if (op) {
          const result = await call(op, {
            ...input,
            name,
            files,
            enabled: packs.filter((i) => i.enabled).map((i) => i.name),
          });
          if (op !== "importAddon" || result) notify();
        }
        if (mod) setMods(await call<Mod[]>("installedMods", input));
        else setPacks(await call<Pack[]>("packs", input));
        select([]);
        setChecked(undefined);
        mark(false);
        changed.current = false;
      }
    } catch (e) {
      fail(describe(e, t));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  useEffect(() => {
    function leave(event: Event) {
      if (!changed.current || event.defaultPrevented) return;
      event.preventDefault();
      const apply = (event as CustomEvent<() => void>).detail;
      confirm({
        title: t[kind],
        text: "discard",
        button: "close",
        run: () => {
          changed.current = false;
          mark(false);
          apply();
        },
      });
    }
    window.addEventListener("astral-leave", leave);
    return () => window.removeEventListener("astral-leave", leave);
  });
  function change(next: Pack[]) {
    mark(true);
    changed.current = true;
    setPacks(next);
  }
  function move(row: Pack, step: number) {
    const next = packs.slice(),
      i = next.indexOf(row),
      j = i + step;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  }
  function remove(name: string) {
    confirm({
      title: name,
      text: "removeAddonAsk",
      button: "delete",
      run: () => run("removeAddon", name),
    });
  }
  function add() {
    if (mod)
      confirm({
        title: t.mod,
        text: "trust",
        button: "import",
        run: () => run("importAddon"),
      });
    else void run("importAddon");
  }
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const list = mods.filter(
    (m) =>
      match(m.name + " " + m.file + " " + m.id) &&
      (status === "all" ||
        (status === "enabled"
          ? m.enabled
          : status === "disabled"
            ? !m.enabled
            : status === "availableUpdates"
              ? checked?.find((i) => i.file === m.file)?.release
              : m.status !== "compatible")),
  );
  const shown = packs.filter((i) => match(i.name));
  const pending = (checked || []).filter((i) => i.release);
  const chosen = list.filter((i) => selected.includes(i.file)),
    all = chosen.length === list.length && list.length > 0;
  function batch(enable: boolean) {
    const files = chosen.filter((x) => x.enabled !== enable).map((i) => i.file);
    const button = enable ? "enableSelected" : "disableSelected";
    if (files.length)
      confirm({
        title: p.name + " · " + files.length,
        text: "batchModAsk",
        button,
        run: () => run("toggleMods", "", files),
      });
  }
  return (
    <>
      <div className="row manager-filters">
        <SearchBox value={q} set={search} />
        {mod && (
          <select
            aria-label={t.compatibility}
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            {(
              [
                "all",
                "enabled",
                "disabled",
                "warning",
                "availableUpdates",
              ] as const
            ).map((k) => (
              <option key={k} value={k}>
                {k === "warning" ? t.compatibility + " · !" : t[k]}
              </option>
            ))}
          </select>
        )}
        <div className="grow" />
        <Icon id="refresh" disabled={blocked || dirty} onClick={() => run()}>
          <RefreshCw />
        </Icon>
        <Icon
          id="folder"
          disabled={!desktop}
          onClick={() => call("folder", { ...input, sub }).catch(error)}
        >
          <FolderOpen />
        </Icon>
        <button onClick={add} disabled={blocked || missing || dirty}>
          <Upload />
          {t.import}
        </button>
        {mod ? (
          <button
            className="primary"
            onClick={() => run("modUpdates")}
            disabled={blocked || missing || !mods.some((i) => i.enabled)}
          >
            <RefreshCw />
            {t.checkUpdates}
          </button>
        ) : (
          <button
            className="primary"
            disabled={!dirty || blocked}
            onClick={() => run("savePacks")}
          >
            <Check />
            {t.apply}
          </button>
        )}
      </div>
      <p>{mod ? t.modNote : shader ? t.shaderNote : t.packNote}</p>
      {!desktop && <p>{t.desktop}</p>}
      {busy(p) && <p>{t.busy}</p>}
      {missing && <p>{t.noMods}</p>}
      {failure && (
        <p className="danger" role="alert">
          {failure}
        </p>
      )}
      {loading && (
        <div className="track pulse">
          <div />
        </div>
      )}
      {mod && (!!chosen.length || !!pending.length) && (
        <div className="row batch-mods">
          {chosen.length > 0 && (
            <>
              <button className="mini" onClick={() => select([])}>
                {t.unselectAll} · {chosen.length}
              </button>
              {chosen.some((m) => m.enabled) && (
                <button
                  disabled={blocked}
                  className="mini"
                  onClick={() => batch(false)}
                >
                  {t.disableSelected}
                </button>
              )}
              {chosen.some((m) => !m.enabled) && (
                <button
                  disabled={blocked || missing}
                  className="mini"
                  onClick={() => batch(true)}
                >
                  {t.enableSelected}
                </button>
              )}
            </>
          )}
          {pending.length > 0 && (
            <button
              className="primary mini"
              disabled={blocked}
              onClick={() => queueUpdate(pending, p)}
            >
              <Download />
              {t.updateAll} · {pending.length}
            </button>
          )}
        </div>
      )}
      {mod ? (
        <div className="table-box panel mod-table">
          <table>
            <thead>
              <tr>
                <th>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={all}
                      disabled={!list.length || blocked}
                      aria-label={all ? t.unselectAll : t.selectAll}
                      onChange={() =>
                        select(all ? [] : list.map((i) => i.file))
                      }
                    />
                    {t.mod} ({list.length})
                  </label>
                </th>
                <th>{t.enabled}</th>
                <th>{t.compatibility}</th>
                <th>{t.update}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((m) => {
                const u = checked?.find((i) => i.file === m.file),
                  IconState =
                    m.status === "compatible"
                      ? Check
                      : m.status === "unknown"
                        ? CircleHelp
                        : TriangleAlert;
                return (
                  <tr key={m.file}>
                    <td title={m.file}>
                      <label className="row">
                        <input
                          type="checkbox"
                          aria-label={t.select + " " + m.name}
                          disabled={blocked}
                          checked={selected.includes(m.file)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? selected.concat(m.file)
                                : selected.filter((i) => i !== m.file),
                            )
                          }
                        />
                        <span className="grow">
                          <b>{m.name}</b>
                          <small>
                            {[m.loader, m.version || u?.installed, fmt(m.size)]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                      </label>
                    </td>
                    <td>
                      <Toggle
                        label={t.toggle + " · " + m.file}
                        checked={m.enabled}
                        disabled={blocked || (missing && !m.enabled)}
                        set={() => run("toggle", m.file)}
                      />
                    </td>
                    <td>
                      <span
                        className={
                          "status " +
                          (m.status === "compatible"
                            ? "good"
                            : m.status === "unknown"
                              ? ""
                              : "warn")
                        }
                      >
                        <IconState />
                        {t[m.status]}
                      </span>
                      {m.detail && <small>{m.detail}</small>}
                    </td>
                    <td>
                      {u?.release ? (
                        <button
                          disabled={blocked}
                          className="mini"
                          onClick={() => queueUpdate([u], p)}
                        >
                          <Download />
                          {u.version}
                        </button>
                      ) : u?.matched ? (
                        t.upToDate
                      ) : m.id === "astral_cosmetics" ? (
                        t.local
                      ) : checked && m.enabled ? (
                        t.unknown
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <Icon
                        id="delete"
                        onClick={() => remove(m.file)}
                        disabled={blocked}
                      >
                        <Trash2 />
                      </Icon>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && (
            <p>{loading ? t.loading : q ? t.nothing : t.empty}</p>
          )}
        </div>
      ) : (
        <div className="table-box panel mod-table">
          <table>
            <thead>
              <tr>
                <th>
                  {t[kind]} ({shown.length})
                </th>
                <th>{t.size}</th>
                <th>{t.enabled}</th>
                <th>{!shader && t.priority}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.name}>
                  <td>
                    <b>{row.name}</b>
                    {row.format && (
                      <small>
                        {t.format} · {row.format}
                      </small>
                    )}
                    {!row.valid && (
                      <small className="danger">{t.invalidFile}</small>
                    )}
                  </td>
                  <td>{row.directory ? "—" : fmt(row.size)}</td>
                  <td>
                    <Toggle
                      checked={row.enabled}
                      label={t.toggle + " · " + row.name}
                      disabled={blocked || (!row.valid && !row.enabled)}
                      set={(v) =>
                        change(
                          packs.map((i) => ({
                            ...i,
                            enabled:
                              i === row ? v : shader && v ? false : i.enabled,
                          })),
                        )
                      }
                    />
                  </td>
                  <td>
                    {!shader && (
                      <div className="row">
                        <Icon
                          id="prev"
                          disabled={blocked || row === packs[0] || !!q}
                          onClick={() => move(row, -1)}
                        >
                          <ArrowUp />
                        </Icon>
                        <Icon
                          id="next"
                          disabled={blocked || row === packs.at(-1) || !!q}
                          onClick={() => move(row, 1)}
                        >
                          <ArrowDown />
                        </Icon>
                      </div>
                    )}
                  </td>
                  <td>
                    <Icon
                      id="delete"
                      disabled={
                        blocked || row.directory || dirty || row.enabled
                      }
                      onClick={() => remove(row.name)}
                    >
                      <Trash2 />
                    </Icon>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <p>{loading ? t.loading : q ? t.nothing : t.empty}</p>
          )}
        </div>
      )}
    </>
  );
}
