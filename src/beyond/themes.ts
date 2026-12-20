import type { CSSProperties } from "react";
import { palettes, type Settings, type Theme } from "../model";
import { check, normalize } from "./media";
import { object, range, color } from "./portable";

export type Appearance = Pick<
  Settings,
  "theme" | "speed" | "accent" | "motion" | "dense" | "compact"
>;
export function appearance({
  theme,
  speed,
  accent,
  motion,
  dense,
  compact,
}: Settings): Appearance {
  return { theme, speed, accent, motion, dense, compact };
}
export function contrast(accent: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(accent.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.179 ? "#0a0a11" : "#ffffff";
}
export function themeStyle({
  theme,
  accent,
  speed,
}: Appearance): CSSProperties {
  const p = palettes[theme];
  const muted =
    contrast(accent) === (theme === "light" ? "#0a0a11" : "#ffffff");
  return {
    "--a": accent,
    "--bg": p.bg,
    "--surface": p.surface,
    "--ink": contrast(accent),
    "--rate": 1 / speed,
    "--highlight": muted
      ? "color-mix(in srgb,var(--a),var(--text) 45%)"
      : accent,
  } as CSSProperties;
}
export async function decodeTheme(file: unknown) {
  object(file);
  check(file.format === "astral.theme" && file.v === 1);
  const x = file.appearance;
  object(x);
  const { theme, dense, compact, motion } = x;
  check(
    typeof theme === "string" &&
      Object.hasOwn(palettes, theme) &&
      [dense, compact, motion].every((i) => typeof i === "boolean"),
  );
  const style: Appearance = {
    theme: theme as Theme,
    speed: range(x.speed, 0.25, 2),
    accent: color(x.accent),
    dense: !!dense,
    compact: !!compact,
    motion: !!motion,
  };
  check(typeof file.wallpaper === "string");
  const wallpaper = file.wallpaper
    ? await normalize(file.wallpaper, "wallpaper")
    : "";
  return { style, wallpaper };
}
