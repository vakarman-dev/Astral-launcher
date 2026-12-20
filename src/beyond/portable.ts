import { check, normalize, pngHeader, dimensions } from "./media";
import {
  slots,
  type Local,
  type Atelier,
  type Cosmetic,
  type Look,
  type Vec,
  type Piece,
  type Outfit,
} from "../studio/types";
import { desktop, call } from "../model";

export function object(x: unknown): asserts x is Record<string, unknown> {
  check(x && typeof x === "object" && !Array.isArray(x));
}
function text(x: unknown, max = 48) {
  check(
    typeof x === "string" &&
      x.trim().length > 0 &&
      x.length <= max &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x),
  );
  return x.trim();
}
function id(x: unknown) {
  const s = text(x, 64);
  check(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s));
  return s;
}
export function range(x: unknown, min: number, max: number): number {
  check(typeof x === "number" && Number.isFinite(x) && x >= min && x <= max);
  return x;
}
function vector(x: unknown, min: number, max: number): Vec {
  check(Array.isArray(x) && x.length === 3);
  return x.map((f) => range(f, min, max)) as Vec;
}
export function color(c: unknown) {
  check(typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c));
  return c;
}
export function geometry(o: unknown, w = 0): Piece[] {
  check(Array.isArray(o) && o.length > 0 && o.length <= 96);
  return o.map((p) => {
    object(p);
    const part: Piece = {
      center: vector(p.center, -40, 40),
      size: vector(p.size, 0.05, 48),
      color: color(p.color),
    };
    if (p.rotation) part.rotation = vector(p.rotation, -360, 360);
    if (p.uv) {
      check(
        Array.isArray(p.uv) &&
          p.uv.length === 4 &&
          p.uv.every(Number.isInteger),
      );
      const [a, b, c, d] = p.uv;
      check(a >= 0 && b >= 0 && c > 0 && d > 0 && a + c <= w && b + d <= w);
      part.uv = [a, b, c, d];
    }
    return part;
  });
}
function pngUrl(value: unknown) {
  check(
    typeof value === "string" &&
      value.startsWith("data:image/png;base64,") &&
      value.length <= 180000,
  );
  return value;
}
export async function decodeCosmetic(
  o: unknown,
  external = true,
): Promise<Cosmetic> {
  object(o);
  const slot = slots.find((s) => s === o.slot);
  check(slot);
  const c: Cosmetic = {
    id: external ? crypto.randomUUID() : id(o.id),
    slot,
    name: text(o.name),
  };
  let w = 0;
  if (o.texture || slot === "skin" || slot === "cape") {
    const url = pngUrl(o.texture);
    c.texture = external ? await normalize(url, slot) : url;
    const b = atob(c.texture.slice(22, 70));
    const [width, height] = pngHeader(
      Uint8Array.from(b, (v) => v.charCodeAt(0)),
    );
    dimensions(width, height, slot);
    w = width;
  }
  if (slot !== "skin" && slot !== "cape") {
    check(o.anchor === "head" || o.anchor === "body");
    c.anchor = o.anchor;
    c.parts = geometry(o.parts, w);
  }
  return c;
}
export function decodeLook(o: unknown, items: Cosmetic[]): Look {
  object(o);
  object(o.items);
  object(o.transforms);
  check(typeof o.slim === "boolean");
  const look: Look = { slim: o.slim, items: {}, transforms: {} };
  for (const slot of slots) {
    const item = o.items[slot];
    if (!item) continue;
    check(items.some((c) => c.id === item && c.slot === slot));
    look.items[slot] = id(item);
    const t = o.transforms[slot];
    if (t && slot !== "skin") {
      object(t);
      look.transforms[slot] = {
        position: vector(t.position, -24, 24),
        rotation: vector(t.rotation, -360, 360),
        scale: vector(t.scale, 0.1, 4),
      };
    }
  }
  return look;
}
export function packLook(
  name: string,
  look: Look,
  items: Cosmetic[],
  avatar?: string,
  preview?: string,
) {
  const kind = avatar === undefined ? "outfit" : "profile";
  return {
    format: "astral." + kind,
    v: 1,
    name,
    avatar,
    look,
    items: items.filter((i) => look.items[i.slot] === i.id),
    preview,
  };
}
export function packItem(item: Cosmetic) {
  return { format: "astral.cosmetic", v: 1, item };
}
export async function unpackItem(value: unknown) {
  object(value);
  check(value.format === "astral.cosmetic" && value.v === 1);
  return decodeCosmetic(value.item);
}
function key(c: Cosmetic) {
  // Interchange objects can have arbitrary key order (including serde_json output).
  return JSON.stringify([
    c.name,
    c.slot,
    c.anchor,
    c.texture,
    c.parts?.map((p) => [p.center, p.size, p.color, p.rotation, p.uv]),
  ]);
}
export async function unpackLook(
  value: unknown,
  kind: "outfit" | "profile",
  library: Cosmetic[],
) {
  object(value);
  check(value.format === "astral." + kind && value.v === 1);
  const name = text(value.name, kind === "profile" ? 24 : 48);
  const avatar =
    kind === "profile" && value.avatar
      ? await normalize(pngUrl(value.avatar), "avatar")
      : "";
  check(Array.isArray(value.items) && value.items.length <= slots.length);
  const included: Cosmetic[] = [],
    extra: Cosmetic[] = [];
  const matches = new Map<string, string>();
  for (const entry of value.items) {
    object(entry);
    const old = id(entry.id);
    const c = await decodeCosmetic(entry);
    check(!matches.has(old) && !included.some((i) => i.slot === c.slot));
    included.push({ ...c, id: old });
    const match = library.find((i) => key(i) === key(c));
    if (!match) extra.push(c);
    matches.set(old, match?.id ?? c.id);
  }
  const look = decodeLook(value.look, included);
  for (const i of included) {
    check(look.items[i.slot] === i.id);
    look.items[i.slot] = matches.get(i.id)!;
  }
  return { name, avatar, look, extra };
}
export async function decodeStore(
  value: unknown,
  base: Cosmetic[],
): Promise<Atelier> {
  object(value);
  const {
    v,
    profiles,
    active,
    guest,
    outfits,
    cosmetics,
    favorites,
    wallpaper,
  } = value;
  check(
    v === 1 &&
      typeof wallpaper === "string" &&
      (!wallpaper ||
        /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(wallpaper)),
  );
  check(
    Array.isArray(profiles) &&
      Array.isArray(outfits) &&
      Array.isArray(favorites) &&
      Array.isArray(cosmetics),
  );
  const custom = await Promise.all(
    cosmetics.map((i) => decodeCosmetic(i, false)),
  );
  const all = base.concat(custom);
  const read = (x: unknown): Outfit => {
    object(x);
    return { id: id(x.id), name: text(x.name), look: decodeLook(x.look, all) };
  };
  const locals: Local[] = profiles.map((p) => {
    object(p);
    return {
      ...read(p),
      avatar: p.avatar ? pngUrl(p.avatar) : "",
      created: range(p.created, 0, 9e15),
      instance: p.instance ? id(p.instance) : "",
    };
  });
  const sets = outfits.map(read);
  const ids = [...locals, ...sets, ...all].map((a) => a.id);
  check(ids.length === new Set(ids).size);
  check(
    typeof active === "string" &&
      (!active || locals.some((x) => x.id === active)),
  );
  return {
    v,
    profiles: locals,
    active,
    guest: decodeLook(guest, all),
    cosmetics: custom,
    outfits: sets,
    wallpaper,
    favorites: favorites.map(id),
  };
}
// Browser development builds use a private IndexedDB database with the same JSON shape.
async function storage(value?: Atelier) {
  if (desktop) return call(value ? "atelierSave" : "atelierLoad", value);
  if (typeof indexedDB === "undefined") return null;
  return new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open("astral-library", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("data");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        transaction = db.transaction("data", value ? "readwrite" : "readonly");
      const store = transaction.objectStore("data");
      const op = value ? store.put(value, "studio") : store.get("studio");
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
      transaction.oncomplete = () => {
        db.close();
        resolve(op.result);
      };
    };
  });
}
export async function loadStore(base: Cosmetic[]) {
  const v = await storage();
  return v == null ? null : decodeStore(v, base);
}
export function saveStore(value: Atelier) {
  return storage(value);
}
