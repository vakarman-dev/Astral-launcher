import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { packItem, unpackItem } from "../src/beyond/portable";
import { decodeTheme } from "../src/beyond/themes";

function example(name: string) {
  return JSON.parse(
    readFileSync(new URL("../docs/examples/" + name, import.meta.url), "utf-8"),
  );
}

describe("Documents supplied with the release", () => {
  it("imports the illustrated hat, assigns local IDs and preserves its geometry in a round trip", async () => {
    const polaris = await unpackItem(example("polaris.astralcosmetic"));
    expect(polaris.id).not.toBe("polaris");
    expect(polaris.slot).toBe("hat");
    expect(polaris.parts).toHaveLength(5);
    const copy = await unpackItem(packItem(polaris));
    expect(copy.id).not.toBe(polaris.id);
    expect(copy.parts).toEqual(polaris.parts);
  });
  it("imports the theme without changing game preferences", async () => {
    const borealis = example("borealis.astraltheme");
    borealis.appearance.java = "untrusted";
    const { style, wallpaper } = await decodeTheme(borealis);
    expect(style.theme).toBe("aurora");
    expect(style.speed).toBe(0.9);
    expect(style).not.toHaveProperty("java");
    expect(wallpaper).toBe("");
  });
});
