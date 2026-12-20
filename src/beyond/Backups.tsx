import { useEffect, useState } from "react";
import {
  HardDrive,
  Box,
  RotateCw,
  ArchiveRestore,
  Archive,
  FolderOpen,
  Trash2,
} from "lucide-react";
import { call, describe, desktop, fmt, type Instance } from "../model";
import { Dialog, Heading, Icon, useT } from "../ui";
import { useHub } from "./hub";
import { InstancePicker, SearchBox } from "./widgets";
type Snapshot = {
  id: string;
  name: string;
  note: string;
  at: number;
  size: number;
  reason: "manual" | "beforeRestore";
};
type Result = { worlds: string[]; copies: Snapshot[]; broken: number };
export function Backups() {
  const { p, go } = useHub(),
    t = useT();
  return (
    <>
      <div className="row section-head">
        <HardDrive />
        <Heading id="worldBackups" sub="worldSub">
          {p && <InstancePicker />}
        </Heading>
      </div>
      {p ? (
        <Worlds key={p.id} instance={p} />
      ) : (
        <button onClick={() => go("library")}>{t.create}</button>
      )}
    </>
  );
}
function Worlds({ instance }: { instance: Instance }) {
  const { busy, confirm, error, notify, c } = useHub(),
    t = useT();
  const [list, set] = useState<Result>({ worlds: [], copies: [], broken: 0 });
  const [world, pick] = useState(""),
    [id, select] = useState(""),
    [q, search] = useState("");
  const [loading, wait] = useState(false),
    [failure, fail] = useState(""),
    [note, edit] = useState<string>();
  const all = Array.from(
    new Set([...list.worlds, ...list.copies.map((r) => r.name)]),
  );
  const shown = all.filter((n) =>
    n.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const name = shown.includes(world) ? world : shown[0];
  const copies = list.copies.filter((i) => i.name === name);
  const chosen = copies.find((i) => i.id === id) || copies[0];
  const disabled = !desktop || loading || busy(instance);
  const date = (i: Snapshot) =>
    new Date(i.at).toLocaleString(c.settings.language);
  async function execute(op = "worlds") {
    if (!desktop || loading) return;
    wait(true);
    fail("");
    try {
      if (op !== "worlds") {
        const newId = await call<string | null>(op, {
          instance,
          world: name,
          id: chosen?.id,
          note,
        });
        select(newId || "");
        notify();
      }
      set(await call<Result>("worlds", { instance }));
    } catch (e) {
      fail(describe(e, t));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void execute();
  }, []);
  function decide(restore: boolean) {
    if (!chosen) return;
    confirm({
      title: name + " · " + date(chosen) + " · " + fmt(chosen.size),
      text: restore ? "restoreWorldAsk" : "removeWorldAsk",
      button: restore ? "worldRestore" : "delete",
      run: () => execute(restore ? "worldRestore" : "worldDelete"),
    });
  }
  return (
    <>
      {!desktop && <p>{t.desktop}</p>}
      {failure && (
        <p role="alert" className="danger">
          {failure}
        </p>
      )}
      {list.broken > 0 && (
        <p className="danger">
          {t.damaged} · {list.broken}
        </p>
      )}
      {busy(instance) && <p>{t.busy}</p>}
      <div className="world-layout">
        <div className="panel sidebar-worlds">
          <h3>{t.saves}</h3>
          <SearchBox value={q} set={search} />
          {shown.map((w) => (
            <button
              key={w}
              className={w === name ? "picked" : ""}
              onClick={() => {
                pick(w);
                select("");
              }}
            >
              <Box />
              <span className="grow">
                {w}
                <small>
                  {list.worlds.includes(w) ? instance.name : t.archiveOnly}
                </small>
              </span>
            </button>
          ))}
          {!shown.length && (
            <p>{loading ? t.loading : q ? t.nothing : t.noWorld}</p>
          )}
        </div>
        <div className="panel snapshots">
          <div className="row">
            <h3 className="grow" title={name}>
              {name || t.backups}
            </h3>
            <button
              className="primary"
              onClick={() => edit("")}
              disabled={disabled || !list.worlds.includes(name)}
            >
              <Archive />
              {t.backupNow}
            </button>
            <Icon
              id="refresh"
              disabled={loading || !desktop}
              onClick={() => execute()}
            >
              <RotateCw />
            </Icon>
          </div>
          {loading && (
            <div className="track pulse">
              <div />
            </div>
          )}
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  <th>{t.date}</th>
                  <th>{t.size}</th>
                  <th>{t.note}</th>
                </tr>
              </thead>
              <tbody>
                {copies.map((i) => (
                  <tr
                    key={i.id}
                    className={i.id === chosen?.id ? "checked" : ""}
                    onClick={() => select(i.id)}
                  >
                    <td>
                      <label className="row">
                        <input
                          type="radio"
                          name="copy"
                          checked={i.id === chosen?.id}
                          onChange={() => select(i.id)}
                        />
                        {date(i)}
                      </label>
                    </td>
                    <td>{fmt(i.size)}</td>
                    <td>
                      {i.note ||
                        (i.reason === "manual"
                          ? t.manualBackup
                          : t.beforeRestore)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!copies.length && <p>{loading ? t.loading : t.empty}</p>}
          <footer>
            <button
              className="primary"
              disabled={!chosen || disabled}
              onClick={() => decide(true)}
            >
              <ArchiveRestore />
              {t.worldRestore}
            </button>
            <Icon
              id="delete"
              disabled={!chosen || disabled}
              onClick={() => decide(false)}
            >
              <Trash2 />
            </Icon>
            <button
              disabled={!desktop}
              onClick={() => call("worldFolder", { instance }).catch(error)}
            >
              <FolderOpen />
              {t.folder}
            </button>
          </footer>
        </div>
      </div>
      {note !== undefined && (
        <Dialog
          title={t.backupNow + " · " + name}
          close={() => edit(undefined)}
        >
          <div className="fields">
            <label>
              {t.note}
              <input
                autoFocus
                value={note}
                maxLength={100}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
          </div>
          <footer>
            <button onClick={() => edit(undefined)}>{t.cancel}</button>
            <button
              className="primary"
              onClick={() => {
                edit(undefined);
                void execute("worldBackup");
              }}
            >
              {t.backupNow}
            </button>
          </footer>
        </Dialog>
      )}
    </>
  );
}
