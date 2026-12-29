import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import CheckoutPage from "./CheckoutPage";
import { CartProvider } from "@/lib/cart";
import { StoreProvider } from "@/lib/store";
import { CART_STORAGE_KEY } from "@/lib/cart";
import { jsonResponse, installApiMock, expectNoMoneyTotals } from "@/test/apiMock";
import type { CartLine } from "@/lib/types";

const cartLines: CartLine[] = [
  {
    variantId: "v-1", productId: "p-1", productName: "Sunflower Oil", brandName: "Kisan Gold",
    agencyId: "ag-1", agencyName: "Kisan Oils", agencySlug: "kisan-oils", variantName: "1 L pouch",
    sellAs: "Box", packContents: "12 × 1 L pouches", unitPrice: "1200.00", imageUrl: null, quantity: 5,
  },
];

function renderCheckout() {
  return render(
    <StoreProvider>
      <CartProvider>
        <MemoryRouter initialEntries={["/checkout"]}>
          <Routes>
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders/:orderNumber" element={<p>Order page</p>} />
            <Route path="/products" element={<p>Products page</p>} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </StoreProvider>,
  );
}

beforeEach(() => {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartLines));
});

async function fillForm(user: ReturnType<typeof userEvent.setup>, shop: string, mobile: string) {
  await user.type(screen.getByLabelText("Shop name"), shop);
  await user.type(screen.getByLabelText("Mobile number"), mobile);
}

describe("CheckoutPage", () => {
  it("shows the order review in units only, with no money", () => {
    renderCheckout();
    expect(screen.getByText("5 Boxes")).toBeInTheDocument();
    expectNoMoneyTotals();
  });

  it("rejects an invalid mobile number without contacting the server", async () => {
    const user = userEvent.setup();
    const api = installApiMock();
    renderCheckout();
    await fillForm(user, "Sharma General Stores", "12345");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText(/valid 10-digit mobile number/i)).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("asks for a shop name", async () => {
    const user = userEvent.setup();
    const api = installApiMock();
    renderCheckout();
    await user.type(screen.getByLabelText("Mobile number"), "9876543210");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText(/enter your shop name/i)).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("submits quantities and identifiers only, and keeps one request id for retries", async () => {
    const user = userEvent.setup();
    const api = installApiMock({ onOrder: () => jsonResponse({ detail: "Temporary failure" }, 500) });
    renderCheckout();
    await fillForm(user, "Sharma General Stores", "+91 98765 43210");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText(/Your cart is still saved/i)).toBeInTheDocument();

    const first = api.calls.find((c) => c.method === "POST")!;
    expect(first.path).toBe("/api/orders");
    expect(first.body).toMatchObject({
      shop_name: "Sharma General Stores",
      mobile: "9876543210",
      items: [{ variant_id: "v-1", quantity: 5 }],
    });
    expect(JSON.stringify(first.body)).not.toMatch(/price|amount|total|unit_price/i);

    await user.click(screen.getByRole("button", { name: "Place order" }));
    await waitFor(() => expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(2));
    const second = api.calls.filter((c) => c.method === "POST")[1];
    expect(second.body).toMatchObject({ client_request_id: (first.body as { client_request_id: string }).client_request_id });
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!)).toHaveLength(1);
  });

  it("shows the server's reason when items are no longer available and keeps the cart", async () => {
    const user = userEvent.setup();
    installApiMock({
      onOrder: () => jsonResponse({ detail: "These items are no longer available: Sunflower Oil (1 L pouch)" }, 422),
    });
    renderCheckout();
    await fillForm(user, "Sharma General Stores", "9876543210");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText(/no longer available: Sunflower Oil \(1 L pouch\)/)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!)).toHaveLength(1);
  });

  it("explains a lost connection without losing the cart", async () => {
    const user = userEvent.setup();
    installApiMock({ onOrder: () => { throw new TypeError("Failed to fetch"); } });
    renderCheckout();
    await fillForm(user, "Sharma General Stores", "9876543210");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText(/cannot reach the store/i)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!)).toHaveLength(1);
  });
});
