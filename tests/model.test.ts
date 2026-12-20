import { describe, expect, it } from "vitest";
import {
  busy,
  initial,
  languages,
  order,
  remove,
  upsert,
  validate,
  versions,
  type Task,
} from "../src/model";
describe("configuration", () => {
  it("starts without invented accounts", () => {
    const c = initial();
    expect(c.accounts).toEqual([]);
    expect(c.instances[0].version).toBe(versions[0]);
  });
  it("edits by UUID and selects a surviving instance", () => {
    const a = initial(),
      b = { ...a.instances[0], id: crypto.randomUUID(), name: "Тест" };
    const c = upsert(a, b);
    expect(c.selected).toBe(b.id);
    expect(upsert(c, b).instances).toHaveLength(2);
    expect(remove(c, b.id)).toEqual(a);
    expect(remove(a, a.selected).selected).toBe("");
  });
  it("sorts favorites without mutating input", () => {
    const { instances } = initial(),
      next = { ...instances[0], id: "2", favorite: true };
    const list = [...instances, next];
    expect(order(list)[0]).toBe(next);
    expect(list[0]).toBe(instances[0]);
  });
  it("rejects invalid files", () => {
    const c = initial();
    expect(() => validate({ ...c, accounts: null as never })).toThrow();
    expect(() =>
      validate({ ...c, settings: { ...c.settings, language: "xx" as never } }),
    ).toThrow();
  });
  it("keeps malformed settings and duplicate records out of the renderer", () => {
    const c = initial();
    expect(validate(c)).toEqual(c);
    expect(validate(remove(c, c.selected)).instances).toHaveLength(0);
    for (const patch of [
      { settings: { ...c.settings, ram: "4G" } },
      { instances: [...c.instances, c.instances[0]] },
      { instances: [{ ...c.instances[0], version: "../1.21" }] },
      { accounts: [null] },
      {
        accounts: [{ name: "invalid", id: "0".repeat(32), extra: "reserved" }],
      },
      { selected: crypto.randomUUID() },
      { account: crypto.randomUUID() },
    ]) {
      expect(() => validate({ ...c, ...patch } as never)).toThrow(
        "unsupported",
      );
    }
  });
  it("matches locale keys", () => {
    for (const lang of Object.values(languages)) {
      expect(Object.keys(lang).sort()).toEqual(
        Object.keys(languages.ru).sort(),
      );
      expect(Object.values(lang).every((v) => v.trim().length > 0)).toBe(true);
    }
  });
  it("counts waiting and paused jobs", () => {
    expect(
      ["queue", "running", "paused", "completed", "cancelled", "failed"].filter(
        (state) => busy({ state } as Task),
      ),
    ).toEqual(["queue", "running", "paused"]);
  });
});
