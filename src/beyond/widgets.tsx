import { useRef, useState, type ReactNode, type DragEvent } from "react";
import {
  Upload,
  ArrowLeft,
  Check,
  Star,
  ChevronDown,
  Box,
  Search,
  X,
} from "lucide-react";
import { beforeLeave, useHub } from "./hub";
import { useT, Icon, Menu } from "../ui";
import { order, describe, type Key } from "../model";
import type { Local } from "../studio/types";

export function Tabs<K extends Key>({
  value,
  options,
  set,
  label,
}: {
  value: K;
  options: readonly K[];
  set: (v: K) => void;
  label?: (k: K) => ReactNode;
}) {
  const t = useT();
  return (
    <div className="tabs">
      {options.map((k) => (
        <button
          type="button"
          className={value === k ? "primary" : ""}
          aria-pressed={value === k}
          key={k}
          onClick={() => set(k)}
        >
          {label ? label(k) : t[k]}
        </button>
      ))}
    </div>
  );
}
export function SearchBox({
  value,
  set,
}: {
  value: string;
  set: (s: string) => void;
}) {
  const t = useT();
  return (
    <div className="find searchBox">
      <Search />
      <input
        placeholder={t.search}
        aria-label={t.search}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <Icon id="clear" onClick={() => set("")}>
          <X />
        </Icon>
      )}
    </div>
  );
}
export function Back({ onClick }: { onClick: () => void }) {
  return (
    <Icon id="prev" onClick={onClick}>
      <ArrowLeft />
    </Icon>
  );
}
export function Favorite({ id }: { id: string }) {
  const { a, change } = useHub(),
    active = a.favorites.includes(id);
  return (
    <Icon
      id="favorite"
      active={active}
      onClick={() =>
        change((prev) => ({
          ...prev,
          favorites: active
            ? prev.favorites.filter((v) => v !== id)
            : prev.favorites.concat(id),
        }))
      }
    >
      <Star fill={active ? "currentColor" : "none"} />
    </Icon>
  );
}
export function Drop({
  accept,
  children,
  onFile,
  prompt,
  small = false,
}: {
  accept: string;
  children?: ReactNode;
  onFile: (f: File) => void | Promise<void>;
  prompt?: string;
  small?: boolean;
}) {
  const r = useRef<HTMLInputElement>(null);
  const [over, set] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const t = useT();
  async function handle(f?: File) {
    if (!f || busy) return;
    wait(true);
    fail("");
    try {
      await onFile(f);
    } catch (e) {
      fail(describe(e, t));
    } finally {
      wait(false);
    }
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    set(false);
    void handle(e.dataTransfer.files[0]);
  }
  return (
    <div
      className={"drop" + (small ? " mini" : "") + (over ? " over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={() => set(false)}
      onDrop={drop}
    >
      <input
        type="file"
        hidden
        accept={accept}
        ref={r}
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {!small && (
        <>
          <Upload />
          <b>{t.upload}</b>
          <small>{prompt || accept} · 16 MB</small>
        </>
      )}
      <button type="button" disabled={busy} onClick={() => r.current?.click()}>
        {busy ? t.loading : children || t.drop}
      </button>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
    </div>
  );
}
export function Avatar({ profile }: { profile?: Local }) {
  const { items } = useHub();
  const url = items.find((c) => c.id === profile?.look.items.skin)?.texture;
  return (
    <span className="face">
      {profile?.avatar ? (
        <img src={profile.avatar} alt="" />
      ) : url ? (
        <span>
          <img src={url} alt="" />
          <img src={url} alt="" />
        </span>
      ) : (
        <img className="guest-sign" src="/astral.svg" alt="" />
      )}
    </span>
  );
}
export function InstancePicker() {
  const { c, select, p } = useHub(),
    t = useT();
  return (
    <Menu
      side="end"
      title={t.choose}
      label={
        <>
          <Box />
          <span className="grow">{p?.name || t.choose}</span>
          <ChevronDown />
        </>
      }
    >
      {order(c.instances).map((i) => (
        <button
          key={i.id}
          onClick={() => {
            if (i.id !== p?.id) beforeLeave(() => select({ selected: i.id }));
          }}
        >
          <Box />
          {i.name}
          {i.id === p?.id && <Check />}
        </button>
      ))}
    </Menu>
  );
}
export function Toggle({
  checked,
  set,
  label,
  disabled = false,
}: {
  checked: boolean;
  disabled?: boolean;
  set: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      disabled={disabled}
      role="switch"
      type="button"
      title={label}
      aria-label={label}
      aria-checked={checked}
      className="switch"
      onClick={() => set(!checked)}
    >
      <i />
    </button>
  );
}
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  set,
  unit = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  set: (v: number) => void;
  unit?: string;
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}
