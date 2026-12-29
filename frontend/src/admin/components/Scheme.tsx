import type { Offer } from "@/lib/offers";
import { useAsync } from "@/lib/useAsync";
import { useAdminSession } from "../session";
import { adminApi } from "../adminApi";
import { SelectInput, Field, TextInput } from "../ui/Fields";
import type { VariantListRow } from "../types";
export function Scheme({
  value: o,
  change,
}: {
  value: Offer | null;
  change: (o: Offer | null) => void;
}) {
  const { csrf } = useAdminSession();
  const gift = !!o && o.percent == null;
  const sizes = useAsync(
    async (signal) => {
      const rows: VariantListRow[] = [];
      if (gift)
        while (true) {
          const page = await adminApi.allVariants(
            csrf,
            { limit: 100, offset: rows.length },
            signal,
          );
          rows.push(...page.items);
          if (!page.items.length || rows.length >= page.total) break;
        }
      return rows;
    },
    [csrf, gift],
  );
  return (
    <fieldset className="space-y-3 rounded-xl bg-emerald-50 p-4">
      <Field label="Home page offer" id="scheme">
        <SelectInput
          id="scheme"
          value={!o ? "none" : gift ? "gift" : "off"}
          onChange={(v) =>
            change(
              v === "none"
                ? null
                : v === "gift"
                  ? { buy: 2, free: 1, gift: "" }
                  : { buy: 1, percent: 10 },
            )
          }
          options={[
            { value: "none", label: "No offer" },
            { value: "gift", label: "Buy and get a free product" },
            { value: "off", label: "Percentage discount" },
          ]}
        />
      </Field>
      {o && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field id="buy" label={gift ? "For every" : "Buy at least"}>
              <TextInput
                id="buy"
                type="number"
                min={1}
                max={999}
                value={o.buy}
                onChange={(e) => change({ ...o, buy: +e.target.value })}
              />
            </Field>
            <Field id="benefit" label={gift ? "Free units" : "Discount (%)"}>
              <TextInput
                id="benefit"
                type="number"
                min={1}
                max={99}
                value={o.free ?? o.percent}
                onChange={(e) =>
                  change({ ...o, [gift ? "free" : "percent"]: +e.target.value })
                }
              />
            </Field>
          </div>
          {gift && (
            <Field id="gift" label="Free product and size">
              <SelectInput
                id="gift"
                value={o.gift || ""}
                onChange={(gift) => change({ ...o, gift })}
                options={[
                  {
                    value: "",
                    label:
                      sizes.status === "error"
                        ? "Reload to retry"
                        : "Choose a size",
                  },
                  ...(sizes.data ?? []).map((v) => ({
                    value: v.id,
                    label:
                      v.product_name +
                      " · " +
                      v.name +
                      " (" +
                      v.agency_name +
                      ")",
                  })),
                ]}
              />
            </Field>
          )}
          <p className="text-xs">
            Applies automatically at checkout while stock lasts. Choose No offer
            to end it.
          </p>
        </>
      )}
    </fieldset>
  );
}
