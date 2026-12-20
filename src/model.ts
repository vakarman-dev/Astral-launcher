import de from "./locales/de.json";
import fr from "./locales/fr.json";
import es from "./locales/es.json";
import pl from "./locales/pl.json";
import uk from "./locales/uk.json";
import ja from "./locales/ja.json";
import ru from "./locales/ru.json";
import en from "./locales/en.json";
import versions from "./releases.json";
import { invoke, isTauri } from "@tauri-apps/api/core";
export const languages = { ru, en, de, fr, es, pl, uk, ja };
export type Key = keyof typeof ru;
export type T = typeof ru;
export const loaders = ["Vanilla", "Fabric", "Forge", "NeoForge"] as const;
export type Instance = {
  id: string;
  name: string;
  version: string;
  loader: (typeof loaders)[number];
  favorite: boolean;
  cover?: number;
  last?: number;
  description?: string;
};
export type Account = { id: string; name: string };
export const palettes = {
  dark: {
    name: "Astral Dark",
    bg: "#0A0A0D",
    surface: "#1C1C24",
    accent: "#A497FF",
  },
  light: {
    name: "Astral Light",
    bg: "#F6F6FA",
    surface: "#FFFFFF",
    accent: "#7658E8",
  },
  obsidian: {
    name: "Obsidian",
    bg: "#050505",
    surface: "#141414",
    accent: "#9582BE",
  },
  aurora: {
    name: "Aurora",
    bg: "#071C21",
    surface: "#102A30",
    accent: "#72E3C5",
  },
} as const;
export type Theme = keyof typeof palettes;
export const defaults = {
  theme: "dark" as Theme,
  speed: 1,
  dense: false,
  notifyUpdates: false,
  language: "ru" as keyof typeof languages,
  client: "",
  ram: 4096,
  java: "",
  jvm: "",
  width: 1280,
  height: 720,
  fullscreen: false,
  motion: true,
  compact: false,
  accent: "#A497FF",
  remember: false,
};
export type Settings = typeof defaults;
export type Config = {
  instances: Instance[];
  accounts: Account[];
  selected: string;
  account: string;
  settings: Settings;
};
export const initial = (client = "", version = versions[0]): Config => {
  const id = crypto.randomUUID();
  return {
    instances: [
      { id, name: "Minecraft", version, loader: "Vanilla", favorite: false },
    ],
    accounts: [],
    selected: id,
    account: "",
    settings: { ...defaults, client },
  };
};
export type Page =
  | "home"
  | "library"
  | "catalog"
  | "downloads"
  | "accounts"
  | "settings"
  | "studio"
  | "mesh"
  | "cosmetics"
  | "outfits"
  | "texture"
  | "themes"
  | "history"
  | "backups"
  | "profiles"
  | "addons"
  | "logs"
  | "about";
export type Kind = "mod" | "resourcepack" | "shader";
export type Hit = {
  project_id: string;
  title: string;
  description: string;
  icon_url: string;
  downloads?: number;
  author?: string;
};
export type Update = {
  file: string;
  hash: string;
  project: string;
  installed: string;
  release?: string;
  version?: string;
  matched: boolean;
};
export type Task = {
  update?: Update;
  id: string;
  op: "play" | "verify" | "install";
  instance: Instance;
  project?: string;
  name: string;
  kind?: Kind;
  state: "queue" | "running" | "paused" | "completed" | "cancelled" | "failed";
  error?: string;
};
export type Entry = { time: string; key: Key; detail: string };
export type Progress = { stage: Key; n: number; total: number };
export type Info = {
  config: Config | null;
  dir: string;
  client: string;
  os: string;
};
export const desktop = isTauri();
const mutations = new Set<Promise<unknown>>();
const writes = new Set([
  "worldBackup",
  "worldRestore",
  "worldDelete",
  "import",
  "export",
  "importAddon",
  "removeAddon",
  "savePacks",
  "toggleMods",
  "toggle",
  "remove",
  "bridgeApply",
  "bridgeRemove",
  "creativeExport",
  "atelierRecover",
  "forget",
  "backup",
]);
export async function finishWrites() {
  while (mutations.size) await Promise.allSettled([...mutations]);
}
export const call = async <R = unknown>(
  op: string,
  data: unknown = {},
): Promise<R> => {
  if (desktop) {
    const operation = invoke<R>("request", { op, data });
    if (!writes.has(op)) return operation;
    mutations.add(operation);
    try {
      return await operation;
    } finally {
      mutations.delete(operation);
    }
  }
  if (op === "load")
    return {
      config: JSON.parse(localStorage.getItem("config") || "null"),
      dir: "",
      client: "",
      os: "",
    } as R;
  if (op === "previous")
    return JSON.parse(localStorage.getItem("previous") || "null") as R;
  if (op === "restore") {
    const previous = localStorage.getItem("previous");
    if (!previous || JSON.stringify(data) !== previous)
      throw new Error("unsupported");
    localStorage.setItem(
      "unreadable-" + crypto.randomUUID(),
      localStorage.getItem("config") || "",
    );
    localStorage.setItem("config", previous);
    return null as R;
  }
  if (op === "save") {
    const old = localStorage.getItem("config");
    const next = JSON.stringify(data);
    if (old && next !== old) localStorage.setItem("previous", old);
    localStorage.setItem("config", next);
    return null as R;
  }
  if (op === "versions") return versions as R;
  if (op === "remove" || op === "list") return [] as R;
  throw new Error("desktop");
};
export const change = (mode: number) => invoke("control", { mode });
export const busy = (task: Task) =>
  ["running", "paused", "queue"].includes(task.state);
export function upsert(c: Config, p: Instance): Config {
  return {
    ...c,
    selected: p.id,
    instances: c.instances.some((i) => i.id === p.id)
      ? c.instances.map((i) => (i.id === p.id ? p : i))
      : [...c.instances, p],
  };
}
export function remove(c: Config, id: string): Config {
  const instances = c.instances.filter((p) => p.id !== id);
  return {
    ...c,
    instances,
    selected: id === c.selected ? instances[0]?.id || "" : c.selected,
  };
}
export const order = (items: Instance[]) =>
  [...items].sort(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) || (b.last || 0) - (a.last || 0),
  );
export function validate(data: Config): Config {
  const invalid = (): never => {
    throw new Error("unsupported");
  };
  if (
    !data ||
    !Array.isArray(data.instances) ||
    !Array.isArray(data.accounts) ||
    !Object.hasOwn(languages, data.settings?.language)
  )
    return invalid();
  const settings = { ...defaults, ...data.settings };
  if (
    Object.entries(defaults).some(
      ([k, v]) => typeof settings[k as keyof Settings] !== typeof v,
    ) ||
    !Object.hasOwn(palettes, settings.theme) ||
    !Number.isFinite(settings.speed) ||
    settings.speed < 0.25 ||
    settings.speed > 2 ||
    !/^#[0-9a-f]{6}$/i.test(settings.accent) ||
    !Number.isInteger(settings.ram) ||
    settings.ram < 1024 ||
    settings.ram > 65536 ||
    [settings.width, settings.height].some(
      (v) => !Number.isInteger(v) || v < 320 || v > 16384,
    )
  )
    return invalid();
  const instanceIds = new Set<string>();
  for (const i of data.instances) {
    if (
      !i ||
      !loaders.includes(i.loader) ||
      typeof i.id !== "string" ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(i.id) ||
      instanceIds.has(i.id) ||
      typeof i.name !== "string" ||
      !i.name.trim() ||
      (i.description !== undefined &&
        (typeof i.description !== "string" || i.description.length > 500)) ||
      typeof i.version !== "string" ||
      !/^[0-9]+(\.[0-9]+)+$/.test(i.version) ||
      typeof i.favorite !== "boolean" ||
      (i.cover !== undefined && ![0, 1, 2].includes(i.cover)) ||
      (i.last !== undefined && !Number.isFinite(i.last))
    )
      return invalid();
    instanceIds.add(i.id);
  }
  const accountIds = new Set<string>();
  for (const a of data.accounts) {
    if (
      !a ||
      typeof a.id !== "string" ||
      !/^[0-9a-f]{32}$/i.test(a.id) ||
      accountIds.has(a.id) ||
      typeof a.name !== "string" ||
      !a.name.trim() ||
      Object.keys(a).some((k) => k !== "name" && k !== "id")
    )
      return invalid();
    accountIds.add(a.id);
  }
  if (
    (instanceIds.size
      ? !instanceIds.has(data.selected)
      : data.selected !== "") ||
    (data.account !== "" && !accountIds.has(data.account))
  )
    return invalid();
  return { ...data, settings };
}
export function describe(e: unknown, t: T) {
  const s = e instanceof Error ? e.message : String(e);
  if (s.startsWith("Checksum mismatch")) return t.badHash;
  if (s.endsWith(" · Timeout")) return t.timeout + " " + s.split(" · ")[0];
  if (s.endsWith(" · Network error"))
    return t.networkError + " " + s.split(" · ")[0];
  return Object.hasOwn(t, s) ? t[s as Key] : s.slice(0, 600);
}
export const fmt = (n: number) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(2) + " GB"
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + " MB"
      : (n / 1024).toFixed(1) + " KB";
export type Action = (action: Key, p: Instance) => void;
export { versions };
