import { useState, useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { Download, Share2, FileText, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { formatINR, normalizeMobile } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

export type Bill = {
  number: string;
  orderId: string;
  orderNumber: string;
  date: string;
  buyer: string;
  mobile: string;
  demo: boolean;
  total: number;
};
export function BillFile({ number }: { number: string }) {
  const data = useAsync(
    (signal) =>
      apiGet<Bill & { pdf: string }>(
        "/api/admin/bills/" + encodeURIComponent(number),
        undefined,
        signal,
      ),
    [number],
  );
  if (data.status === "loading") return <p role="status">Loading saved PDF…</p>;
  if (data.status === "error")
    return (
      <div role="alert">
        {data.error} <Button onClick={data.retry}>Retry PDF</Button>
      </div>
    );
  return <FileActions key={number} bill={data.data} />;
}
export function FileActions({ bill }: { bill: Bill & { pdf: string } }) {
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const file = useMemo(
    () =>
      new File(
        [Uint8Array.from(atob(bill.pdf), (c) => c.charCodeAt(0))],
        bill.number + ".pdf",
        { type: "application/pdf" },
      ),
    [bill],
  );
  useEffect(() => {
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  const phone = normalizeMobile(bill.mobile);
  const shareable =
    typeof navigator.share === "function" &&
    navigator.canShare?.({ files: [file] });
  async function share() {
    setError("");
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError(
          "Couldn’t share the file. Download the PDF and attach it in WhatsApp.",
        );
    }
  }
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            {bill.demo ? "Sample bill" : "Saved invoice"}
          </div>
          <h2 className="text-xl font-semibold">{bill.number}</h2>
          <p className="mt-1 text-sm">
            {bill.buyer} · {bill.mobile}
          </p>
        </div>
        <div className="text-right">
          <strong className="text-xl">{formatINR(bill.total / 100)}</strong>
          <p className="text-sm text-muted-foreground">
            {bill.date.split("-").reverse().join("/")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {shareable && (
          <Button className="bg-green-700 hover:bg-green-800" onClick={share}>
            <Share2 size={16} />
            Share PDF via WhatsApp
          </Button>
        )}
        {url && (
          <>
            <Button asChild variant="outline">
              <a href={url} download={file.name}>
                <Download size={16} />
                Download PDF
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={url} target="_blank" rel="noreferrer">
                <FileText size={16} />
                View or print PDF
              </a>
            </Button>
          </>
        )}
        {phone && !bill.demo && (
          <Button asChild variant="outline">
            <a
              href={"https://wa.me/91" + phone}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={16} />
              Open customer WhatsApp
            </a>
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {shareable
          ? "Choose WhatsApp, select the recipient, then tap Send. "
          : "Download the PDF, open WhatsApp and attach the file as a document. "}
        {bill.demo
          ? "This is a test bill. Share only with your own test contact."
          : phone
            ? "Confirm the recipient’s number before sending. The chat link opens without an attachment."
            : "Check the customer’s phone number before sharing."}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-4 text-sm underline">
        <Link to="/admin/bills">All bills</Link>
        <Link to={"/admin/orders/" + bill.orderId}>
          Order {bill.orderNumber}
        </Link>
      </div>
    </section>
  );
}
export default function BillsPage() {
  const { number } = useParams();
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Bills</h1>
      {number ? <BillFile key={number} number={number} /> : <Archive />}
    </div>
  );
}
function Archive() {
  const [query, setQuery] = useState(""),
    [q, setQ] = useState(""),
    [offset, setOffset] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setOffset(0);
      setQ(query.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [query]);
  const data = useAsync(
    (signal) =>
      apiGet<{ items: Bill[]; total: number }>(
        "/api/admin/bills",
        { q, offset },
        signal,
      ),
    [q, offset],
  );
  return (
    <div className="space-y-4">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search bills"
        className="w-full rounded-lg border bg-white p-3"
        placeholder="Search by invoice, order, customer or mobile"
      />
      {data.status === "loading" ? (
        <p>Loading bills…</p>
      ) : data.status === "error" ? (
        <Button onClick={data.retry}>Retry loading bills</Button>
      ) : data.data.total === 0 ? (
        <div className="rounded-xl border bg-white p-8 text-center">
          {q
            ? "No matching bills."
            : "Generate an invoice from an order to save its PDF here."}{" "}
          <Link to="/admin/orders" className="underline">
            View orders
          </Link>
        </div>
      ) : (
        <>
          <div className="divide-y rounded-xl border bg-white">
            {data.data.items.map((b) => (
              <Link
                key={b.number}
                to={"/admin/bills/" + b.number}
                className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-emerald-50"
              >
                <div>
                  <strong>{b.number}</strong> ·{" "}
                  {b.date.split("-").reverse().join("/")}
                  <p className="text-sm">
                    {b.buyer} · {b.mobile}
                  </p>
                </div>
                <div className="text-right">
                  <strong>{formatINR(b.total / 100)}</strong>
                  <p className="text-sm text-green-800">
                    Open PDF &amp; share →
                  </p>
                </div>
              </Link>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset(offset - 25)}
            >
              Previous
            </Button>
            <span>
              {offset + 1}–{offset + data.data.items.length} of{" "}
              {data.data.total}
            </span>
            <Button
              variant="outline"
              disabled={offset + 25 >= data.data.total}
              onClick={() => setOffset(offset + 25)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
