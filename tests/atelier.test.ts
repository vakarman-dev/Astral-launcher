import { describe, it, expect } from "vitest";
import {
  paint,
  read,
  flatten,
  fromTexture,
  newLayer,
  replaceLayer,
  removeLayer,
  merge,
  shiftLayer,
  rgba,
  toHex,
} from "../src/studio/pixels";
import { dimensions, pngHeader, safeName } from "../src/beyond/media";
import {
  decodeCosmetic,
  geometry,
  decodeLook,
  packLook,
  unpackLook,
  decodeStore,
} from "../src/beyond/portable";
import { initial, validate, palettes } from "../src/model";
import {
  defaultLook,
  stage,
  equip,
  removeCosmetic,
  fresh,
  type Cosmetic,
} from "../src/studio/types";
import {
  rotate,
  vec,
  buildScene,
  vertices,
  regions,
} from "../src/studio/scene";
import { appearance, decodeTheme, contrast } from "../src/beyond/themes";

const empty = () =>
  fromTexture("Base", { w: 8, h: 8, rgba: new Uint8ClampedArray(256) });
const brush = { color: rgba("#aa44ee", 100), size: 1, mirror: false };
const sample: Cosmetic = {
  id: "hat",
  name: "Crown",
  slot: "hat",
  anchor: "head",
  parts: [{ color: "#aa11aa", center: [0, -4, 0], size: [8, 1, 8] }],
};
describe("UV editing", () => {
  it("flood respects borders, mirror and selection", () => {
    const base = empty();
    const wall = paint(base, "line", [4, 0], [4, 7], brush);
    const patch = paint(wall, "fill", [0, 0], [0, 0], {
      ...brush,
      color: rgba("#ffffff", 100),
    });
    const combined = flatten(patch);
    expect(read(combined, [0, 4])).toEqual([255, 255, 255, 255]);
    expect(read(combined, [4, 4])).toEqual(brush.color);
    expect(read(combined, [5, 4])[3]).toBe(0);
    expect(read(flatten(base), [4, 4])[3]).toBe(0);
    const a = paint(base, "pencil", [2, 3], [2, 5], { ...brush, mirror: true });
    const b = paint(a, "eraser", [2, 3], [2, 5], {
      ...brush,
      bounds: [1, 1, 3, 4],
    });
    expect(read(flatten(b), [5, 3])).toEqual(brush.color);
    expect(read(flatten(b), [2, 3])[3]).toBe(0);
    expect(read(flatten(b), [2, 5])[3]).toBe(255);
  });
  it("moves only marked pixels and preserves holes", () => {
    const a = paint(empty(), "rectangle", [0, 0], [2, 2], brush);
    const b = paint(a, "move", [0, 0], [3, 4], {
      ...brush,
      bounds: [0, 0, 2, 2],
    });
    const v = flatten(b);
    expect(read(v, [0, 0])[3]).toBe(0);
    expect(read(v, [3, 4])[3]).toBe(255);
    expect(read(v, [4, 5])[3]).toBe(0);
  });
  it("source-over blending, merge, isolation and layer bounds", () => {
    const base = paint(empty(), "fill", [2, 1], [2, 1], brush);
    const d = newLayer(base, "White");
    const e = paint(d, "pencil", [0, 0], [0, 0], {
      ...brush,
      color: rgba("#ffffff", 50),
    });
    const v = read(flatten(e), [0, 0]);
    expect(v[3]).toBe(255);
    expect(v[0]).toBeGreaterThan(170);
    expect(flatten(e)).toEqual(flatten(merge(e)));
    expect(flatten(replaceLayer(e, { visible: false }))).toEqual(flatten(base));
    expect(flatten(shiftLayer(e, -1))).toEqual(flatten(base));
    expect(removeLayer(removeLayer(e))).toEqual(base);
    expect(toHex(read(flatten(base), [7, 7]))).toBe("#aa44ee");
  });
});
describe("3D", () => {
  it("has a right-handed camera and real connected arms", () => {
    const p = vec(rotate([0, Math.PI / 2, 0]), [0, 0, 1]);
    expect(p[0]).toBeCloseTo(1);
    const skin = { w: 64, h: 64, rgba: new Uint8ClampedArray(16384) };
    const make = (thin: boolean, h = 64) =>
      buildScene(
        { ...defaultLook(), slim: thin },
        () => undefined,
        () => ({ ...skin, h }),
        stage(),
        0,
      );
    const regular = make(false),
      slim = make(true),
      legacy = make(true, 32);
    expect(regular.objects).toHaveLength(12);
    expect(legacy.objects).toHaveLength(7);
    expect(regular.objects[4].size[0]).toBe(4);
    expect(slim.objects[4].size[0]).toBe(3);
    expect(regions(regular.objects[0])?.[1]).toEqual([8, 8, 8, 8]);
    const running = buildScene(
      defaultLook(),
      () => undefined,
      () => skin,
      { ...stage(), pose: "run" },
      0.15,
    );
    expect(vertices(running.objects[4])).not.toEqual(
      vertices(regular.objects[4]),
    );
  });
});
describe("import policy", () => {
  it("accepts only exact pixel dimensions and valid PNG headers", () => {
    expect(() => pngHeader(new Uint8Array(100))).toThrow();
    for (const [w, h, kind] of [
      [64, 32, "skin"],
      [64, 64, "skin"],
      [64, 32, "cape"],
      [128, 128, "hat"],
    ] as const)
      expect(() => dimensions(w, h, kind)).not.toThrow();
    for (const [w, h, kind] of [
      [128, 128, "skin"],
      [64, 64, "cape"],
      [32, 32, "skin"],
      [64, 32, "hat"],
      [8192, 8192, "avatar"],
    ] as const)
      expect(() => dimensions(w, h, kind)).toThrow();
    expect(safeName("../bad/thing")).not.toContain("/");
    expect(safeName("CON")).toBe("Astral");
  });
  it("rejects unbounded geometry, unknown anchors, UV overflow, missing assets and transforms", async () => {
    const cube = sample.parts![0];
    for (const bad of [
      [],
      Array(97).fill(cube),
      [{ ...cube, size: [1, 1, NaN] }],
      [{ ...cube, uv: [0, 0, 99, 1] }],
      [{ ...cube, color: "url(file:)" }],
    ])
      expect(() => geometry(bad, 32)).toThrow();
    await expect(
      decodeCosmetic({ ...sample, anchor: "../game" }),
    ).rejects.toThrow();
    expect(() => decodeLook(defaultLook(), [sample])).toThrow();
    expect(() =>
      decodeLook(
        {
          slim: false,
          items: { hat: "hat" },
          transforms: { hat: { scale: [9, 10, 1] } },
        },
        [sample],
      ),
    ).toThrow();
  });
  it("restores shared geometry without duplicating and ignores unrelated identity fields", async () => {
    const look = equip(
      { slim: false, items: {}, transforms: {} },
      "hat",
      sample.id,
    );
    const exported = packLook("Night", look, [sample]);
    const x = await unpackLook(
      { ...exported, accessToken: "no", account: "0" },
      "outfit",
      [sample],
    );
    expect(x.extra).toEqual([]);
    expect(x.look).toEqual(look);
    expect(x).not.toHaveProperty("account");
    const y = await unpackLook(exported, "outfit", []);
    expect(y.extra[0].id).not.toBe(sample.id);
    expect(y.look.items.hat).toEqual(y.extra[0].id);
    const a = { ...fresh(), guest: look, cosmetics: [sample] };
    expect((await decodeStore(a, [])).cosmetics[0]).toEqual(sample);
    expect(removeCosmetic(a, sample.id).guest.items.hat).toBeUndefined();
  });
  it("upgrades old settings, validates colors and strips arbitrary fields from themes", async () => {
    const v = initial(),
      s = JSON.parse(JSON.stringify(v));
    for (const k of ["theme", "speed", "dense", "notifyUpdates"])
      delete s.settings[k];
    expect(validate(s)).toEqual(v);
    for (const palette of Object.values(palettes))
      expect(contrast(palette.accent)).toMatch(/^#/);
    const obj = {
      format: "astral.theme",
      v: 1,
      appearance: { ...appearance(v.settings), client: "bad", java: "bad" },
      wallpaper: "",
    };
    const imported = await decodeTheme(obj);
    expect(imported.style).toEqual(appearance(v.settings));
    await expect(
      decodeTheme({
        ...obj,
        appearance: { ...obj.appearance, theme: "__proto__" },
      }),
    ).rejects.toThrow();
  });
});
