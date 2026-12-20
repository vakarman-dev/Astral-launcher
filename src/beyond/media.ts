import { call, desktop } from "../model";
import { canvas } from "../studio/originals";
import type { Texture } from "../studio/scene";

export const maxFile = 16 * 1024 * 1024;
export function check(value: unknown, key = "invalidFile"): asserts value {
  if (!value) throw Error(key);
}
export function fileCheck(file: File) {
  check(file.size > 0 && file.size <= maxFile, "fileSize");
}
export async function jsonFile<T = unknown>(file: File): Promise<T> {
  fileCheck(file);
  try {
    return JSON.parse(await file.text()) as T;
  } catch {
    throw Error("invalidFile");
  }
}
export function pngHeader(bytes: Uint8Array) {
  check(
    bytes.length >= 33 &&
      [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every(
        (v, i) => bytes[i] === v,
      ),
    "invalidPng",
  );
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [d.getUint32(16), d.getUint32(20)];
}
export function legacySkin(uri?: string) {
  if (!uri?.startsWith("data:image/png;base64,")) return false;
  try {
    return (
      pngHeader(
        Uint8Array.from(atob(uri.slice(22, 70)), (v) => v.charCodeAt(0)),
      )[1] === 32
    );
  } catch {
    return false;
  }
}
export function dimensions(w: number, h: number, kind: string) {
  if (kind === "skin") check(w === 64 && (h === 64 || h === 32), "skinDims");
  else if (kind === "cape") check(w === 64 && h === 32, "capeDims");
  else if (kind === "wallpaper" || kind === "avatar")
    check(
      w > 0 && h > 0 && w * h <= 20000000 && Math.max(w, h) <= 8192,
      "imageDims",
    );
  else check(w === h && [16, 32, 64, 128].includes(w), "partDims");
}
function area(bytes: Uint8Array, kind: string) {
  // Read JPEG dimensions before allowing the browser to allocate its bitmap.
  if (
    (kind === "avatar" || kind === "wallpaper") &&
    bytes[0] === 255 &&
    bytes[1] === 216
  ) {
    let i = 2;
    const n = (x: number) => bytes[x] * 256 + bytes[x + 1];
    while (i + 9 < bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      const type = bytes[i++];
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(type)
      ) {
        dimensions(n(i + 5), n(i + 3), kind);
        return "image/jpeg";
      }
      const size = n(i);
      if (size < 2 || type === 218) break;
      i += size;
    }
    throw Error("invalidFile");
  }
  const [w, h] = pngHeader(bytes);
  dimensions(w, h, kind);
  return "image/png";
}
export async function imageFrom(url: string) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw Error("invalidPng");
  }
  return img;
}
export async function normalize(
  input: File | string,
  kind: string,
): Promise<string> {
  let url: string;
  if (typeof input === "string") {
    check(
      input.length <= 8 * 1024 * 1024 &&
        /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(input),
    );
    let bin: string;
    try {
      bin = atob(input.slice(input.indexOf(",") + 1));
    } catch {
      throw Error("invalidFile");
    }
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const mime = area(bytes, kind);
    check(input.startsWith("data:" + mime + ";"));
    url = input;
  } else {
    fileCheck(input);
    const bytes = new Uint8Array(await input.arrayBuffer());
    const mime = area(bytes, kind);
    url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(Error("invalidFile"));
      r.readAsDataURL(new Blob([bytes], { type: mime }));
    });
  }
  const img = await imageFrom(url);
  const w = img.naturalWidth,
    h = img.naturalHeight;
  dimensions(w, h, kind);
  if (kind === "avatar") {
    const d = Math.min(w, h),
      g = canvas(128, 128);
    g.imageSmoothingEnabled = d > 128;
    g.drawImage(img, (w - d) / 2, (h - d) / 2, d, d, 0, 0, 128, 128);
    return g.canvas.toDataURL();
  }
  const factor = kind === "wallpaper" ? Math.min(1, 2400 / Math.max(w, h)) : 1;
  const g = canvas(
    Math.max(1, Math.round(w * factor)),
    Math.max(1, Math.round(h * factor)),
  );
  g.imageSmoothingEnabled = factor < 1;
  g.drawImage(img, 0, 0, g.canvas.width, g.canvas.height);
  return kind === "wallpaper"
    ? g.canvas.toDataURL("image/jpeg", 0.92)
    : g.canvas.toDataURL();
}
const cache = new Map<string, Promise<Texture>>();
export function bitmap(url: string) {
  let pending = cache.get(url);
  if (!pending) {
    pending = imageFrom(url).then((img) => {
      const w = img.naturalWidth,
        h = img.naturalHeight;
      const g = canvas(w, h);
      g.drawImage(img, 0, 0);
      return { w, h, rgba: g.getImageData(0, 0, w, h).data };
    });
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(url, pending);
  }
  return pending;
}
export function safeName(s: string) {
  const name = s
    .trim()
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "_")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 72);
  return !name || /^(CON|AUX|NUL|PRN|COM\d|LPT\d)(\.|$)/i.test(name)
    ? "Astral"
    : name;
}
export async function saveAs(base: string, ext: string, data: unknown) {
  const filename = safeName(base) + "." + ext;
  const body =
    ext === "png" ? (data as string).split(",")[1] : JSON.stringify(data);
  check(body && new Blob([body]).size <= maxFile, "fileSize");
  if (desktop) return call<boolean>("creativeExport", { filename, ext, body });
  const blob =
    ext === "png"
      ? new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], {
          type: "image/png",
        })
      : new Blob([body], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return true;
}
