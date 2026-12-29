import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "@/App";
import { CART_STORAGE_KEY } from "@/lib/cart";
import { expectNoMoneyTotals, installApiMock } from "@/test/apiMock";

function renderApp(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("customer browsing and ordering flow", () => {
  it("browses two agencies, builds a multi-agency cart, orders, and confirms", async () => {
    const user = userEvent.setup();
    const api = installApiMock();
    renderApp("/");

    // Home lists the agencies the API returns. Nothing is hardcoded.
    await user.click(await within(await screen.findByRole("region", { name: "Shop by agency" })).findByRole("link", { name: /Kisan Oils/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Kisan Oils" })).toBeInTheDocument();

    // Product list for this agency, then the product page.
    const kisanList = await screen.findByRole("list", { name: "Product results" });
    await user.click(within(kisanList).getByRole("link", { name: /Sunflower Oil/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sunflower Oil" })).toBeInTheDocument();
    expect(screen.getByText("Sold by")).toBeInTheDocument();

    // Variant 1: five boxes of the 1 L pouch.
    const pouch = screen.getByRole("heading", { name: "1 L pouch" }).closest("li")!;
    expect(within(pouch).getByText("12 × 1 L pouches")).toBeInTheDocument();
    expect(within(pouch).getByText("₹1,200.00")).toBeInTheDocument();
    for (let i = 0; i < 4; i += 1) await user.click(within(pouch).getByRole("button", { name: "Increase 1 L pouch" }));
    await user.click(within(pouch).getByRole("button", { name: "Add to cart" }));
    expect(within(pouch).getByText("Added 5 Boxes of 1 L pouch to your cart.")).toBeInTheDocument();

    // Variant 2: one box of the 5 L jar.
    const jar = screen.getByRole("heading", { name: "5 L jar" }).closest("li")!;
    await user.click(within(jar).getByRole("button", { name: "Add to cart" }));

    // Back home, then the second agency, which sells a product with the SAME name.
    await user.click(screen.getByRole("link", { name: "Test Mart" }));
    await user.click(await within(await screen.findByRole("region", { name: "Shop by agency" })).findByRole("link", { name: /Saffola House/ }));
    const saffolaList = await screen.findByRole("list", { name: "Product results" });
    expect(within(saffolaList).getAllByRole("link", { name: /Sunflower Oil/ })).toHaveLength(1);
    await user.click(within(saffolaList).getByRole("link", { name: /Sunflower Oil/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sunflower Oil" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Saffola House" }).length).toBeGreaterThan(0); // breadcrumb and "Sold by"
    const bottle = screen.getByRole("heading", { name: "1 L bottle" }).closest("li")!;
    await user.click(within(bottle).getByRole("button", { name: "Add to cart" }));

    // Cart: two agencies, counts only.
    await user.click(screen.getByRole("link", { name: "Cart, 3 items" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Your cart" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /From Kisan Oils/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /From Saffola House/ })).toBeInTheDocument();
    const summary = screen.getByRole("complementary", { name: "Order summary" });
    expect(within(summary).getByText("3 items")).toBeInTheDocument();
    expect(within(summary).getByText("7")).toBeInTheDocument();
    expect(within(summary).getByText("2 agencies")).toBeInTheDocument();
    expectNoMoneyTotals();

    // Checkout: shop name and mobile number only.
    await user.click(screen.getByRole("link", { name: "Continue to checkout" }));
    await user.type(await screen.findByLabelText("Shop name"), "Sharma General Stores");
    await user.type(screen.getByLabelText("Mobile number"), "+91 98765 43210");
    expectNoMoneyTotals();
    await user.click(screen.getByRole("button", { name: "Place order" }));

    // The request carries quantities and identifiers only.
    const post = api.calls.find((c) => c.method === "POST" && c.path === "/api/orders")!;
    expect(post.body).toMatchObject({
      shop_name: "Sharma General Stores",
      mobile: "9876543210",
      items: [
        { variant_id: "v-1", quantity: 5 },
        { variant_id: "v-2", quantity: 1 },
        { variant_id: "v-3", quantity: 1 },
      ],
    });
    expect(JSON.stringify(post.body)).not.toMatch(/price|amount|total/i);

    // Confirmation page.
    expect(await screen.findByRole("heading", { level: 1, name: /Your order is placed/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "ORD-000123" })).toBeInTheDocument();
    expect(screen.getByText(/7 wholesale units/)).toBeInTheDocument();
    expect(screen.getByText("Kisan Oils")).toBeInTheDocument();
    expect(screen.getByText("Saffola House")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Share this order on WhatsApp/ })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/919876543210?text="),
    );
    expectNoMoneyTotals();

    // The cart is emptied after a successful order.
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) ?? "[]")).toEqual([]);
  });

  it("keeps working on a phone-sized layout: the cart bar appears and the cart is reachable", async () => {
    const user = userEvent.setup();
    installApiMock();
    renderApp("/products");
    const list = await screen.findByRole("list", { name: "Product results" });
    await user.click(within(list).getAllByRole("link", { name: /Sunflower Oil/ })[0]);
    const row = (await screen.findByRole("heading", { name: "1 L pouch" })).closest("li")!;
    await user.click(within(row).getByRole("button", { name: "Add to cart" }));
    const bar = screen.getByRole("link", { name: "View cart" });
    expect(bar).toHaveAttribute("href", "/cart");
    expect(screen.getByText("1 item · 1 unit")).toBeInTheDocument();
  });
});
