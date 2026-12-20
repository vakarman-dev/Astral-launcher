import { useEffect, useState } from "react";
import { Clipboard, FolderOpen, RefreshCw, TriangleAlert } from "lucide-react";
import { useT, Icon } from "../ui";
import { useHub } from "./hub";
import { call, describe, desktop, fmt, type Key, type Page } from "../model";
import { InstancePicker } from "./widgets";
type Report =
  | { present: false }
  | {
      present: true;
      bytes: number;
      levels: [number, number, number];
      issues: Record<string, number>;
      partial: boolean;
    };
const help = (kind: string): [Key, Page & Key] | undefined => {
  if (/heap|memory|OutOfMemory/i.test(kind)) return ["checkRam", "settings"];
  if (
    /Incompatible mods|Mixin|ModResolution|ClassNotFound|NoClassDef/.test(kind)
  )
    return ["checkMods", "addons"];
  if (/GLFW|create window/.test(kind)) return ["checkGpu", "logs"];
  if (/VM option|UnsupportedClassVersion|UnsatisfiedLink/.test(kind))
    return ["checkJava", "settings"];
  if (kind === "Failed to verify authentication") return ["login", "accounts"];
};
export function GameLog() {
  const { p, notify, error, go } = useHub(),
    t = useT(),
    [issue, fail] = useState(""),
    [report, set] = useState<Report>(),
    [revision, refresh] = useState(0);
  useEffect(() => {
    set(undefined);
    fail("");
    if (!desktop || !p) return;
    let current = true;
    call<Report>("gameLog", { instance: p })
      .then((data) => {
        if (current) set(data);
      })
      .catch((e) => {
        if (current) fail(describe(e, t));
      });
    return () => {
      current = false;
    };
  }, [p?.id, revision, t]);
  const issues = report?.present ? Object.entries(report.issues) : [];
  const counts = report?.present
    ? report.levels.map((n, i) => ["INFO", "WARN", "ERROR"][i] + " × " + n)
    : [];
  const lines = counts.concat(issues.map(([label, n]) => label + " × " + n));
  return (
    <div className="game-report">
      <div className="row wrap">
        <InstancePicker />
        <span className="grow">
          latest.log
          {report?.present
            ? " · " +
              fmt(report.bytes) +
              (report.partial ? " · " + t.logTail : "")
            : ""}
        </span>
        <Icon
          id="refresh"
          disabled={!desktop || !p}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw />
        </Icon>
      </div>
      <p>{t.safeReport}</p>
      {issue ? (
        <p role="alert" className="danger">
          {issue}
        </p>
      ) : !desktop ? (
        <p>{t.desktop}</p>
      ) : !p ? (
        <p>{t.choose}</p>
      ) : !report ? (
        <p>{t.loading}</p>
      ) : !report.present ? (
        <p>{t.logMissing}</p>
      ) : (
        <>
          <div className="row wrap">
            {counts.map((s, i) => (
              <code
                className={
                  "badge " + (report.levels[i] ? ["", "warn", "danger"][i] : "")
                }
                key={s}
              >
                {s}
              </code>
            ))}
          </div>
          {issues.length ? (
            issues.map(([kind, count]) => {
              const hint = help(kind);
              return (
                <div className="item" key={kind}>
                  <TriangleAlert className="warn" />
                  <div className="grow">
                    <b>
                      {kind} × {count}
                    </b>
                    {hint && <p>{t[hint[0]]}</p>}
                  </div>
                  {hint && hint[1] !== "logs" && (
                    <button onClick={() => go(hint[1])}>{t[hint[1]]}</button>
                  )}
                </div>
              );
            })
          ) : (
            <div className="item">
              <p>{t.noKnownIssue}</p>
            </div>
          )}
        </>
      )}
      <footer>
        <button
          disabled={!lines.length}
          onClick={() =>
            navigator.clipboard
              .writeText(lines.join("\n"))
              .then(() => notify())
              .catch(error)
          }
        >
          <Clipboard />
          {t.copy}
        </button>
        <button
          disabled={!desktop || !p}
          onClick={() =>
            call("folder", { instance: p, sub: "logs" }).catch(error)
          }
        >
          <FolderOpen />
          {t.logFolder}
        </button>
      </footer>
    </div>
  );
}
