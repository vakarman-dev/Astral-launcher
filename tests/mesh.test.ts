import { it, expect } from "vitest";
import { design, reflect, adjustUv, addPart } from "../src/studio/mesh";
import {
  decodeCosmetic,
  geometry,
  packItem,
  unpackItem,
} from "../src/beyond/portable";
import { buildScene } from "../src/studio/scene";
import { stage, defaultLook, equip } from "../src/studio/types";
it("serializes an edited model and renders the restored geometry", async () => {
  const base = design("head");
  const mesh = { ...addPart(base, 2, "mirror"), name: "Orion" };
  const imported = await unpackItem(packItem(mesh));
  expect(imported.id).not.toBe(mesh.id);
  expect(imported.parts).toEqual(mesh.parts);
  expect((await decodeCosmetic(imported, false)).slot).toBe("hat");
  const look = equip(defaultLook(), "hat", imported.id);
  const built = buildScene(
    look,
    (s) => (s === "hat" ? imported : undefined),
    () => undefined,
    stage(),
    0,
  );
  expect(built.objects.length).toBe(4);
  expect(built.objects.every((o) => o.frame.o.every(Number.isFinite))).toBe(
    true,
  );
});
it("reflects a part twice and clamps the texture region to available pixels", () => {
  const piece = design("head").parts[2];
  expect(reflect(reflect(piece))).toEqual(piece);
  expect(adjustUv([0, 0, 32, 32], 32, 0, 100)).toEqual([31, 0, 1, 32]);
  expect(adjustUv([0, 0, 32, 32], 32, 3, 0)).toEqual([0, 0, 32, 1]);
  expect(() => geometry([{ ...piece, uv: [31, 0, 2, 32] }], 32)).toThrow();
  expect(() => geometry(Array(97).fill(piece))).toThrow();
});
it("never silently modifies a source accessory", () => {
  const a = design("source");
  const b = addPart(design("copy", a), 1, "copy");
  expect(a.parts).toHaveLength(3);
  expect(b.id).toBe("copy");
  expect(b.parts).toHaveLength(4);
});
