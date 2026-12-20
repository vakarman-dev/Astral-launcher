import { useEffect, useState } from "react";
import {
  History as HistoryIcon,
  Timer,
  Calendar,
  Gamepad2,
  Play,
  Clock4,
  RotateCw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { Heading, Icon, useT } from "../ui";
import { useHub } from "./hub";
import { call, desktop, describe } from "../model";

import { week, duration, type Session } from "./metrics";
export function History() {
  const { c } = useHub(),
    t = useT(),
    lang = c.settings.language;
  const [id, select] = useState(""),
    [data, set] = useState<Session[]>([]),
    [loading, wait] = useState(false),
    [error, fail] = useState("");
  const [limit, more] = useState(40);
  function refresh() {
    if (!desktop) return;
    wait(true);
    fail("");
    call<Session[]>("history")
      .then(set)
      .catch((e) => fail(describe(e, t)))
      .finally(() => wait(false));
  }
  useEffect(() => {
    refresh();
    if (!desktop) return;
    const off = listen("exit-game", refresh);
    return () => {
      off.then((fn) => fn());
    };
  }, []);
  const rows = id ? data.filter((r) => r.instance === id) : data;
  const names = new Map(c.instances.map((p) => [p.id, p.name]));
  data.forEach((i) => {
    if (!names.has(i.instance)) names.set(i.instance, i.name);
  });
  const days = week(rows, new Date()),
    highest = Math.max(...days.map((d) => d.total), 60000);
  const date = (n?: number, full = false) =>
    n
      ? new Date(n).toLocaleString(lang, {
          year: "numeric",
          month: "short",
          day: "numeric",
          ...(full ? { hour: "2-digit", minute: "2-digit" } : {}),
        })
      : "—";
  const metrics = [
    {
      icon: Timer,
      label: t.playtime,
      value: duration(
        rows.reduce((n, r) => n + (r.durationMs || 0), 0),
        lang,
      ),
    },
    { icon: Gamepad2, label: t.sessions, value: rows.length },
    { icon: Calendar, label: t.firstLaunch, value: date(rows.at(-1)?.started) },
    { icon: Clock4, label: t.last, value: date(rows[0]?.started) },
  ];
  return (
    <>
      <div className="row section-head">
        <HistoryIcon />
        <Heading id="launchHistory">
          <select
            aria-label={t.instance}
            value={id}
            onChange={(e) => {
              select(e.target.value);
              more(40);
            }}
          >
            <option value="">{t.allInstances}</option>
            {Array.from(names, ([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
          {desktop && (
            <Icon id="refresh" disabled={loading} onClick={refresh}>
              <RotateCw />
            </Icon>
          )}
        </Heading>
      </div>
      {error && <p className="danger">{error}</p>}
      {!desktop && <p>{t.desktop}</p>}
      <div className="stats">
        {metrics.map(({ icon: I, label, value }) => (
          <div key={label} className="panel row">
            <I />
            <div>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          </div>
        ))}
      </div>
      <div className="history-layout">
        <div className="panel">
          <h3>{t.sessions}</h3>
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  <th>{t.date}</th>
                  <th>{t.instance}</th>
                  <th>{t.duration}</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <span className="replay">
                        <Play />
                        {date(r.started, true)}
                      </span>
                    </td>
                    <td>
                      {r.name}
                      <small>
                        {r.version} · {r.loader}
                      </small>
                    </td>
                    <td>
                      {duration(r.durationMs, lang)}
                      {r.code !== null && r.code !== 0 && (
                        <small className="danger">
                          {t.exited} {r.code}
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && <p>{loading ? t.loading : t.empty}</p>}
          {rows.length > 40 && (
            <button
              className="more-rows"
              onClick={() => more(limit >= rows.length ? 40 : limit + 40)}
            >
              {limit >= rows.length ? <ChevronUp /> : <ChevronDown />}
              {Math.min(limit, rows.length)} / {rows.length}
            </button>
          )}
        </div>
        <div className="panel graph">
          <div className="row">
            <h3 className="grow">{t.playtime}</h3>
            <span>
              {duration(
                days.reduce((n, d) => n + d.total, 0),
                lang,
              )}
            </span>
          </div>
          <small>{t.week}</small>
          <div className="graph-area">
            {days.map((d) => (
              <div
                key={d.midnight.getTime()}
                title={date(+d.midnight) + " · " + duration(d.total, lang)}
              >
                <div>
                  <i style={{ height: (100 * d.total) / highest + "%" }} />
                </div>
                <span>
                  {d.midnight.toLocaleDateString(lang, { weekday: "short" })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p>{t.historyNote}</p>
    </>
  );
}
