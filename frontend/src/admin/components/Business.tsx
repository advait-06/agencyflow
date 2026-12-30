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

export function Business({
  csrf,
  invoice = false,
}: {
  csrf: string;
  invoice?: boolean;
}) {
  const url = invoice
    ? "/api/admin/invoice-profile"
    : "/api/admin/shop-profile";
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
      <h2 className="text-lg font-bold">
        {invoice ? "Invoice-only details" : "Business profile"}
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        {invoice
          ? "Save separate details for future bills. This leaves your public store and archived PDFs unchanged."
          : "Customers see your name and address. These details also supply invoice defaults until you set invoice-only details."}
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
      <Button className="mt-4">
        {invoice ? "Save invoice defaults" : "Save business details"}
      </Button>
      {invoice && (
        <Button
          type="button"
          className="ml-2"
          variant="outline"
          onClick={async () => {
            try {
              await apiRequest("PATCH", url, { csrf, body: { reset: true } });
              location.reload();
            } catch (e) {
              set(errorMessage(e));
            }
          }}
        >
          Use business profile
        </Button>
      )}
    </form>
  );
}
