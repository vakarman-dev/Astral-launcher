import type { Cosmetic, Piece, Slot, Vec } from "./types";
import { pngHeader } from "../beyond/media";

export type AccessorySlot = Exclude<Slot, "skin" | "cape">;
export type Model = Cosmetic & {
  parts: Piece[];
  anchor: "head" | "body";
  slot: AccessorySlot;
};
export const modelSlots: AccessorySlot[] = [
  "hat",
  "wings",
  "mask",
  "glasses",
  "pack",
  "accessory",
];
export function asModel(c?: Cosmetic): c is Model {
  return !!(
    c?.anchor &&
    c.parts?.length &&
    c.slot !== "skin" &&
    c.slot !== "cape"
  );
}
export function design(id: string, base?: Cosmetic): Model {
  if (asModel(base))
    return { ...base, id, name: (base.name + " 2").slice(0, 48) };
  return {
    id,
    name: "",
    slot: "hat",
    anchor: "head",
    parts: [
      { center: [0, -4.65, 0], size: [8.8, 0.85, 8.8], color: "#8E72DE" },
      { center: [0, -5.7, 0], size: [6.5, 1.25, 6.5], color: "#D9CEFF" },
      {
        center: [0, -5.7, 3.55],
        size: [1.55, 1.55, 0.8],
        rotation: [0, 0, 45],
        color: "#A497FF",
      },
    ],
  };
}
export function reflect(part: Piece): Piece {
  const [x, y, z] = part.center,
    [a, b, c] = part.rotation || [0, 0, 0];
  return { ...part, center: [-x, y, z], rotation: [a, -b, -c] };
}
export function textureSize(texture?: string) {
  if (!texture) return 0;
  return pngHeader(
    Uint8Array.from(atob(texture.slice(22, 70)), (v) => v.charCodeAt(0)),
  )[0];
}
export type UV = NonNullable<Piece["uv"]>;
export function adjustUv(
  rect: UV,
  width: number,
  axis: number,
  next: number,
): UV {
  const uv = [...rect] as UV;
  uv[axis] = Math.round(next);
  for (const i of [0, 1]) {
    uv[i] = Math.max(0, Math.min(width - 1, uv[i]));
    uv[i + 2] = Math.max(1, Math.min(width - uv[i], uv[i + 2]));
  }
  return uv;
}
export function applyTexture(
  model: Model,
  texture: string,
  index: number,
): Model {
  const size = textureSize(texture),
    old = textureSize(model.texture);
  return {
    ...model,
    texture,
    parts: model.parts.map((part, n) => {
      if (!part.uv && n !== index) return part;
      const box: UV =
        part.uv && old
          ? (part.uv.map((x) => Math.round((x / old) * size)) as UV)
          : [0, 0, size, size];
      return {
        ...part,
        color: part.uv ? part.color : "#ffffff",
        uv: adjustUv(box, size, 0, box[0]),
      };
    }),
  };
}
export function addPart(
  model: Model,
  index: number,
  action: "new" | "copy" | "mirror",
): Model {
  if (model.parts.length >= 96) return model;
  const part = model.parts[index];
  const center: Vec = model.anchor === "head" ? [0, -6, 0] : [0, -3, 3];
  const next: Piece =
    action === "new"
      ? { center, size: [2, 2, 2], color: part.color }
      : action === "mirror"
        ? reflect(part)
        : {
            ...part,
            center: [
              part.center[0],
              Math.max(-40, part.center[1] - 1),
              part.center[2],
            ],
          };
  return { ...model, parts: model.parts.concat(next) };
}
