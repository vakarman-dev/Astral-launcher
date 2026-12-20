import { describe, expect, it } from "vitest";
import { fresh } from "../src/studio/types";
import {
  libraryBytes,
  SaveQueue,
  validateChanges,
} from "../src/beyond/persistence";
import { week, duration, type Session } from "../src/beyond/metrics";

describe("library storage", () => {
  it("coalesces revisions while preserving the newest after a slow write", async () => {
    const seen: number[] = [];
    let release!: () => void;
    const queue = new SaveQueue<number>(
      async (n) => {
        seen.push(n);
        if (n === 1) await new Promise<void>((ok) => (release = ok));
      },
      () => {
        throw Error("unexpected failure");
      },
    );
    void queue.push(1);
    await Promise.resolve();
    void queue.push(2);
    void queue.push(3);
    release();
    await queue.drain();
    expect(seen).toEqual([1, 3]);
    expect(queue.failed).toBe(false);
  });
  it("keeps a failed draft available for a retry", async () => {
    let allowed = false;
    const events: unknown[] = [],
      values: string[] = [];
    const queue = new SaveQueue<string>(
      async (v) => {
        if (!allowed) throw Error("disk full");
        values.push(v);
      },
      (e) => events.push(e),
    );
    await queue.push("model");
    expect(queue.failed).toBe(true);
    allowed = true;
    await queue.retry();
    expect(values).toEqual(["model"]);
    expect(events).toHaveLength(2);
    expect(events[1]).toBeUndefined();
    expect(queue.failed).toBe(false);
  });
  it("counts UTF-8 bytes exactly and rejects names that could break a reload", () => {
    const a = fresh();
    a.wallpaper = "data:image/jpeg;base64,abc";
    a.profiles.push({
      id: "orbit",
      name: "Луна ★",
      look: a.guest,
      instance: "",
      created: 0,
      avatar: "",
    });
    a.outfits.push(
      { id: "1", name: "ラベンダー", look: a.guest },
      { id: "2", name: "🍓", look: a.guest },
    );
    a.favorites.push("1");
    expect(libraryBytes(a)).toBe(Buffer.byteLength(JSON.stringify(a)));
    expect(validateChanges(a)).toBe("");
    expect(
      validateChanges({
        ...a,
        profiles: [{ ...a.profiles[0], name: "x\u202eabc" }],
      }),
    ).toBe("invalidName");
    expect(
      validateChanges({ ...a, wallpaper: "a".repeat(32 * 1024 * 1024) }),
    ).toBe("storageFull");
  });
});
describe("playtime", () => {
  it("splits sessions at local midnight and skips incomplete sessions", () => {
    const start = new Date(2026, 1, 1, 23, 50);
    const one: Session = {
      id: "a",
      instance: "test",
      name: "World",
      started: +start,
      version: "1.21.4",
      loader: "Fabric",
      durationMs: 25 * 60000,
      code: 0,
    };
    const days = week(
      [one, { ...one, id: "b", durationMs: null }],
      new Date(2026, 1, 2, 12),
    );
    expect(days.map((d) => d.total)).toEqual([0, 0, 0, 0, 0, 600000, 900000]);
    expect(duration(null, "ru")).toBe("—");
    expect(duration(3710000, "en")).toContain("1");
  });
});
