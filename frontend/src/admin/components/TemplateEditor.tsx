import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest, errorMessage } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import {
  columns,
  identityLabels,
  standard,
  required,
  type Layout,
  type Key,
} from "./layout";
import type { Shop } from "./invoice";
const input = "mt-1 w-full rounded-md border bg-white p-2 text-sm";
export function IdentityFields({
  value,
  change,
}: {
  value: Shop;
  change: (s: Shop) => void;
}) {
  return (
    <div className="my-4 grid gap-3 sm:grid-cols-2">
      {(Object.keys(identityLabels) as (keyof Shop)[]).map((k) => (
        <label key={k}>
          {identityLabels[k]}
          <input
            className={input}
            maxLength={150}
            value={value[k] ?? ""}
            onChange={(e) => change({ ...value, [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
export function Preview({
  url,
  csrf,
  body,
}: {
  url: string;
  csrf: string;
  body: unknown;
}) {
  const [src, set] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    set("");
    warn("");
    wait(false);
  }, [body, url]);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  const [version] = useState(() => ({ id: 0 }));
  useEffect(() => {
    version.id++;
  }, [body, url, version]);
  async function load() {
    const id = version.id;
    wait(true);
    warn("");
    try {
      const { pdf } = await apiRequest<{ pdf: string }>("POST", url, {
        csrf,
        body,
      });
      if (id === version.id)
        set(
          URL.createObjectURL(
            new Blob([Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0))], {
              type: "application/pdf",
            }),
          ),
        );
    } catch (e) {
      if (id === version.id) warn(errorMessage(e));
    } finally {
      if (id === version.id) wait(false);
    }
  }
  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" disabled={busy} onClick={load}>
        {busy ? "Rendering…" : "Preview PDF"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {src && (
        <>
          <a
            className="ml-3 text-sm underline"
            target="_blank"
            rel="noopener"
            href={src}
          >
            Open full PDF
          </a>
          <iframe
            title="Invoice PDF preview"
            src={src}
            className="h-[560px] w-full rounded-lg border"
          />
        </>
      )}
    </div>
  );
}
const url = "/api/platform/templates";
type Seller = { slug: string; name: string; locked: boolean };
export function TemplateEditor({ csrf }: { csrf: string }) {
  const [open, toggle] = useState(false);
  return (
    <section className="my-4 rounded-2xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Bill templates</h2>
          <p className="text-sm text-muted-foreground">
            Set up a PDF layout for each approved wholesaler.
          </p>
        </div>
        <Button onClick={() => toggle(!open)}>
          {open ? "Close templates" : "Manage templates"}
        </Button>
      </div>
      {open && <Directory csrf={csrf} />}
    </section>
  );
}
function Directory({ csrf }: { csrf: string }) {
  const sellers = useAsync(
    (signal) => apiRequest<Seller[]>("GET", url, { csrf, signal }),
    [csrf],
  );
  const [slug, select] = useState("sample");
  if (sellers.status !== "success")
    return <p>{sellers.error || "Loading sellers…"}</p>;
  return (
    <div className="mt-4 space-y-4">
      <label className="text-sm font-semibold">
        Wholesaler
        <select
          className={input}
          value={slug}
          onChange={(e) => select(e.target.value)}
        >
          <option value="sample">Try a sample · Preview only</option>
          {sellers.data.map((s) => (
            <option key={s.slug} value={s.slug} disabled={s.locked}>
              {s.name}
              {s.locked ? " · Original layout protected" : ""}
            </option>
          ))}
        </select>
      </label>
      <Design key={slug} csrf={csrf} slug={slug} />
    </div>
  );
}
function Design({ csrf, slug }: { csrf: string; slug: string }) {
  const path = url + "/" + slug;
  const loaded = useAsync(
    (signal) =>
      slug === "sample"
        ? Promise.resolve({ layout: standard() })
        : apiRequest<{ layout: Layout }>("GET", path, { signal, csrf }),
    [path, csrf],
  );
  const [edit, set] = useState<Layout>(),
    [image, show] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  if (loaded.status !== "success")
    return <p>{loaded.error || "Loading template…"}</p>;
  const layout = edit ?? loaded.data.layout;
  function update(p: Partial<Layout>) {
    set({ ...layout, ...p });
    say("Unsaved layout");
  }
  function move(i: number, offset: number) {
    const order = [...layout.order];
    order.splice(i + offset, 0, order.splice(i, 1)[0]);
    update({ order });
  }
  async function importFile(file: File) {
    wait(true);
    say("Reading first page…");
    show("");
    try {
      const result = await (await import("./importBill")).readBill(file, say);
      show(result.image);
      set(result.layout);
      say(
        result.matched >= 3
          ? result.matched +
              " column headings detected. Review the order, labels and styling."
          : "Few headings detected. Use the reference to arrange columns manually.",
      );
    } catch {
      say(
        "Unable to read this file. Try an unlocked PDF or a clear image under 12 MB.",
      );
    } finally {
      wait(false);
    }
  }
  async function save(reset = false) {
    if (
      reset &&
      !confirm("Restore the original invoice layout for this seller?")
    )
      return;
    wait(true);
    try {
      await apiRequest("PATCH", path, {
        csrf,
        body: reset ? { reset: true } : layout,
      });
      if (reset) {
        set(undefined);
        loaded.retry();
        show("");
      }
      say(
        reset
          ? "Original layout restored."
          : "Saved for future invoices. Issued PDFs remain unchanged.",
      );
    } catch (e) {
      say(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  const remaining = (Object.keys(columns) as Key[]).filter(
    (k) => !layout.order.includes(k),
  );
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="rounded-xl bg-emerald-50 p-4 text-sm">
        <label className="font-semibold">
          Import a sample bill
          <input
            type="file"
            className="my-2 block w-full"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </label>
        First page only. English headings are read on this device. Only the
        settings you approve are saved. Importing replaces unsaved layout
        changes.
      </div>
      <div
        className={"grid items-start gap-5 " + (image ? "md:grid-cols-2" : "")}
      >
        {image && (
          <div className="sticky top-2 hidden md:block">
            <img
              src={image}
              alt="Reference bill"
              className="max-h-[650px] w-full rounded-lg border object-contain"
            />
          </div>
        )}
        {image && (
          <img src={image} alt="Reference bill" className="w-full md:hidden" />
        )}
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            {(["title", "buyer", "charge", "signature"] as const).map(
              (k, i) => (
                <label key={k}>
                  {
                    [
                      "Invoice heading",
                      "Buyer label",
                      "Handling charge label",
                      "Signature caption",
                    ][i]
                  }
                  <input
                    maxLength={50}
                    className={input}
                    value={layout[k]}
                    onChange={(e) => update({ [k]: e.target.value })}
                  />
                </label>
              ),
            )}
            {(["paper", "font", "align"] as const).map((k, i) => (
              <label key={k}>
                {["Page size", "Font", "Header alignment"][i]}
                <select
                  className={input}
                  value={layout[k]}
                  onChange={(e) => update({ [k]: e.target.value })}
                >
                  {[
                    ["a4", "a5", "letter"],
                    ["times", "helvetica"],
                    ["left", "center", "right"],
                  ][i].map((v) => (
                    <option key={v} value={v}>
                      {v.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Accent colour
              <input
                className="mt-1 block h-10 w-full"
                type="color"
                value={layout.color}
                onChange={(e) => update({ color: e.target.value })}
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={layout.grid}
              onChange={(e) => update({ grid: e.target.checked })}
            />{" "}
            Show grid lines
          </label>
          <h3 className="font-bold">Item columns</h3>
          {layout.order.map((k, i) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-xs">{columns[k]}</span>
              <input
                aria-label={columns[k] + " heading"}
                maxLength={24}
                className="min-w-0 flex-1 rounded-md border p-2"
                value={layout.labels[k]}
                onChange={(e) =>
                  update({ labels: { ...layout.labels, [k]: e.target.value } })
                }
              />
              <button
                type="button"
                aria-label={"Move " + k + " earlier"}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={"Move " + k + " later"}
                disabled={i === layout.order.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="w-10 text-xs text-red-700 disabled:invisible"
                disabled={required.includes(k)}
                onClick={() =>
                  update({ order: layout.order.filter((x) => x !== k) })
                }
              >
                Hide
              </button>
            </div>
          ))}
          {remaining.map((k) => (
            <Button
              type="button"
              key={k}
              variant="outline"
              onClick={() => update({ order: [...layout.order, k] })}
            >
              + {columns[k]}
            </Button>
          ))}
          <p className="text-xs text-muted-foreground">
            Applicable GST, free units and discount columns are always included.
          </p>
          <label>
            Terms and footer
            <textarea
              maxLength={300}
              className={input}
              value={layout.terms}
              onChange={(e) => update({ terms: e.target.value })}
            />
          </label>
        </div>
      </div>
      <p role="status" className="text-sm font-medium">
        {message}
      </p>
      <Preview url={path + "/preview"} csrf={csrf} body={layout} />
      {slug !== "sample" ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save()}>Save seller template</Button>
          <Button variant="outline" onClick={() => save(true)}>
            Restore original layout
          </Button>
        </div>
      ) : (
        <p className="text-sm">
          To save a template, choose an approved wholesaler before importing.
        </p>
      )}
    </fieldset>
  );
}
