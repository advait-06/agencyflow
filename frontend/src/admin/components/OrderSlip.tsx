import {IdentityFields,Preview} from "./TemplateEditor"
import { BillFile, type Bill } from "../pages/BillsPage";
import { useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Printer, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, errorMessage } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import { useAdminSession } from "../session";
import type { AdminOrderDetail } from "../types";
import {
  calculate,
  initial,
  money,
  type Draft,
  type Line,
  type Shop,
} from "./invoice";
import "./invoice.css";

type View = { d: Draft; s: Shop; priced: boolean; demo: boolean };
export function InvoicePaper({ d, s, priced, demo }: View) {
  const t = calculate(d);
  const headers = priced
    ? [
        "HSN",
        "Particular",
        "Pack",
        "%GST",
        "MRP",
        "PCs",
        "Free",
        "Disc.",
        "Rate",
        "Amount",
      ]
    : ["HSN", "Particular", "Pack", "PCs", "Free"];
  const widths = priced
    ? [9, 24, 12, 6, 8, 6, 5, 8, 10, 12]
    : [15, 40, 25, 10, 10];
  return (
    <article className="invoice-paper">
      <div className="invoice-head">
        <div>
          <b>GSTIN : {s.gstin}</b>
          <br />
          Foods Lic.No. {s.licence}
        </div>
        <div>
          {s.jurisdiction}
          <br />
          <strong>{priced ? "TAX INVOICE" : "Packing slip"}</strong>
        </div>
        <div>
          Ph. PhonePe / GPay {s.phone}
          <br />
          Email : {s.email}
        </div>
        <div className="inv-name">{s.shop}</div>
        <div className="inv-address">{s.address}</div>
        {demo && <b className="col-span-full">SAMPLE ONLY · NO PAYMENT DUE</b>}
      </div>
      <div className="inv-buyer">
        <div>
          To　<b>{d.buyer}</b>
          <br />
          {d.address && (
            <>
              {d.address}
              <br />
            </>
          )}
          GSTIN : {d.gstin || "—"}　 Ph. {d.mobile}
        </div>
        <div>
          <div className="inv-meta">
            <b>
              {priced ? "Inv" : "Slip"} No. {d.number}
            </b>
            <span>Date : {d.date.split("-").reverse().join("/")}</span>
          </div>
          {priced && <>Memo : {d.memo}</>}
        </div>
      </div>
      <table>
        <colgroup>
          {widths.map((w, i) => (
            <col key={i} style={{ width: w + "%" }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.lines.map((l) => (
            <tr key={l.id}>
              <td>{l.hsn}</td>
              <td>{l.label}</td>
              <td>{l.pack}</td>
              {priced && (
                <>
                  <td>{d.tax === "none" ? "" : l.gst}</td>
                  <td>{l.mrp && money(Math.round(+l.mrp * 100))}</td>
                </>
              )}
              <td>{l.qty}</td>
              <td>{l.free}</td>
              {priced && (
                <>
                  <td>{l.discount && money(Math.round(+l.discount * 100))}</td>
                  <td>{money(Math.round(+l.rate * 100))}</td>
                  <td>{money(l.total)}</td>
                </>
              )}
            </tr>
          ))}
          <tr
            className="inv-space"
            style={
              {
                "--gap": Math.max(0, 122 - t.lines.length * 20) + "pt",
              } as CSSProperties
            }
          >
            {headers.map((h) => (
              <td key={h} />
            ))}
          </tr>
        </tbody>
      </table>
      <div className="inv-end">
        <div className="inv-totals">
          <div>
            {priced && (
              <>
                {s.bank}
                <br />
                AC NO. {s.account}　 IFSC {s.ifsc}
                {d.tax !== "none" &&
                  t.breakdown.map(({ base, rate, value }) => (
                    <div key={rate}>
                      {rate / 100}% Amt : {money(base)}　 GST : {money(value)}
                    </div>
                  ))}
              </>
            )}
            <div style={{ marginTop: "8pt" }}>
              Items : {d.lines.length}　 PCs : {t.qty}
              {t.free > 0 && "　 Free : " + t.free}
            </div>
            {d.note && <div>{d.note}</div>}
          </div>
          {priced && (
            <aside>
              <div>
                SubTotal <span>{money(t.subtotal)}</span>
              </div>
              <div>
                Add Hamali <span>{money(t.hamali)}</span>
              </div>
              {d.tax === "split" ? (
                <>
                  <div>
                    Add sGST <span>{money(t.sgst)}</span>
                  </div>
                  <div>
                    Add cGST <span>{money(t.cgst)}</span>
                  </div>
                </>
              ) : d.tax === "igst" ? (
                <div>
                  Add IGST <span>{money(t.tax)}</span>
                </div>
              ) : null}
              {t.adjustment !== 0 && (
                <div>
                  Round off <span>{money(t.adjustment)}</span>
                </div>
              )}
              <div className="inv-final">
                Total <span>{money(t.total)}</span>
              </div>
            </aside>
          )}
        </div>
        <div className="inv-sign">
          <span>Buyer's Sign.</span>
          <span>For {s.shop}</span>
        </div>
      </div>
    </article>
  );
}
function Field({
  title,
  value,
  change,
  type = "text",
  max = 120,
}: {
  title: string;
  value: string;
  change: (v: string) => void;
  type?: string;
  max?: number;
}) {
  return (
    <label>
      <span>{title}</span>
      <input
        type={type}
        maxLength={max}
        value={value}
        inputMode={type === "number" ? "decimal" : undefined}
        step={type === "number" ? "0.01" : undefined}
        min={type === "number" ? 0 : undefined}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function OrderSlip({ order }: { order: AdminOrderDetail }) {
  const url = "/api/admin/invoice/" + order.id;
  const { csrf } = useAdminSession();
  const config = useAsync(
    (signal) =>
      apiRequest<{ shop: Shop; draft: Draft | null; issued?: string;custom?:boolean }>(
        "GET",
        url,
        { signal },
      ),
    [url],
  );
  if (config.status === "loading")
    return <p role="status">Loading invoice details…</p>;
  if (config.status === "error")
    return (
      <div role="alert">
        Invoice unavailable.{" "}
        <Button variant="outline" onClick={config.retry}>
          Retry invoice
        </Button>
      </div>
    );
  if (config.data.issued && config.data.draft)
    return (
      <FinalBill
        number={config.data.issued}
        s={config.data.shop}
        d={config.data.draft}
      />
    );
  return (
    <Editor
      order={order}
      s={config.data.shop}
      custom={config.data.custom}
      draft={config.data.draft}
      url={url}
      csrf={csrf}
    />
  );
}
function FinalBill({ number, d, s }: { number: string; d: Draft; s: Shop }) {
  return (
    <div className="space-y-3">
      <BillFile number={number} />
      <Button variant="outline" onClick={() => window.print()}>
        Print unpriced packing slip
      </Button>
      {createPortal(
        <div id="order-slip" aria-hidden="true">
          <InvoicePaper
            s={s}
            d={{ ...d, number }}
            demo={number.startsWith("TEST-")}
            priced={false}
          />
        </div>,
        document.body,
      )}
    </div>
  );
}
function Editor({
  order,
  s:defaults,custom,
  draft,
  url,
  csrf,
}: {
  order: AdminOrderDetail;
  s: Shop;
  custom?:boolean;draft: Draft | null;
  url: string;
  csrf: string | null;
}) {
  const [d, set] = useState(() => draft ?? initial(order));
  const s=d.identity??defaults
  const [issued, setIssued] = useState("");
  const [priced, setPriced] = useState(true);
  const [open, expand] = useState(false);
  const [msg, message] = useState(draft ? "Saved draft loaded." : "");
  const [busy, saving] = useState(false);
  const t = calculate(d);
  function update(p: Partial<Draft>) {
    set({ ...d, ...p });
    message("Unsaved invoice changes");
  }
  function field(
    key: Exclude<keyof Draft, "lines"|"identity">,
    title: string,
    type = "text",
    max = 120,
  ) {
    return (
      <Field
        title={title}
        value={d[key]}
        change={(value) => update({ [key]: value })}
        type={type}
        max={max}
      />
    );
  }
  function cell(i: number, k: keyof Line, title: string, type = "number") {
    return (
      <Field
        title={title}
        type={type}
        value={d.lines[i][k]}
        change={(value) =>
          update({
            lines: d.lines.map((l, j) => (i === j ? { ...l, [k]: value } : l)),
          })
        }
      />
    );
  }
  const demo =
    /demo|test only/i.test(order.shop_name) ||
    order.items.some((i) => /· Demo/i.test(i.product_name));
  const view = { d: priced ? { ...d, number: "DRAFT" } : d, s, priced, demo };
  async function generate() {
    if (!priced) {
      window.print();
      return;
    }
    if (!t.valid || !csrf || busy) return;
    if (
      !window.confirm(
        "Save a final PDF for " +
          d.buyer +
          " for " +
          formatINR(t.total / 100) +
          "? This assigns the next " +
          (demo ? "TEST" : "AF") +
          " number. The archived bill cannot be edited.",
      )
    )
      return;
    saving(true);
    try {
      const bill = await apiRequest<Bill>("POST", url + "/issue", {
        csrf,
        body: d,
      });
      setIssued(bill.number);
    } catch (e) {
      message(errorMessage(e));
    } finally {
      saving(false);
    }
  }
  if (issued) return <BillFile number={issued} />;
  async function save() {
    if (!csrf || !t.valid) return;
    saving(true);
    try {
      await apiRequest("PATCH", url, { csrf, body: d });
      message("Draft saved for this order.");
    } catch (e) {
      message(errorMessage(e));
    } finally {
      saving(false);
    }
  }
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ReceiptText size={19} />
            Invoice &amp; packing slip
          </h2>
          <p className="text-sm text-muted-foreground">
            {s.shop} · {demo ? "TEST" : "AF"} number assigned on generation
          </p>
        </div>
        <Button onClick={() => expand(!open)} aria-expanded={open}>
          {open ? "Close editor" : "Edit invoice"}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={priced}
          onChange={(e) => setPriced(e.target.checked)}
        />
        Include prices and order total on this copy
      </label>
      {open && (
        <fieldset disabled={busy} className="invoice-editor min-w-0 space-y-4">
          <p className="text-sm text-muted-foreground">
            Edits apply only to this bill. Final numbers are assigned
            automatically. Check tax rates, HSN and customer details before
            issuing.
          </p>
          <details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Seller and bank details for this bill</summary>
          <IdentityFields value={s} change={identity=>update({identity})}/>
          <Button variant="outline" onClick={()=>update({identity:undefined})}>Restore seller defaults</Button></details>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <label>
              <span>Invoice number</span>
              <input
                readOnly
                value={draft ? draft.number + " (draft)" : "Automatic"}
              />
            </label>
            {field("date", "Invoice date", "date")}
            {field("memo", "Memo")}
            {field("mobile", "Customer phone", "tel")}
            {field("buyer", "Customer name")}
            <div className="col-span-2">
              {field("address", "Customer address")}
            </div>
            {field("gstin", "Customer GSTIN", "text", 15)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span>Tax on rates before GST</span>
              <select
                value={d.tax}
                onChange={(e) => update({ tax: e.target.value })}
              >
                <option value="split">Split GST · CGST + SGST</option>
                <option value="igst">IGST</option>
                <option value="none">No added GST</option>
              </select>
            </label>
            <label>
              <span>Rounding</span>
              <select
                value={d.rounding}
                onChange={(e) => update({ rounding: e.target.value })}
              >
                <option value="rupee">Nearest rupee</option>
                <option value="exact">Keep paise</option>
              </select>
            </label>
            {field("hamali", "Hamali (₹, added after tax)", "number")}
          </div>
          {d.lines.map((l, i) => (
            <div
              key={l.id}
              className="space-y-3 rounded-lg border bg-slate-50 p-3"
            >
              <div className="flex justify-between gap-3 text-sm font-semibold">
                <span>
                  {i + 1}.{" "}
                  {order.items.find((x) => x.id === l.id)?.product_name}
                </span>
                <span>
                  {t.lines[i].valid
                    ? formatINR(t.lines[i].total / 100)
                    : "Check values"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <div className="col-span-2">
                  {cell(i, "label", "Particular", "text")}
                </div>
                <div className="col-span-2">
                  {cell(i, "pack", "Pack", "text")}
                </div>
                {cell(i, "hsn", "HSN", "text")}
                {cell(i, "mrp", "MRP (₹)")}
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {cell(i, "qty", "Quantity")}
                {cell(i, "rate", "Rate (₹)")}
                {cell(i, "gst", "GST %")}
                {cell(i, "free", "Free units")}
                {cell(i, "discount", "Line discount (₹)")}
              </div>
            </div>
          ))}
          {field("note", "Slip note", "text", 240)}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Print preview</h3>
            <Button variant="outline" onClick={() => update(initial(order))}>
              Reset to original order
            </Button>
          </div>
          {priced&&csrf&&t.valid&&<Preview url={url+"/preview"} csrf={csrf} body={d}/>}
          {(!custom||!priced)&&<div className="invoice-preview"><InvoicePaper {...view}/></div>}
        </fieldset>
      )}
      {!t.valid && (
        <p role="alert" className="text-sm text-red-700">
          Check customer name, date and invoice number (1–16 letters, digits, /
          or -). Use positive whole quantities and nonnegative prices with up to
          two decimals. Discounts cannot exceed the line value.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div>
          <strong>
            {priced
              ? "Invoice total " + (t.valid ? formatINR(t.total / 100) : "—")
              : "Packing slip · " + t.qty + " units"}
          </strong>
          <p role="status" className="text-xs text-muted-foreground">
            {msg}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && (
            <Button
              variant="outline"
              disabled={busy || !t.valid || !csrf}
              onClick={save}
            >
              {busy ? "Saving…" : "Save draft"}
            </Button>
          )}
          <Button disabled={!t.valid || busy} onClick={generate}>
            <Printer size={16} />
            {priced ? "Generate & save bill" : "Print or save PDF"}
          </Button>
        </div>
      </div>
      {createPortal(
        <div id="order-slip" aria-hidden="true">
          {t.valid && !priced && <InvoicePaper {...view} />}
        </div>,
        document.body,
      )}
    </section>
  );
}
