import { lazy, useEffect, useState } from "react";
import noticesURL from "../licenses/Notices.txt?url";
import {
  FolderOpen,
  Globe,
  KeyRound,
  Archive,
  Monitor,
  Wind,
  MemoryStick,
  Terminal,
  Coffee,
  ExternalLink,
  LogOut,
  Check,
  Pause,
  Play,
  X,
  RotateCcw,
  Box,
  Clipboard,
  Trash2,
  ArrowUp,
  ArrowDown,
  HardDrive,
  FileText,
} from "lucide-react";
import { Themes } from "./beyond/Themes";
const GameLog = lazy(() =>
  import("./beyond/GameLog").then((m) => ({ default: m.GameLog })),
);
import { Tabs } from "./beyond/widgets";
import { Dialog, Heading, Icon, useT } from "./ui";
import {
  call,
  busy,
  fmt,
  type Account,
  type Entry,
  type Key,
  type Progress,
  type Settings,
  type Task,
} from "./model";
type ErrorFn = (e: unknown) => void;
export function Preferences({
  s,
  update,
  dir,
  error,
  notice,
}: {
  s: Settings;
  update: (s: Partial<Settings>) => void;
  dir: string;
  error: ErrorFn;
  notice: () => void;
}) {
  const t = useT(),
    [tab, set] = useState<"general" | "performance" | "appearance">("general");
  const check = (k: "motion" | "compact" | "fullscreen" | "remember") => (
    <input
      type="checkbox"
      checked={s[k]}
      onChange={() => update({ [k]: !s[k] })}
    />
  );
  return (
    <>
      <Heading id="settings" />
      <div className="tabs">
        {(["general", "performance", "appearance"] as const).map((k) => (
          <button
            key={k}
            className={tab === k ? "primary" : ""}
            onClick={() => set(k)}
          >
            {t[k]}
          </button>
        ))}
      </div>
      <div className={tab === "appearance" ? "customize" : "prefs"} key={tab}>
        {tab === "general" ? (
          <>
            <label>
              <Globe />
              {t.language}
              <select
                value={s.language}
                onChange={(e) =>
                  update({ language: e.target.value as Settings["language"] })
                }
              >
                <option value="ru">Русский</option>
                <option value="en">English</option>
                <option value="de">Deutsch</option>
                <option value="fr">Français</option>
                <option value="es">Español</option>
                <option value="pl">Polski</option>
                <option value="uk">Українська</option>
                <option value="ja">日本語</option>
              </select>
            </label>
            <label>
              <KeyRound />
              Microsoft Client ID
              <input
                value={s.client}
                maxLength={36}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                onChange={(e) => update({ client: e.target.value.trim() })}
              />
            </label>
            <div>
              <FolderOpen />
              <span className="grow">
                {t.directory}
                <small title={dir}>{dir}</small>
              </span>
              <button onClick={() => call("root").catch(error)}>
                {t.folder}
              </button>
            </div>
            <div>
              <Archive />
              {t.backup}
              <button onClick={() => call("backup").then(notice).catch(error)}>
                {t.backup}
              </button>
            </div>
            <label>
              <FileText />
              {t.remember}
              {check("remember")}
            </label>
            <label>
              <Wind />
              {t.autoUpdates}
              <input
                type="checkbox"
                checked={s.notifyUpdates}
                onChange={() => update({ notifyUpdates: !s.notifyUpdates })}
              />
            </label>
          </>
        ) : tab === "appearance" ? (
          <Themes embedded />
        ) : (
          <>
            <div>
              <Coffee />
              <span className="grow">
                {t.java}
                <small title={s.java}>{s.java || t.auto}</small>
              </span>
              {s.java && (
                <button onClick={() => update({ java: "" })}>{t.reset}</button>
              )}
              <button
                onClick={() =>
                  call<string | null>("javaPath")
                    .then((java) => java && update({ java }))
                    .catch(error)
                }
              >
                {t.manual}
              </button>
            </div>
            <label>
              <MemoryStick />
              {t.ram}
              <span className="row">
                <input
                  type="range"
                  min="1024"
                  max="16384"
                  step="512"
                  value={s.ram}
                  onChange={(e) => update({ ram: +e.target.value })}
                />
                {s.ram} MB
              </span>
            </label>
            <label>
              <Terminal />
              {t.jvm}
              <input
                value={s.jvm}
                placeholder="-XX:+UseG1GC"
                onChange={(e) => update({ jvm: e.target.value })}
              />
            </label>
            <label>
              <Monitor />
              {t.resolution}
              <select
                value={s.width + "×" + s.height}
                onChange={(e) => {
                  const [width, height] = e.target.value.split("×").map(Number);
                  update({ width, height });
                }}
              >
                {[
                  "854×480",
                  "1280×720",
                  "1366×768",
                  "1600×900",
                  "1920×1080",
                  "2560×1440",
                  "3840×2160",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              <Monitor />
              {t.fullscreen}
              {check("fullscreen")}
            </label>
          </>
        )}
      </div>
    </>
  );
}
export function Accounts({
  items,
  selected,
  login,
  select,
  forget,
}: {
  items: Account[];
  selected: string;
  login: () => void;
  select: (id: string) => void;
  forget: (p: Account) => void;
}) {
  const t = useT();
  return (
    <>
      <Heading id="accounts" sub="accountsSub" />
      <div className="item ms">
        <div className="windows">
          <i />
          <i />
          <i />
          <i />
        </div>
        <b className="grow">Microsoft</b>
        <button className="primary" onClick={login}>
          {t.microsoft}
          <ExternalLink />
        </button>
      </div>
      <h2>
        {t.yourAccounts} ({items.length})
      </h2>
      {items.map((a) => (
        <div key={a.id} className="item">
          <div className="avatar">{a.name[0]}</div>
          <span className="grow">
            {a.name}
            <small>Microsoft</small>
          </span>
          {selected === a.id ? (
            <span className="tag">
              <Check />
              {t.selected}
            </span>
          ) : (
            <button onClick={() => select(a.id)}>{t.select}</button>
          )}
          <Icon id="forget" onClick={() => forget(a)}>
            <LogOut />
          </Icon>
        </div>
      ))}
    </>
  );
}
export function Downloads({
  tasks,
  progress,
  bytes,
  act,
  clear,
}: {
  tasks: Task[];
  progress?: Progress;
  bytes?: number[];
  act: (x: Task, k: Key) => void;
  clear: () => void;
}) {
  const t = useT();
  return (
    <>
      <Heading id="downloads" sub="queue">
        {tasks.some((i) => !busy(i)) && (
          <button onClick={clear}>
            <Trash2 />
            {t.clear}
          </button>
        )}
      </Heading>
      {!tasks.length && <p>{t.empty}</p>}
      {[...tasks]
        .sort((a, b) => Number(busy(b)) - Number(busy(a)))
        .map((x) => {
          const active = ["running", "paused"].includes(x.state);
          const idx = tasks.filter((v) => v.state === "queue").indexOf(x);
          return (
            <div key={x.id} className="item">
              <Box />
              <div className="grow">
                <b>
                  {x.name} · {x.instance.version}
                </b>
                <small>
                  {t[x.state]}
                  {active && progress
                    ? " · " +
                      t[progress.stage] +
                      " " +
                      progress.n +
                      " / " +
                      progress.total
                    : ""}
                  {active && bytes
                    ? " · " + fmt(bytes[0]) + " / " + fmt(bytes[1])
                    : ""}
                </small>
                {active && (
                  <div
                    className={
                      "track " + (!progress?.n && !bytes ? "pulse" : "")
                    }
                  >
                    <div
                      style={{
                        width:
                          (bytes
                            ? bytes[0] / bytes[1]
                            : progress
                              ? progress.n / progress.total
                              : 0) *
                            100 +
                          "%",
                      }}
                    />
                  </div>
                )}
                {x.error && <p className="danger">{x.error}</p>}
              </div>
              {x.state === "queue" && (
                <>
                  <Icon
                    id="prev"
                    disabled={idx === 0}
                    onClick={() => act(x, "prev")}
                  >
                    <ArrowUp />
                  </Icon>
                  <Icon
                    id="next"
                    disabled={
                      idx ===
                      tasks.filter((v) => v.state === "queue").length - 1
                    }
                    onClick={() => act(x, "next")}
                  >
                    <ArrowDown />
                  </Icon>
                </>
              )}
              {active && (
                <Icon
                  id={x.state === "paused" ? "resume" : "pause"}
                  onClick={() =>
                    act(x, x.state === "paused" ? "resume" : "pause")
                  }
                >
                  {x.state === "paused" ? <Play /> : <Pause />}
                </Icon>
              )}
              {busy(x) ? (
                <Icon id="cancel" onClick={() => act(x, "cancel")}>
                  <X />
                </Icon>
              ) : x.state !== "completed" ? (
                <Icon id="retry" onClick={() => act(x, "retry")}>
                  <RotateCcw />
                </Icon>
              ) : (
                <Check />
              )}
            </div>
          );
        })}
    </>
  );
}
export function Logs({
  entries,
  error,
  clear,
  folder,
  notice,
}: {
  entries: Entry[];
  error: ErrorFn;
  clear: () => void;
  folder?: () => void;
  notice: () => void;
}) {
  const t = useT(),
    [tab, set] = useState<"logs" | "gameLog" | "diagnostics">("logs"),
    [filter, search] = useState(""),
    [info, show] = useState<{
      dir: string;
      os: string;
      arch: string;
      java: number | null;
    }>();
  useEffect(() => {
    if (tab === "diagnostics")
      call<NonNullable<typeof info>>("diagnostics").then(show).catch(error);
  }, [tab]);
  const lines = entries
    .map((e) => ({
      line: "[" + e.time + "] " + t[e.key] + " " + e.detail,
      err: e.key === "failed",
    }))
    .filter((e) => e.line.toLowerCase().includes(filter.toLowerCase()));
  return (
    <>
      <Heading id="logs" />
      <div className="row wrap">
        <Tabs
          value={tab}
          options={["logs", "gameLog", "diagnostics"] as const}
          set={set}
        />
        {tab === "logs" && (
          <input
            className="grow"
            placeholder={t.filter}
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        )}
      </div>
      {tab === "gameLog" ? (
        <GameLog />
      ) : tab === "diagnostics" ? (
        info && (
          <>
            <div className="item">
              <Monitor />
              {t.system} · {info.os} {info.arch}
            </div>
            <div className="item">
              <Coffee />
              Java · {info.java || t.noJava}
            </div>
            <div className="item">
              <HardDrive />
              {info.dir}
            </div>
          </>
        )
      ) : (
        <>
          <div className="terminal">
            {lines.map((e, i) => (
              <div className={e.err ? "danger" : ""} key={i}>
                {e.line}
              </div>
            ))}
          </div>
          <footer>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(lines.map((i) => i.line).join("\n"))
                  .then(notice)
                  .catch(error)
              }
            >
              <Clipboard />
              {t.copy}
            </button>
            <button onClick={clear}>
              <Trash2 />
              {t.clear}
            </button>
            {folder && (
              <button onClick={folder}>
                <FolderOpen />
                {t.logFolder}
              </button>
            )}
          </footer>
        </>
      )}
    </>
  );
}
export function About() {
  const t = useT();
  const [open, show] = useState(false);
  const [notices, setNotices] = useState<string>();
  function licenses() {
    show(true);
    if (!notices) {
      fetch(noticesURL)
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.text();
        })
        .then(setNotices)
        .catch(() => setNotices(t.failed));
    }
  }
  return (
    <>
      <Heading id="about">
        <button onClick={licenses}>
          <FileText />
          {t.licenses}
        </button>
      </Heading>
      {open && (
        <Dialog title={t.licenses} close={() => show(false)}>
          <textarea
            className="notices"
            aria-label={t.licenses}
            readOnly
            value={notices ?? t.loading}
          />
        </Dialog>
      )}
      <div className="item">
        <img width="74" src="/astral.svg" alt="" />
        <div>
          <h2>ASTRAL Launcher · 0.2.0</h2>
          <p>{t.aboutText}</p>
        </div>
      </div>
      <h2>{t.keys}</h2>
      {Object.entries({
        "Ctrl + N": t.create,
        "Ctrl + Enter": t.play,
        "Ctrl + ,": t.settings,
        "Ctrl + B": t.collapse,
      }).map(([k, v]) => (
        <div className="shortcut" key={k}>
          {v}
          <kbd>{k}</kbd>
        </div>
      ))}
    </>
  );
}
