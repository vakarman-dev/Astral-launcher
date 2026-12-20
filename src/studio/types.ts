// Public, non-executable interchange model. Positions use skin pixels.
export const slots = [
  "skin",
  "cape",
  "wings",
  "hat",
  "mask",
  "glasses",
  "pack",
  "accessory",
] as const;
export type Slot = (typeof slots)[number];
export type Vec = [number, number, number];
export type Transform = { position: Vec; rotation: Vec; scale: Vec };
export const identity = (): Transform => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
});
export type Piece = {
  center: Vec;
  size: Vec;
  color: string;
  rotation?: Vec;
  uv?: [number, number, number, number];
};
export type Cosmetic = {
  id: string;
  slot: Slot;
  name: string;
  texture?: string;
  anchor?: "head" | "body";
  parts?: Piece[];
};
export type Look = {
  slim: boolean;
  items: Partial<Record<Slot, string>>;
  transforms: Partial<Record<Slot, Transform>>;
};
export const defaultLook = (): Look => ({
  slim: false,
  items: { skin: "lune", cape: "amethyst", wings: "starlight", hat: "corona" },
  transforms: {},
});
export type Outfit = { id: string; name: string; look: Look };
export type Local = {
  id: string;
  name: string;
  avatar: string;
  created: number;
  look: Look;
  instance: string;
};
export type Atelier = {
  v: 1;
  profiles: Local[];
  active: string;
  guest: Look;
  favorites: string[];
  cosmetics: Cosmetic[];
  outfits: Outfit[];
  wallpaper: string;
};
export function fresh(): Atelier {
  return {
    v: 1,
    profiles: [],
    active: "",
    guest: defaultLook(),
    favorites: [],
    cosmetics: [],
    outfits: [],
    wallpaper: "",
  };
}
export function equip(look: Look, slot: Slot, id?: string): Look {
  const items = { ...look.items },
    transforms = { ...look.transforms };
  if (id) items[slot] = id;
  else delete items[slot];
  if (id !== look.items[slot]) delete transforms[slot];
  return { ...look, items, transforms };
}
export function wear(a: Atelier, look: Look): Atelier {
  return a.active
    ? {
        ...a,
        profiles: a.profiles.map((p) =>
          p.id === a.active ? { ...p, look } : p,
        ),
      }
    : { ...a, guest: look };
}
export function removeCosmetic(a: Atelier, id: string): Atelier {
  const slot = a.cosmetics.find((c) => c.id === id)?.slot;
  if (!slot) return a;
  const strip = (look: Look) =>
    look.items[slot] === id ? equip(look, slot) : look;
  return {
    ...a,
    guest: strip(a.guest),
    profiles: a.profiles.map((p) => ({ ...p, look: strip(p.look) })),
    outfits: a.outfits.map((o) => ({ ...o, look: strip(o.look) })),
    cosmetics: a.cosmetics.filter((c) => c.id !== id),
    favorites: a.favorites.filter((f) => f !== id),
  };
}
export type Pose = "idle" | "walk" | "run" | "flight" | "stand" | "spin";
export const poses: Pose[] = ["idle", "walk", "run", "flight", "stand", "spin"];
export type Scene = {
  yaw: number;
  pitch: number;
  zoom: number;
  dx: number;
  dy: number;
  image?: string;
  theme?: import("../model").Theme;
  grid: boolean;
  background: "stage" | "plain" | "sky" | "transparent" | "custom";
  color: string;
  light: number;
  direction: number;
  pose: Pose;
  speed: number;
  blend: number;
  playing: boolean;
};
export const stage = (playing = false): Scene => ({
  yaw: -0.38,
  pitch: 0.11,
  zoom: 1,
  dx: 0,
  dy: 0,
  grid: true,
  background: "stage",
  color: "#36384e",
  light: 1,
  direction: -0.52,
  pose: "idle",
  speed: 1,
  blend: 1,
  playing,
});
