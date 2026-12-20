import type { Atelier } from "../studio/types";

// Updates arrive faster than WebKit can serialize large libraries. Keep only the
// most recent uncommitted revision, and make closing the window wait for it.
export class SaveQueue<T> {
  private latest?: T;
  private running?: Promise<void>;
  private revision = 0;
  failed = false;
  constructor(
    private write: (value: T) => Promise<unknown>,
    private report: (failure?: unknown) => void,
  ) {}
  push(value: T) {
    this.latest = value;
    this.revision++;
    return this.flush();
  }
  retry() {
    if (!this.failed) return this.drain();
    this.revision++;
    return this.flush();
  }
  private flush() {
    if (!this.running)
      this.running = Promise.resolve().then(async () => {
        while (this.latest !== undefined) {
          const value = this.latest,
            rev = this.revision;
          try {
            await this.write(value);
            if (this.revision !== rev) continue;
            this.latest = undefined;
            if (this.failed) {
              this.failed = false;
              this.report();
            }
          } catch (e) {
            if (this.revision !== rev) continue;
            this.failed = true;
            this.report(e);
            break;
          }
        }
        this.running = undefined;
      });
    return this.running;
  }
  async drain() {
    while (this.running) await this.running;
  }
}

// The largest fields are canonical base64 images. Avoid constructing a new
// 32 MiB JSON string on every accessory adjustment.
const sizes = new WeakMap<object, number>();
function bytes(item: object) {
  let n = sizes.get(item);
  if (n === undefined) {
    n = new Blob([JSON.stringify(item)]).size;
    sizes.set(item, n);
  }
  return n;
}
export function libraryBytes(a: Atelier) {
  const { wallpaper, profiles, cosmetics, outfits } = a;
  const header = {
    ...a,
    wallpaper: "",
    profiles: [],
    cosmetics: [],
    outfits: [],
  };
  const arrayBytes = (v: object[]) =>
    v.reduce((n, item) => n + bytes(item), Math.max(0, v.length - 1));
  return (
    bytes(header) +
    wallpaper.length +
    arrayBytes(profiles) +
    arrayBytes(cosmetics) +
    arrayBytes(outfits)
  );
}
export function validateChanges(a: Atelier) {
  if (libraryBytes(a) > 32 * 1024 * 1024) return "storageFull";
  for (const item of [...a.profiles, ...a.outfits, ...a.cosmetics]) {
    if (
      !item.name.trim() ||
      item.name.length > 48 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(item.name)
    )
      return "invalidName";
  }
  return "";
}
