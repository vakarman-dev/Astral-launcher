import { createContext, useContext } from "react";
import type { Config, Page, Settings, Instance, Action, Key } from "../model";
import type { Local, Atelier, Look, Cosmetic } from "../studio/types";
export type Alert = { text: string; bad: boolean; at: number };
export type Confirm = {
  title: string;
  text: Key;
  button: Key;
  run: () => void;
};
export type HubState = {
  c: Config;
  a: Atelier;
  items: Cosmetic[];
  profile?: Local;
  look: Look;
  change: (fn: (a: Atelier) => Atelier) => boolean;
  wear: (look: Look) => boolean;
  update: (patch: Partial<Settings>) => void;
  select: (patch: Partial<Config>) => void;
  switchLocal: (id: string) => void;
  p?: Instance;
  action: Action;
  busy: (p: Instance) => boolean;
  go: (page: Page) => void;
  confirm: (x: Confirm) => void;
  alerts: Alert[];
  read: () => void;
  notify: (message?: string, bad?: boolean) => void;
  error: (e: unknown) => void;
  errorMessage?: string;
  meshId?: string;
  editMesh: (id?: string) => void;
  textureId?: string;
  editTexture: (id: string) => void;
};
export const Hub = createContext<HubState>(null!);
export const useHub = () => useContext(Hub);
export function beforeLeave(next: () => void) {
  const evt = new CustomEvent("astral-leave", {
    cancelable: true,
    detail: next,
  });
  if (window.dispatchEvent(evt)) next();
}
