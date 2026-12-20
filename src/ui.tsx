import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Check,
  Shirt,
  History,
  HardDrive,
  Palette,
  Bell,
  PackageOpen,
  ChevronDown,
  X,
  Square,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  House,
  Layers,
  Blocks,
  Download,
  UserRound,
  Settings,
  SquareTerminal,
  Info,
  Box,
  Play,
  Plus,
  UserRoundPlus,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  desktop,
  palettes,
  languages,
  order,
  type Page,
  type Key,
  type Config,
  type Account,
  type Instance,
} from "./model";
import { useHub } from "./beyond/hub";
import { Avatar } from "./beyond/widgets";
import { Panorama } from "./beyond/Themes";
import { Block } from "./beyond/Block";
export const Locale = createContext(languages.ru);
export const useT = () => useContext(Locale);
export const nav = {
  home: House,
  library: Layers,
  catalog: Blocks,
  downloads: Download,
  accounts: UserRound,
  cosmetics: Shirt,
  studio: Box,
  addons: PackageOpen,
  backups: HardDrive,
  history: History,
  settings: Settings,
  logs: SquareTerminal,
  about: Info,
};
export function Icon({
  id,
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  id: Key;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <button
      className={"icon " + (active ? "active" : "")}
      aria-label={t[id]}
      title={t[id]}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Heading({
  id,
  sub,
  children,
}: {
  id: Key;
  sub?: Key;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <header>
      <div className="grow">
        <h1>{t[id]}</h1>
        {sub && <p>{t[sub]}</p>}
      </div>
      {children}
    </header>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const { errorMessage } = useHub();
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={el}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === el.current) close();
      }}
    >
      <div className="modal">
        <div className="row">
          <h2 className="grow">{title}</h2>
          <Icon id="close" onClick={close}>
            <X />
          </Icon>
        </div>
        {errorMessage && (
          <p role="alert" className="danger">
            {errorMessage}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
}
export function Menu({
  label,
  children,
  side = "",
  title,
}: {
  label: ReactNode;
  children: ReactNode;
  side?: string;
  title?: string;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  useLayoutEffect(() => {
    const node = ref.current,
      popup = node?.querySelector<HTMLElement>(".popup"),
      trigger = node?.querySelector<HTMLButtonElement>(".trigger");
    if (!open || !popup || !node || !trigger) return;
    function place() {
      if (!popup || !node) return;
      const rect = node.getBoundingClientRect(),
        below = innerHeight - rect.bottom - 12,
        above = rect.top - 12;
      const height = Math.min(popup.scrollHeight + 2, innerHeight * 0.6);
      const aboveFirst = side.includes("up")
        ? above >= Math.min(height, 130) || above > below
        : below < height && above > below;
      popup.style.maxHeight =
        Math.max(54, Math.min(innerHeight * 0.6, aboveFirst ? above : below)) +
        "px";
      popup.style.top = aboveFirst ? "auto" : "calc(100% + 6px)";
      popup.style.bottom = aboveFirst ? "calc(100% + 6px)" : "auto";
      const anchor = side.includes("end")
        ? rect.right - popup.offsetWidth
        : rect.left;
      const x = Math.max(
        7,
        Math.min(anchor, innerWidth - popup.offsetWidth - 7),
      );
      popup.style.left = x - rect.left + "px";
      popup.style.right = "auto";
    }
    function click(e: PointerEvent) {
      if (!node?.contains(e.target as Node)) set(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        set(false);
        trigger?.focus();
        return;
      }
      if (
        !popup ||
        !node?.contains(e.target as Node) ||
        !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
      )
        return;
      const list = Array.from(
        popup.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      );
      if (!list.length) return;
      e.preventDefault();
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? list.length - 1
            : e.key === "ArrowUp"
              ? Math.max(-1, at - 1)
              : at + 1;
      list[(next + list.length) % list.length].focus();
    }
    place();
    if (focusOnOpen.current) {
      popup.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
      focusOnOpen.current = false;
    }
    const resize = new ResizeObserver(place);
    resize.observe(node);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", click);
    document.addEventListener("keydown", key);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open, side]);
  return (
    <div ref={ref} className={"menu " + side}>
      <button
        className="trigger"
        onClick={() => set(!open)}
        onKeyDown={(e) => {
          if (!open && e.key === "ArrowDown") {
            e.preventDefault();
            focusOnOpen.current = true;
            set(true);
          }
        }}
        title={title}
        aria-expanded={open}
      >
        {label}
      </button>
      {open && (
        <div className="popup" onClick={() => set(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
export function Shell({
  page,
  go,
  compact,
  toggle,
  close,
  count,
  children,
}: {
  page: Page;
  go: (page: Page) => void;
  compact: boolean;
  toggle: () => void;
  close: () => void;
  count: number;
  children: ReactNode;
}) {
  const t = useT(),
    { profile, alerts, read, c } = useHub();
  const current =
    page === "profiles"
      ? "accounts"
      : page === "outfits"
        ? "cosmetics"
        : page === "texture" || page === "mesh"
          ? "studio"
          : page === "themes"
            ? "settings"
            : page;
  return (
    <div className={"shell " + (compact ? "compact" : "")}>
      <aside>
        <button className="brand" onClick={() => go("home")}>
          <img className="sign" src="/astral.svg" width="43" alt="ASTRAL" />
          <span>
            <img src="/word.svg" width="92" alt="" />
            <em>Launcher 0.2.0</em>
          </span>
        </button>
        <nav>
          {(Object.keys(nav) as (keyof typeof nav)[]).map((id, i) => {
            const I = nav[id];
            return (
              <button
                key={id}
                className={
                  (current === id ? "selected " : "") +
                  ([4, 7, 10].includes(i) ? "spaced" : "")
                }
                title={t[id]}
                aria-label={t[id]}
                onClick={() => go(id)}
              >
                <I />
                <span>{t[id]}</span>
                {id === "downloads" && count > 0 && <b>{count}</b>}
              </button>
            );
          })}
        </nav>
        <div className="foot">
          <button
            className="local-button"
            title={t.profiles}
            onClick={() => go("profiles")}
          >
            <Avatar profile={profile} />
            <span className="grow">{profile?.name || t.guest}</span>
          </button>
          <Icon id={compact ? "expand" : "collapse"} onClick={toggle}>
            {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Icon>
        </div>
      </aside>
      <div className="bar" data-tauri-drag-region>
        <div className="caption grow" data-tauri-drag-region>
          <img className="sign" alt="" width="17" src="/astral.svg" /> ASTRAL
          Launcher 0.2.0{" "}
          <span>— {palettes[c.settings.theme].name.toUpperCase()}</span>
        </div>
        <Icon id="themes" onClick={() => go("themes")}>
          <Palette />
        </Icon>
        <Menu
          title={t.notifications}
          side="end alerts"
          label={
            <>
              <Bell />
              {alerts.length > 0 && <b>{alerts.length}</b>}
            </>
          }
        >
          <div className="row">
            <strong className="grow">{t.notifications}</strong>
            <button
              disabled={!alerts.length}
              onClick={read}
              title={t.clearAlerts}
            >
              <Check />
            </button>
          </div>
          {!alerts.length && <p>{t.empty}</p>}
          {alerts.map((a, i) => (
            <div key={i} className={a.bad ? "danger" : ""}>
              <small>{new Date(a.at).toLocaleTimeString()}</small>
              {a.text}
            </div>
          ))}
        </Menu>
        {desktop && (
          <>
            <Icon id="minimize" onClick={() => getCurrentWindow().minimize()}>
              <Minus />
            </Icon>
            <Icon
              id="maximize"
              onClick={() => getCurrentWindow().toggleMaximize()}
            >
              <Square />
            </Icon>
            <Icon id="close" onClick={close}>
              <X />
            </Icon>
          </>
        )}
      </div>
      <main key={page} className={page} data-page={page}>
        {children}
      </main>
    </div>
  );
}
export function Home({
  c,
  account,
  instance,
  go,
  select,
  create,
  play,
  login,
  running,
}: {
  c: Config;
  account?: Account;
  instance?: Instance;
  go: (p: Page) => void;
  select: (patch: Partial<Config>) => void;
  create: () => void;
  play: () => void;
  login: () => void;
  running: boolean;
}) {
  const t = useT(),
    { a, profile, action } = useHub();
  const theme = c.settings.theme;
  return (
    <>
      <Heading id="home" sub={theme === "light" ? "homeSub" : undefined} />
      <div className="hero">
        <Panorama theme={theme} wallpaper={a.wallpaper} />
        {theme === "light" && (
          <div className="hero-title">
            <b>ASTRAL Launcher 0.2.0</b>
            <span>
              {t.tagline} {t.forJava}
            </span>
          </div>
        )}
        {theme === "dark" && (
          <div className="hero-title">
            <img src="/word.svg" alt="ASTRAL" />
            <p>
              {t.tagline}
              <br />
              {t.forJava}
            </p>
          </div>
        )}
      </div>
      <div className="dock">
        <div className="account-picker">
          <label>{t.account}</label>
          <Menu
            side="up"
            label={
              <>
                {account ? (
                  <div className="avatar">{account.name.slice(0, 1)}</div>
                ) : (
                  <Avatar profile={profile} />
                )}
                <span className="grow">
                  {account?.name || profile?.name || t.login}
                  <small>
                    {account ? "Microsoft" : profile ? t.profiles : "Microsoft"}
                  </small>
                </span>
                <ChevronDown />
              </>
            }
          >
            {c.accounts.map((a) => (
              <button key={a.id} onClick={() => select({ account: a.id })}>
                <UserRound />
                {a.name}
                {a.id === account?.id && <Check />}
              </button>
            ))}
            <button onClick={() => go("profiles")}>
              <UserRound />
              {t.profiles}
            </button>
            <button onClick={login}>
              <UserRoundPlus />
              {t.microsoft}
            </button>
            <button onClick={() => go("accounts")}>
              <Settings />
              {t.accounts}
            </button>
          </Menu>
        </div>
        <div className="instance-picker">
          <label>{t.instance}</label>
          <Menu
            side="up"
            label={
              <>
                <Block id={instance?.cover} />
                <span className="grow">
                  {instance?.name || t.choose}
                  {instance && (
                    <small>
                      {instance.version} · {instance.loader}
                    </small>
                  )}
                </span>
                <ChevronDown />
              </>
            }
          >
            {order(c.instances).map((p) => (
              <button key={p.id} onClick={() => select({ selected: p.id })}>
                <Box />
                <span className="grow">
                  {p.name}
                  <small>
                    {p.version} · {p.loader}
                  </small>
                </span>
                {p.id === instance?.id && <Check />}
              </button>
            ))}
            <button onClick={create}>
              <Plus />
              {t.create}
            </button>
          </Menu>
        </div>
        <button
          className="gear"
          title={t.files}
          aria-label={t.files}
          onClick={() => {
            if (instance) action("files", instance);
            else create();
          }}
        >
          <Settings />
        </button>
        <button className="primary play" onClick={play} disabled={running}>
          <Play fill="currentColor" />
          {running ? t.gameRunning : t.play}
        </button>
      </div>
    </>
  );
}
