import { useEffect, useState, type FormEvent } from "react";
import { useCustomerSession } from "@/customer/session";
import { Link,useSearchParams,Navigate, useNavigate } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { errorMessage } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { groupByAgency } from "@/lib/cartState";
import {describe,estimate} from "@/lib/offers"
import { useStore } from "@/lib/store";
import { formatINR, normalizeMobile, unitsText } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/state/States";
import { ShoppingCart } from "lucide-react";

function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CheckoutPage() {
  const { config } = useStore();
  const { lines:cart, clear,remove } = useCart();
 const [params]=useSearchParams()
 const slug=params.get("seller")
 const seller=config?.sellers?.find(s=>s.slug===slug)
 const lines=slug?cart.filter(l=>l.seller?.slug===slug):cart
  const navigate = useNavigate();
  const [shopName, setShopName] = useState("");
  const [mobile, setMobile] = useState("");
  const [touched, setTouched] = useState({ shop: false, mobile: false });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // One key per checkout attempt: pressing "Place order" again after a network error cannot duplicate the order.
  const [requestId] = useState(newRequestId);
  const customer = useCustomerSession();

  useEffect(() => {
    if (customer.profile) {
      setShopName(customer.profile.shop_name);
      setMobile(customer.profile.mobile);
    }
  }, [customer.profile]);

  if(!slug&&cart.some(l=>l.seller))return <Navigate to="/cart" replace/>
  if (lines.length === 0) {
    return (
      <div className="py-8">
        <EmptyState
          icon={ShoppingCart}
          title="Your cart is empty"
          description="Add some products before checking out."
          action={<Button asChild><Link to="/products">Browse products</Link></Button>}
        />
      </div>
    );
  }

  const shopError = shopName.trim().length < 2 ? "Enter your shop name (at least 2 characters)." : null;
  const normalizedMobile = normalizeMobile(mobile);
  const mobileError = normalizedMobile ? null : "Enter a valid 10-digit mobile number, for example 98765 43210.";
  const groups = groupByAgency(lines);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({ shop: true, mobile: true });
    setSubmitError(null);
    if (shopError || mobileError || !normalizedMobile) return;

    setSubmitting(true);
    try {
      const order = await catalog.submitOrder({
        ...(slug?{seller:slug}:{}),shop_name: shopName.trim(),
        mobile: normalizedMobile,
        client_request_id: requestId,
        items: lines.map((line) => ({ variant_id: line.variantId, quantity: line.quantity,...(line.offer && line.quantity>=line.offer.buy ? {scheme:[line.offer.buy,line.offer.percent,line.offer.gift,line.offer.free].join("/")}:{}) })),
      }, undefined, customer.csrf ?? undefined);
      if(slug)lines.forEach(l=>remove(l.variantId));else clear();
      navigate(`/orders/${encodeURIComponent(order.order_number)}`, { replace: true, state: { order } });
    } catch (error) {
      setSubmitError(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 py-6 md:grid-cols-[minmax(0,1fr)_340px]">
      <form onSubmit={submit} noValidate className="space-y-6" aria-labelledby="checkout-heading">
        <div>
          <h1 id="checkout-heading" className="text-2xl font-bold">Checkout{seller?" · "+seller.name:""}</h1>
          <p className="text-sm text-muted-foreground">Tell us who is ordering. We will confirm the order with you.</p>
        </div>

        <fieldset className="space-y-4 rounded-lg border bg-card p-4 md:p-6">
          <legend className="px-1 font-semibold">Your shop</legend>
          <div className="space-y-1">
            <label htmlFor="shop-name" className="text-sm font-medium">Shop name</label>
            <Input
              id="shop-name"
              autoComplete="organization"
              value={shopName}
              onChange={(event) => setShopName(event.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, shop: true }))}
              aria-invalid={touched.shop && Boolean(shopError)}
              aria-describedby={touched.shop && shopError ? "shop-name-error" : undefined}
            />
            {touched.shop && shopError && (
              <p id="shop-name-error" className="text-sm text-destructive">{shopError}</p>
            )}
          </div>
          <div className="space-y-1">
            <label htmlFor="mobile" className="text-sm font-medium">Mobile number</label>
            <Input
              id="mobile"
              readOnly={Boolean(customer.profile)}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="98765 43210"
              value={mobile}
              onChange={(event) => setMobile(event.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, mobile: true }))}
              aria-invalid={touched.mobile && Boolean(mobileError)}
              aria-describedby={touched.mobile && mobileError ? "mobile-error" : "mobile-help"}
            />
            <p id="mobile-help" className="text-xs text-muted-foreground">We use this number to confirm your order and to find it later.</p>
            {touched.mobile && mobileError && <p id="mobile-error" className="text-sm text-destructive">{mobileError}</p>}
          </div>
        </fieldset>

        <section aria-labelledby="review-heading" className="space-y-3">
          <h2 id="review-heading" className="font-semibold">Items to order</h2>
          {groups.map((group) => (
            <div key={group.agencyId} className="rounded-lg border bg-card">
              <p className="border-b px-4 py-2 text-sm font-semibold">{group.agencyName}</p>
              <ul className="divide-y">
                {group.lines.map((line) => (
                  <li key={line.variantId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span>
                      <span className="font-medium">{line.productName}</span>{" "}
                      <span className="text-muted-foreground">· {line.variantName}{line.offer&&<small className="block text-emerald-700">{describe(line.offer)}{line.quantity>=line.offer.buy?" · Applied":""}</small>}</span>
                    </span>
                    <span className="font-medium">{unitsText(line.quantity, line.sellAs)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        {submitError && (
          <Alert tone="error">
            <p>{submitError}</p>
            <p className="mt-1 text-xs">Your cart is still saved. Pressing “Place order” again will not create a duplicate.</p>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/cart" className="text-sm font-medium text-primary hover:underline">Back to cart</Link>
          <Button type="submit" variant="cta" size="lg" disabled={submitting}>
            {submitting ? "Placing order…" : "Place order"}
          </Button>
        </div>
      </form>

      <aside aria-label="Order details" className="h-fit rounded-lg border bg-card p-4">
        <h2 className="font-semibold">Order details</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Products</dt>
            <dd className="font-medium">{lines.length}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Wholesale units</dt>
            <dd className="font-medium">{lines.reduce((sum, line) => sum + line.quantity, 0)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Agencies</dt>
            <dd className="font-medium">{groups.length}</dd>
          </div>
          {(seller??config)?.show_order_total && <div className="flex justify-between gap-3 font-semibold">
            <dt>Estimated total</dt>
            <dd>{formatINR(lines.reduce(estimate,0) / 100)}</dd>
          </div>}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">Your order is recorded as pending until the store confirms it.</p>
      </aside>
    </div>
  );
}
