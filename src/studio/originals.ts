import type { Cosmetic, Piece, Slot, Vec } from "./types";

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  return g;
}

function fabric(width: number, height: number) {
  const g = canvas(width, height);
  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  return { g, fill };
}
type Palette = [string, string, string, string, string, string, string, string];
// Deterministic original 64px skins. Unused UV regions stay transparent.
function skin([hair, shadow, sheen, iris, gem, coat, trim, silver]: Palette) {
  const { g, fill: f } = fabric(64, 64);
  const skin = "#ffe4d7",
    blush = "#f6bfbe",
    ink = "#1a192d",
    white = "#fffaff";
  const digit = (x: number, y: number) => (x * 23 + y * 13 + x * y * 17) % 11;
  function block(
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    c: string,
  ) {
    f(x + d, y, w * 2, d, c);
    f(x, y + d, (w + d) * 2, h, c);
  }
  block(0, 0, 8, 8, 8, hair);
  for (let i = 0; i < 32; i++) {
    const len = 2 + (digit(i, 9) % 5);
    f(i, 16 - len, 1, len, digit(i, 4) < 7 ? shadow : sheen);
    f(i, 8 + (digit(i, 3) % 3), 1, 1, digit(i, 4) < 6 ? sheen : hair);
    if (i > 7 && i < 16)
      f(i, 1 + (digit(i, 5) % 5), 1, 2, i % 3 ? sheen : shadow);
  }
  f(9, 11, 6, 5, skin);
  f(8, 13, 8, 2, blush);
  f(10, 12, 4, 4, skin);
  f(8, 15, 1, 1, shadow);
  f(15, 15, 1, 1, shadow);
  for (const x of [9, 13]) {
    f(x, 12, 2, 3, white);
    f(x, 12, 2, 1, ink);
    f(x === 9 ? 10 : 13, 13, 1, 2, iris);
    f(x === 9 ? 10 : 13, 14, 1, 1, gem);
  }
  f(8, 11, 1, 2, hair);
  f(15, 11, 1, 2, hair);
  f(11, 10, 2, 2, hair);
  // Separate fringe and side locks, no opaque box hiding the face.
  f(40, 0, 16, 8, hair);
  f(32, 8, 32, 2, hair);
  for (let x = 32; x < 64; x++) {
    let h = 2 + (digit(x, 4) % 6);
    if (x >= 40 && x < 48) h = [7, 4, 3, 5, 4, 2, 4, 7][x - 40];
    f(x, 8, 1, h, x % 3 === 0 ? shadow : hair);
    if (h > 1) f(x, 9, 1, 1, sheen);
    if (x % 4 === 0) f(x, 7 + h, 1, 1, shadow);
  }
  f(42, 8, 1, 2, sheen);
  f(44, 8, 1, 3, sheen);
  f(40, 13, 1, 3, hair);
  f(47, 12, 1, 3, hair);
  for (const [x, y] of [
    [4, 16],
    [20, 48],
  ]) {
    block(x - 4, y, 4, 12, 4, coat);
    f(x - 4, y + 4, 16, 2, ink);
    f(x, y + 6, 1, 3, trim);
    f(x + 3, y + 8, 1, 2, ink);
    f(x - 4, y + 10, 16, 1, trim);
    f(x, y + 10, 3, 1, silver);
    f(x - 4, y + 11, 16, 4, ink);
    f(x - 4, y + 15, 16, 1, silver);
    f(x, y + 13, 2, 1, coat);
    f(x + 3, y + 14, 1, 1, trim);
  }
  block(16, 16, 8, 12, 4, coat);
  f(16, 20, 24, 1, trim);
  f(16, 29, 24, 3, ink);
  for (const x of [20, 27]) {
    f(x, 20, 1, 10, silver);
    f(x, 21, 1, 2, trim);
    f(x, 28, 1, 3, gem);
  }
  f(22, 20, 4, 1, ink);
  f(23, 21, 2, 1, gem);
  f(23, 22, 2, 1, silver);
  f(23, 23, 1, 4, trim);
  f(24, 23, 1, 5, ink);
  f(16, 27, 24, 1, ink);
  f(23, 27, 2, 1, gem);
  f(16, 31, 24, 1, trim);
  f(16, 36, 24, 1, silver);
  f(20, 37, 2, 1, silver);
  f(26, 37, 2, 1, silver);
  f(20, 38, 1, 5, trim);
  f(27, 38, 1, 5, trim);
  f(16, 46, 24, 1, trim);
  f(34, 22, 4, 1, trim);
  f(35, 21, 2, 4, silver);
  for (const [x, y] of [
    [40, 16],
    [32, 48],
  ]) {
    block(x, y, 4, 12, 4, coat);
    f(x, y + 4, 16, 2, trim);
    f(x + 4, y + 4, 3, 1, silver);
    f(x, y + 7, 16, 1, ink);
    f(x, y + 10, 16, 1, silver);
    f(x, y + 11, 16, 2, trim);
    f(x, y + 13, 16, 3, ink);
    f(x + 4, y + 13, 2, 1, gem);
    f(x + 4, y + 15, 3, 1, coat);
    f(x, y + 14, 2, 1, trim);
  }
  f(21, 24, 1, 3, ink);
  f(26, 24, 1, 3, ink);
  f(23, 26, 2, 2, silver);
  f(23, 27, 1, 1, iris);
  f(24, 27, 1, 1, gem);
  f(22, 28, 4, 1, coat);
  f(21, 29, 1, 3, trim);
  f(26, 29, 1, 3, trim);
  for (const [x, y] of [
    [40, 32],
    [48, 48],
  ]) {
    f(x, y + 5, 16, 1, silver);
    f(x + 4, y + 6, 3, 1, gem);
    f(x, y + 9, 16, 1, ink);
    f(x + 4, y + 9, 1, 1, trim);
    f(x, y + 12, 16, 1, iris);
    f(x + 6, y + 12, 1, 1, silver);
  }
  return g.canvas.toDataURL();
}
function cape(c: string, d: string, light: string) {
  const { g, fill: f } = fabric(64, 32);
  f(1, 0, 20, 1, c);
  f(0, 1, 22, 16, c);
  for (const x of [1, 12]) {
    f(x, 1, 10, 1, light);
    for (let i = 0; i < 10; i++) {
      const n = Math.abs(5 - i);
      f(x + i, 2, 1, 15, n > 3 ? d : c);
      if (i % 3 === 0) f(x + i, 12, 1, 4, d);
      f(x + i, 16 - n, 1, n + 1, d);
      f(x + i, 15 - n, 1, 1, light);
    }
    for (let i = 0; i < 4; i++) {
      f(x + 4 - i, 4 + i * 2, 2, 2, light);
      f(x + 5 + i, 4 + i * 2, 1, 2, i > 1 ? d : light);
    }
    f(x + 3, 8, 5, 1, light);
    f(x + 7, 7, 2, 1, light);
    f(x + 1, 3, 1, 1, light);
    f(x + 8, 12, 1, 1, light);
  }
  return g.canvas.toDataURL();
}
const cube = (center: Vec, size: Vec, color: string, z = 0): Piece => ({
  center,
  size,
  color,
  rotation: [0, 0, z],
});
function crown(a: string, b: string, c: string) {
  const parts: Piece[] = [];
  for (const side of [-1, 1]) {
    parts.push(
      cube([0, -4, 4.35 * side], [9, 1.15, 0.85], a),
      cube([4.3 * side, -4, 0], [0.85, 1.15, 8.5], b),
    );
    for (let i = -2; i <= 2; i++) {
      const h = i === 0 ? 3.5 : i % 2 === 0 ? 2.45 : 1.55;
      const x = 2 * i;
      parts.push(
        cube(
          [x, -4 - h / 2, 4.45 * side],
          [1.15, h, 0.85],
          i % 2 === 0 ? b : a,
          -i * 6,
        ),
      );
      parts.push(cube([x * 1.1, -4 - h, 4.5 * side], [0.84, 0.84, 0.9], c, 45));
    }
  }
  parts.push(cube([0, -4.65, 5], [1.55, 1.55, 0.65], c, 45));
  return parts;
}
function wings(base: string, mid: string, tip: string) {
  const parts: Piece[] = [];
  for (const i of [-1, 1]) {
    parts.push(cube([7 * i, -4.7, -4.4], [2.5, 12, 1.8], base, i * 53));
    const rows = [
      [6.8, 2.4, 6.6, 38],
      [8.4, 0.65, 9.3, 47],
      [10.45, -1.7, 10.6, 55],
      [11.45, -4.2, 12.7, 58],
      [11.68, -6.53, 14.2, 59],
    ];
    rows.forEach(([x, y, len, r], k) => {
      const sn = Math.sin((r * Math.PI) / 180),
        cs = Math.cos((r * Math.PI) / 180);
      const z = -4.8 + k * 0.16;
      const feather = (
        distance: number,
        height: number,
        width: number,
        color: string,
        depth: number,
      ) => {
        parts.push(
          cube(
            [(x + sn * distance) * i, y - cs * distance, z + depth],
            [width, height, 1.36],
            color,
            i * r,
          ),
        );
      };
      feather(0, len, 2.48, base, 0);
      feather(len * 0.17, len * 0.65, 2.12, mid, 0.28);
      feather(len * 0.37, len * 0.3, 1.78, tip, 0.45);
      feather(len * 0.51, len * 0.12, 1.17, tip, 0.5);
      feather(-len * 0.18, len * 0.19, 1.25, tip, 0.51);
    });
    parts.push(cube([5.4 * i, -2.36, -3.15], [2.5, 10, 1.45], base, i * 36));
    parts.push(cube([7.4 * i, -4.36, -2.85], [1.68, 6.45, 1.45], mid, i * 42));
    parts.push(cube([8.2 * i, -5.45, -2.42], [1, 3.8, 1.15], tip, i * 42));
  }
  return parts;
}
export function originals(): Cosmetic[] {
  const model = (
    id: string,
    name: string,
    slot: Slot,
    parts: Piece[],
    anchor: Cosmetic["anchor"] = "head",
  ): Cosmetic => ({ id, name, slot, anchor, parts });
  const black = "#272638",
    violet = "#8457df",
    mauve = "#ba98ff",
    crystal = "#f1ecff",
    silver = "#c8c4de";
  return [
    {
      id: "lune",
      name: "Astral",
      slot: "skin",
      texture: skin([
        "#deddf2",
        "#aaa8d0",
        "#fffaff",
        "#5933b7",
        "#b88bff",
        black,
        violet,
        silver,
      ]),
    },
    {
      id: "night",
      name: "Nightfall",
      slot: "skin",
      texture: skin([
        "#28263b",
        "#181725",
        "#474762",
        "#543ba0",
        "#986fff",
        "#242334",
        "#5f4885",
        "#9f99ae",
      ]),
    },
    {
      id: "snow",
      name: "Snowline",
      slot: "skin",
      texture: skin([
        "#d5e6ff",
        "#8fa4d1",
        "#f2faff",
        "#2288c4",
        "#69dbff",
        "#283556",
        "#47a5db",
        "#ddf7ff",
      ]),
    },
    {
      id: "ember",
      name: "Ember",
      slot: "skin",
      texture: skin([
        "#512e3a",
        "#3e2336",
        "#873e46",
        "#8c470f",
        "#ffbd58",
        "#321f32",
        "#cc5640",
        "#ffc68e",
      ]),
    },
    {
      id: "amethyst",
      name: "Astral Cape",
      slot: "cape",
      texture: cape("#392860", "#7450b1", crystal),
    },
    {
      id: "void",
      name: "Void Cape",
      slot: "cape",
      texture: cape("#211b35", "#472d6d", "#ad76ff"),
    },
    {
      id: "sol",
      name: "Starlight Cape",
      slot: "cape",
      texture: cape("#e3dbfc", "#9e78ed", "#6948c1"),
    },
    model(
      "corona",
      "Astral Crown",
      "hat",
      crown("#6438bf", "#a16bea", "#efe6ff"),
    ),
    model(
      "eclipse",
      "Void Crown",
      "hat",
      crown("#322152", "#69469e", "#c790ff"),
    ),
    model(
      "lunar",
      "Lunar Crown",
      "hat",
      crown("#c29568", "#fbd997", "#fffbe8"),
    ),
    model(
      "starlight",
      "Astral Wings",
      "wings",
      wings("#7948ce", mauve, crystal),
      "body",
    ),
    model(
      "frost",
      "Luminous Wings",
      "wings",
      wings("#709de9", "#bae0ff", "#f6fcff"),
      "body",
    ),
    model(
      "jade",
      "Aurora Wings",
      "wings",
      wings("#2c9b9f", "#61ebc9", "#ceffef"),
      "body",
    ),
    model(
      "halo",
      "Star Halo",
      "hat",
      Array.from({ length: 16 }, (_, i) =>
        cube(
          [
            5.6 * Math.cos((i * Math.PI) / 8),
            -6.1,
            5.6 * Math.sin((i * Math.PI) / 8),
          ],
          [2.4, 0.6, 1.5],
          i % 2 ? mauve : crystal,
        ),
      ).map((p, i) => ({ ...p, rotation: [0, 90 - i * 22.5, 0] })),
    ),
    model("goggles", "Nebula", "glasses", [
      cube([0, 0.92, 4.89], [8.8, 0.5, 0.5], black),
      ...[-1, 1].flatMap((i) => [
        cube([2.25 * i, 1.1, 4.86], [3.6, 2.4, 0.6], black),
        cube([2.25 * i, 1.16, 5.21], [2.9, 1.62, 0.36], violet),
        cube([2.65 * i, 0.72, 5.45], [1.25, 0.45, 0.2], mauve),
        cube([4.42 * i, 0.52, 1.5], [0.5, 0.5, 6.8], black),
      ]),
    ]),
    model("veil", "Dusk", "mask", [
      cube([0, 2.85, 4.57], [7, 2.3, 0.85], black),
      cube([0, 2.6, 5.1], [3, 1.9, 0.45], "#47425c"),
      cube([0, 2.7, 5.42], [0.98, 0.98, 0.46], mauve, 45),
      ...[-1, 1].map((i) => cube([4.3 * i, 2, 1.1], [0.5, 0.6, 6.85], black)),
    ]),
    model(
      "traveler",
      "Traveler",
      "pack",
      [
        cube([0, -0.8, -4.6], [7, 9, 4], black),
        cube([0, -3.7, -5.7], [7.6, 2.7, 3.3], violet),
        cube([0, 1.28, -7], [6.36, 3.35, 1.5], "#615286"),
        cube([0, -2, -7.3], [1.7, 1.7, 0.8], mauve, 45),
        ...[-1, 1].flatMap((i) => [
          cube([i * 3, -5.75, -0.8], [1.2, 1.7, 8], black),
          cube([i * 3, -1.7, 2.58], [1.2, 7, 0.8], black),
          cube([i * 3, 0, 3.1], [1.38, 1.2, 0.46], silver),
        ]),
      ],
      "body",
    ),
    model(
      "scarf",
      "Explorer Scarf",
      "accessory",
      [
        cube([0, -5.33, 0], [9.6, 3, 9.12], violet),
        cube([0, -6.45, 0.23], [10.06, 0.85, 9.3], "#a189ea"),
        cube([2.8, -1.87, 3.26], [2.56, 6, 0.83], violet, -8),
        cube([3.2, 0.88, 3.46], [2.63, 1.1, 0.9], mauve, -8),
      ],
      "body",
    ),
    model("audio", "Orbit Audio", "accessory", [
      cube([0, -4.86, 0], [9.8, 0.95, 2], black),
      ...[-1, 1].flatMap((i) => [
        cube([4.8 * i, -2, 0], [0.98, 5.4, 1.8], black),
        cube([5.1 * i, 0.6, 0], [1.85, 4.3, 4], violet),
        cube([6.17 * i, 0.6, 0], [0.64, 3, 3], black),
        cube([6.58 * i, 0.6, 0], [0.34, 1.7, 1.7], mauve),
      ]),
    ]),
  ];
}
