import { apiRequest, errorMessage } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Shop } from "./invoice";
const fields: Record<keyof Shop, string> = {
  shop: "Business name",
  address: "Business address",
  phone: "Phone",
  email: "Email",
  gstin: "GSTIN",
  licence: "Licence",
  jurisdiction: "Jurisdiction",
  bank: "Bank",
  account: "Account number",
  ifsc: "IFSC",
};
const url = "/api/admin/shop-profile";
export function Business({ csrf }: { csrf: string }) {
  const profile = useAsync(
    (signal) => apiRequest<Shop>("GET", url, { csrf, signal }),
    [csrf],
  );
  const [error, set] = useState("");
  if (profile.status !== "success")
    return <p>{profile.error || "Loading business details…"}</p>;
  const shop = profile.data;
  return (
    <form
      className="rounded-xl border bg-white p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await apiRequest("PATCH", url, { csrf, body });
          window.location.reload();
        } catch (err) {
          set(errorMessage(err));
        }
      }}
    >
      <h2 className="text-lg font-bold">Business and invoice details</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Customers see your name and address. Other details appear on your
        invoices. Issued bills stay unchanged.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {(Object.keys(fields) as (keyof Shop)[]).map((k) => (
          <label key={k} className="text-sm font-medium">
            {fields[k]}
            <input
              required={k === "shop" || k === "address"}
              className="mt-1 block w-full rounded-lg border p-2"
              name={k}
              maxLength={k === "shop" ? 60 : 150}
              defaultValue={shop[k]}
            />
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <Button className="mt-4">Save business details</Button>
    </form>
  );
}
