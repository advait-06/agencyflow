import {Photo} from "./Photo"
import {Scheme} from "./Scheme"
import { useEffect, useState, type FormEvent } from "react";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { Modal } from "../ui/Modal";
import { Field, TextInput, Check } from "../ui/Fields";
import type { PriceHistoryRow, VariantInput, VariantRow } from "../types";
import { errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

/** Selling units suggested in the form. Any unit can be typed in, e.g. "Drum" or "Sack". */
export const SELLING_UNITS = ["Box", "Carton", "Tin", "Case", "Bag", "Bottle", "Pouch", "Jar", "Drum"];
const PRICE = /^\d{1,10}(\.\d{1,2})?$/;

interface Draft { stock:string;offer:VariantRow["offer"]; name: string; sell_as: string; pack_contents: string; unit_price: string; image_url: string; is_active: boolean; is_available: boolean; sort_order: number }

function toDraft(variant: VariantRow | null): Draft {
  return variant
    ? { stock:String(variant.stock??0),offer:variant.offer??null,name: variant.name, sell_as: variant.sell_as, pack_contents: variant.pack_contents, unit_price: variant.unit_price, image_url: variant.image_url ?? "", is_active: variant.is_active, is_available: variant.is_available, sort_order: variant.sort_order }
    : { stock:"0",offer:null,name: "", sell_as: "Box", pack_contents: "", unit_price: "", image_url: "", is_active: true, is_available: true, sort_order: 0 };
}

/** Create or edit one selling size. A changed price is recorded in the price history by the server. */
export function VariantForm({ productId, variant, open, onClose, onSaved }: { productId: string; variant: VariantRow | null; open: boolean; onClose: () => void; onSaved: () => void }) {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(toDraft(variant));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(toDraft(variant));
      setError(null);
    }
  }, [open, variant]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    if (draft.name.trim().length < 1) return setError("Enter the size name, for example 1 L pouch.");
    if (!draft.sell_as.trim()) return setError("Choose the unit you sell in, for example Box.");
    if (!draft.pack_contents.trim()) return setError("Describe the pack contents, for example 12 × 1 L pouches.");
    if (!PRICE.test(draft.unit_price.trim()) || Number(draft.unit_price) <= 0) return setError("Enter a price per unit greater than zero, with at most two decimal places.");
    if(!/^\d+$/.test(draft.stock))return setError("Enter stock as a whole number.")
    if(draft.offer&&(!draft.offer.buy||!(draft.offer.percent||(draft.offer.gift&&draft.offer.free))))return setError("Complete the offer details.")
    const body: VariantInput = { offer:draft.offer,...(!variant||variant.stock!==+draft.stock?{stock:+draft.stock,previous_stock:variant?.stock}:{}),
      name: draft.name.trim(), sell_as: draft.sell_as.trim(), pack_contents: draft.pack_contents.trim(),
      unit_price: draft.unit_price.trim(), image_url: draft.image_url.trim() || null, is_active: draft.is_active,
      is_available: draft.is_available, sort_order: draft.sort_order,
    };
    setSaving(true);
    setError(null);
    try {
      if (variant) {
        await adminApi.updateVariant(csrf, variant.id, body);
        toast.success(variant.unit_price !== body.unit_price ? "Price updated. The change is recorded in the price history." : "Size updated.");
      } else {
        await adminApi.createVariant(csrf, productId, body);
        toast.success("Size added.");
      }
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={variant ? `Edit ${variant.name}` : "Add a size"} onClose={onClose}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <Field id="vf-name" label="Size name" hint="Shown to customers, for example 1 L pouch.">
          <TextInput id="vf-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="vf-unit" label="Sold as (selling unit)" hint="Customers order whole units of this kind.">
            <TextInput id="vf-unit" list="selling-units" value={draft.sell_as} onChange={(e) => setDraft({ ...draft, sell_as: e.target.value })} />
            <datalist id="selling-units">{SELLING_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </Field>
          <Field id="vf-price" label="Price per unit (₹)" hint="The individual wholesale price for one unit.">
            <TextInput id="vf-price" inputMode="decimal" value={draft.unit_price} onChange={(e) => setDraft({ ...draft, unit_price: e.target.value })} />
          </Field>
        </div>
        <Field id="vf-pack" label="Pack contents" hint="For example 12 × 1 L pouches.">
          <TextInput id="vf-pack" value={draft.pack_contents} onChange={(e) => setDraft({ ...draft, pack_contents: e.target.value })} />
        </Field>
        <Field id="stock" label="Stock on hand" hint="Whole selling units. Zero means out of stock."><TextInput id="stock" type="number" min="0" value={draft.stock} onChange={e=>setDraft({...draft,stock:e.target.value})}/></Field>
        <Scheme value={draft.offer??null} change={offer=>setDraft({...draft,offer})}/>
        <Photo change={image_url=>setDraft(d=>({...d,image_url}))}/>
        {draft.image_url&&<img className="h-20 object-contain" src={draft.image_url} alt="Size preview"/>}
        <Field id="vf-image" label="Image URL (optional)" hint="Overrides the product photo. Use HTTPS for links.">
          <TextInput id="vf-image" value={draft.image_url.startsWith("data:")?"":draft.image_url} onChange={(e) => setDraft({ ...draft, image_url: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Check id="vf-active" label="Active" checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} />
          <Check id="vf-avail" label="Allow sales" checked={draft.is_available} onChange={(v) => setDraft({ ...draft, is_available: v })} />
          <Field id="vf-order" label="Order"><TextInput id="vf-order" type="number" min={0} value={String(draft.sort_order)} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })} /></Field>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : variant ? "Save size" : "Add size"}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** The price history of one size: every change, with the old and new price and when it happened. */
export function PriceHistory({ variant, open, onClose }: { variant: { id: string; name: string } | null; open: boolean; onClose: () => void }) {
  const { csrf } = useAdminSession();
  const [rows, setRows] = useState<PriceHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !variant) return;
    setRows(null);
    setError(null);
    adminApi.priceHistory(csrf, variant.id).then(setRows).catch((cause) => setError(errorMessage(cause)));
  }, [open, variant, csrf]);

  return (
    <Modal open={open} title={variant ? `Price history: ${variant.name}` : "Price history"} onClose={onClose}>
      {error && <Alert tone="error">{error}</Alert>}
      {!error && rows === null && <p className="text-sm text-muted-foreground" role="status">Loading history…</p>}
      {rows && rows.length === 0 && <p className="text-sm text-muted-foreground">The price has not changed since this size was added.</p>}
      {rows && rows.length > 0 && (
        <table className="w-full text-sm">
          <caption className="sr-only">Price changes, newest first</caption>
          <thead className="text-left text-xs uppercase text-muted-foreground">
            <tr><th scope="col" className="py-2">When</th><th scope="col" className="py-2 text-right">Before</th><th scope="col" className="py-2 text-right">After</th><th scope="col" className="py-2">By</th></tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="py-2">{new Date(row.changed_at).toLocaleString("en-IN")}</td>
                <td className="py-2 text-right tabular-nums">₹{row.old_price}</td>
                <td className="py-2 text-right font-medium tabular-nums">₹{row.new_price}</td>
                <td className="py-2">{row.changed_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
