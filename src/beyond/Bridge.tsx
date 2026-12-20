import { useEffect, useState } from "react";
import { Download, Trash2, Check, Gamepad2 } from "lucide-react";
import { Dialog, Icon, useT } from "../ui";
import { call, describe, desktop } from "../model";
import { useHub } from "./hub";
import type { Look } from "../studio/types";
import { Art } from "../studio/Viewport";
export function Bridge({ look, close }: { look: Look; close: () => void }) {
  const { c, p, items, busy, notify, go, confirm, error } = useHub(),
    t = useT();
  const supported = c.instances.filter(
    (i) => i.loader === "Fabric" && i.version === "1.21.4",
  );
  const [id, choose] = useState(p?.id),
    [pending, wait] = useState(false),
    [failure, fail] = useState("");
  const [state, set] = useState<{ installed: boolean; enabled: boolean }>();
  const instance = supported.find((i) => i.id === id) || supported[0];
  const selected = items.filter((i) => look.items[i.slot] === i.id);
  useEffect(() => {
    set(undefined);
    fail("");
    if (!desktop || !instance) return;
    let current = true;
    call<{ installed: boolean; enabled: boolean }>("bridgeStatus", { instance })
      .then((s) => {
        if (current) set(s);
      })
      .catch((e) => {
        if (current) fail(describe(e, t));
      });
    return () => {
      current = false;
    };
  }, [instance]);
  async function install() {
    if (!instance || pending) return;
    wait(true);
    fail("");
    try {
      await call("bridgeApply", { instance, look, items: selected });
      close();
      notify(t.installed + " · " + instance.name);
    } catch (e) {
      fail(describe(e, t));
    } finally {
      wait(false);
    }
  }
  function remove() {
    close();
    confirm({
      title: "ASTRAL Cosmetics · " + instance.name,
      text: "bridgeOff",
      button: "delete",
      run: () =>
        call("bridgeRemove", { instance })
          .then(() => notify())
          .catch(error),
    });
  }
  return (
    <Dialog
      title="ASTRAL Cosmetics"
      close={() => {
        if (!pending) close();
      }}
    >
      <div className="bridge-preview">
        <Art look={look} />
        <div>
          <h3>
            <Gamepad2 />
            Fabric · 1.21.4
          </h3>
          <p>{t.bridgeNote}</p>
        </div>
      </div>
      <p>{t.bridgeTip}</p>
      {instance ? (
        <div className="fields">
          <label>
            {t.instance}
            <select
              value={instance.id}
              disabled={pending}
              onChange={(e) => choose(e.target.value)}
            >
              {supported.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          {state?.installed && (
            <span className="tag">
              <Check />
              {state.enabled ? t.installed : t.disabled}
            </span>
          )}
        </div>
      ) : (
        <p>{t.fabricRequired}</p>
      )}
      {failure && <p className="danger">{failure}</p>}
      {!desktop && <p>{t.desktop}</p>}
      {instance && busy(instance) && <p>{t.busy}</p>}
      <footer>
        {state?.installed && (
          <Icon
            id="bridgeRemove"
            disabled={pending || busy(instance)}
            onClick={remove}
          >
            <Trash2 />
          </Icon>
        )}
        <button disabled={pending} onClick={close}>
          {t.cancel}
        </button>
        {instance ? (
          <button
            className="primary"
            disabled={!state || pending || busy(instance) || !selected.length}
            onClick={install}
          >
            <Download />
            {pending ? t.loading : state?.installed ? t.apply : t.bridgeInstall}
          </button>
        ) : (
          <button className="primary" onClick={() => go("library")}>
            {t.library}
          </button>
        )}
      </footer>
    </Dialog>
  );
}
