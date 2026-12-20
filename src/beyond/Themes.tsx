import { useState } from "react";
import {
  Check,
  Download,
  ImagePlus,
  Monitor,
  Palette,
  RotateCcw,
  Upload,
  PanelLeft,
  Wind,
  AlignJustify,
} from "lucide-react";
import { Heading, Icon, useT } from "../ui";
import { useHub } from "./hub";
import { palettes, defaults, type Theme } from "../model";
import { Back, Drop, Slider, Toggle } from "./widgets";
import { jsonFile, saveAs, normalize } from "./media";
import { appearance, decodeTheme, contrast, type Appearance } from "./themes";

export function Panorama({
  theme,
  wallpaper = "",
}: {
  theme: Theme;
  wallpaper?: string;
}) {
  return (
    <div
      aria-hidden
      className={"panorama " + (wallpaper ? "custom" : theme)}
      style={wallpaper ? { backgroundImage: 'url("' + wallpaper + '")' } : {}}
    />
  );
}
export function Themes({ embedded = false }: { embedded?: boolean }) {
  const { a, c, update, change, go, notify, error } = useHub(),
    s = c.settings,
    t = useT();
  const [start] = useState(() => ({
    style: appearance(s),
    wallpaper: a.wallpaper,
  }));
  const apply = (style: Appearance, wallpaper: string) => {
    if (!change((prev) => ({ ...prev, wallpaper }))) return false;
    update(style);
    return true;
  };
  const exported = () =>
    saveAs("Astral-" + s.theme, "astraltheme", {
      format: "astral.theme",
      v: 1,
      appearance: appearance(s),
      wallpaper: a.wallpaper,
    })
      .then((ok) => {
        if (ok) notify();
      })
      .catch(error);
  const controls = (
    <div className="row theme-tools">
      <Drop
        accept=".astraltheme,.json"
        small
        onFile={async (file) => {
          const v = await decodeTheme(await jsonFile(file));
          if (apply(v.style, v.wallpaper)) notify();
        }}
      >
        <Upload />
        {t.import}
      </Drop>
      <button onClick={exported}>
        <Download />
        {t.export}
      </button>
      <Icon id="revert" onClick={() => apply(start.style, start.wallpaper)}>
        <RotateCcw />
      </Icon>
    </div>
  );
  const colors = [
    palettes[s.theme].accent,
    "#7E90FF",
    "#46BFEA",
    "#65CF98",
    "#EC9C4B",
    "#F0719D",
  ];
  return (
    <section className="theme-editor">
      {embedded ? (
        <div className="row theme-quick">
          <h2 className="grow">{t.themes}</h2>
          {controls}
        </div>
      ) : (
        <>
          <div className="row section-head">
            <Back onClick={() => go("settings")} />
            <Palette />
            <Heading id="themes" sub="themesSub">
              {controls}
            </Heading>
          </div>
        </>
      )}
      <div className="theme-layout">
        <div className="panel preview">
          <h3>
            <Monitor />
            {t.preview}
          </h3>
          <div className="mini-window">
            <div>
              <i />
              <i />
              <i />
            </div>
            <div>
              <img src="/astral.svg" className="sign" alt="ASTRAL" />
              <b />
              <b />
              <b />
              <b />
              <b />
            </div>
            <div>
              <b />
              <div>
                <Panorama theme={s.theme} wallpaper={a.wallpaper} />
              </div>
              <b />
              <b />
              <b />
            </div>
          </div>
          <div className="choice-lines">
            {(["motion", "dense", "compact"] as const).map((id, i) => {
              const I = [Wind, AlignJustify, PanelLeft][i];
              return (
                <div className="row" key={id}>
                  <I />
                  <span className="grow">
                    {t[id === "dense" ? "density" : id]}
                  </span>
                  <Toggle
                    label={t[id === "dense" ? "density" : id]}
                    checked={s[id]}
                    set={(v) => update({ [id]: v })}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="theme-custom">
          <div className="panel">
            <h3>{t.theme}</h3>
            <div className="theme-deck">
              {(Object.keys(palettes) as Theme[]).map((k) => {
                const p = palettes[k];
                return (
                  <button
                    key={k}
                    className={s.theme === k ? "picked" : ""}
                    aria-pressed={s.theme === k}
                    onClick={() => update({ theme: k, accent: p.accent })}
                  >
                    <div style={{ background: p.bg, color: p.surface }}>
                      <i style={{ background: p.accent }} />
                      {s.theme === k && (
                        <Check
                          style={{
                            background: p.accent,
                            color: contrast(p.accent),
                          }}
                        />
                      )}
                    </div>
                    <b>{p.name}</b>
                    <small>{t[k]}</small>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="row dual">
            <div className="panel">
              <h3>{t.accent}</h3>
              <div className="row colors">
                {colors.map((color) => (
                  <button
                    key={color}
                    title={color}
                    style={{ background: color, color: contrast(color) }}
                    onClick={() => update({ accent: color })}
                  >
                    {s.accent.toLowerCase() === color.toLowerCase() && (
                      <Check />
                    )}
                  </button>
                ))}
                <input
                  type="color"
                  aria-label={t.accent}
                  value={s.accent}
                  onChange={(e) => update({ accent: e.target.value })}
                />
              </div>
            </div>
            <div className="panel">
              <h3>{t.background}</h3>
              <div className="row">
                <Drop
                  small
                  accept="image/png,image/jpeg"
                  onFile={async (f) => {
                    const wallpaper = await normalize(f, "wallpaper");
                    change((prev) => ({ ...prev, wallpaper }));
                  }}
                >
                  <ImagePlus />
                  {t.custom}
                </Drop>
                {a.wallpaper && (
                  <Icon
                    id="reset"
                    onClick={() =>
                      change((prev) => ({ ...prev, wallpaper: "" }))
                    }
                  >
                    <RotateCcw />
                  </Icon>
                )}
              </div>
            </div>
          </div>
          <div className="panel row">
            <Slider
              label={t.speed}
              min={0.25}
              max={2}
              step={0.05}
              value={s.speed}
              unit="×"
              set={(speed) => update({ speed })}
            />
            <button onClick={() => apply(appearance(defaults), "")}>
              {t.reset}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
