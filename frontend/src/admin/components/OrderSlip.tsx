import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatINR } from "@/lib/format";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import type { AdminOrderDetail } from "../types";

export function OrderSlip({ order }: { order: AdminOrderDetail }) {
  const store = useAsync(signal => catalog.config(signal), []);
  const [priced, setPriced] = useState(false);
  const [note, setNote] = useState("");
  return <section className="space-y-3 rounded-lg border bg-white p-5">
    <h2 className="font-semibold">Print order slip</h2>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={priced} onChange={e => setPriced(e.target.checked)} />
      Include prices and order total on this copy
    </label>
    <input aria-label="Slip note" maxLength={240} className="w-full rounded-md border p-2 text-sm"
      placeholder="Optional note for the customer" value={note} onChange={e => setNote(e.target.value)} />
    <Button onClick={() => window.print()}>Print or save PDF</Button>
    {createPortal(<article hidden id="order-slip" className="hidden text-black">
      <style>{'@media print {body > :not(#order-slip){display:none!important} #order-slip{display:block!important} #order-slip tr{break-inside:avoid} #order-slip td,#order-slip th{padding:8px 4px;border-bottom:1px solid #ccc}}'}</style>
      <h1 className="text-2xl font-bold">{store.data?.store_name ?? "Wholesale orders"}</h1>
      <p>{priced ? "Order summary" : "Packing slip"} · {order.order_number} · {order.status}</p>
      <p>{formatDateTime(order.created_at)}</p>
      <p className="my-5 font-semibold">{order.shop_name} · {order.mobile}</p>
      <table className="w-full text-left text-sm">
        <thead><tr><th>Agency / Product</th><th>Quantity</th>{priced && <><th>Rate</th><th>Amount</th></>}</tr></thead>
        <tbody>{order.items.map(item => <tr key={item.id}>
          <td>{item.agency_name} · {item.product_name}<br/>{item.variant_name} · {item.pack_contents}</td>
          <td>{item.quantity} {item.sell_as}</td>
          {priced && <><td>{formatINR(item.unit_price)}</td><td>{formatINR(item.line_amount)}</td></>}
        </tr>)}</tbody>
      </table>
      {priced && <p className="mt-4 text-right font-bold">Order total {formatINR(order.internal_value)}</p>}
      <p className="my-6 break-words">{note}</p>
      <small>Order record only. No tax invoice issued.</small>
    </article>, document.body)}
  </section>;
}
