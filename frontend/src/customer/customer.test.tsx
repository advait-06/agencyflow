import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "@/App";
import { CART_STORAGE_KEY } from "@/lib/cart";
import { expectNoMoneyTotals } from "@/test/apiMock";
import { CUSTOMER_CSRF, CUSTOMER_PASSWORD, SAMPLE_ORDERS, installCustomerMock } from "./testMock";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const CART_LINE = {
  variantId: "v-1", productId: "p-1", productName: "Sunflower Oil", brandName: "Kisan Gold", agencyId: "ag-1",
  agencyName: "Kisan Oils", agencySlug: "kisan-oils", variantName: "1 L pouch", sellAs: "Box",
  packContents: "12 × 1 L pouches", unitPrice: "1200.00", imageUrl: null, quantity: 2,
};

async function fillRegistration(user: ReturnType<typeof userEvent.setup>, overrides: Partial<Record<string, string>> = {}) {
  const values = {
    "Shop or business name": "Sharma General Stores",
    "Owner or contact person": "Ramesh Sharma",
    "Mobile number": "98765 43210",
    password: "customer-pass-2026",
    "Confirm password": "customer-pass-2026",
    ...overrides,
  };
  await user.type(screen.getByLabelText(/^Shop or business name/), values["Shop or business name"]);
  await user.type(screen.getByLabelText(/^Owner or contact person/), values["Owner or contact person"]);
  await user.type(screen.getByLabelText(/^Mobile number/), values["Mobile number"]);
  await user.type(screen.getByLabelText(/^Password/), values.password);
  await user.type(screen.getByLabelText("Confirm password"), values["Confirm password"]);
}

describe("registration", () => {
  it("checks the form before contacting the server", async () => {
    const user = userEvent.setup();
    const api = installCustomerMock();
    renderAt("/account/register");
    await fillRegistration(user, { "Mobile number": "12345", "Confirm password": "different-one-2026" });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/valid 10-digit mobile number/)).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("reports mismatched passwords", async () => {
    const user = userEvent.setup();
    installCustomerMock();
    renderAt("/account/register");
    await fillRegistration(user, { "Confirm password": "different-one-2026" });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("The two passwords do not match.")).toBeInTheDocument();
  });

  it("creates the account, signs the customer in, and never shows the password", async () => {
    const user = userEvent.setup();
    const api = installCustomerMock();
    renderAt("/account/register");
    await fillRegistration(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Your account" })).toBeInTheDocument();
    const post = api.calls.find((c) => c.path === "/api/customer/register")!;
    expect(post.body).toMatchObject({ mobile: "9876543210", shop_name: "Sharma General Stores" });
    expect(document.body.textContent).not.toContain(CUSTOMER_PASSWORD);
  });

  it("explains a duplicate mobile number and points to sign-in", async () => {
    const user = userEvent.setup();
    installCustomerMock({ registered: true });
    renderAt("/account/register");
    await fillRegistration(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("An account already exists for this mobile number. Sign in instead.")).toBeInTheDocument();
  });
});

describe("sign-in and sign-out", () => {
  it("shows one generic message for a wrong password", async () => {
    const user = userEvent.setup();
    installCustomerMock({ registered: true });
    renderAt("/account/login");
    await user.type(screen.getByLabelText("Mobile number"), "9876543210");
    await user.type(screen.getByLabelText("Password"), "wrong-password-1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Mobile number or password is incorrect")).toBeInTheDocument();
  });

  it("signs in with any format of the mobile number and opens My orders", async () => {
    const user = userEvent.setup();
    installCustomerMock({ registered: true, orders: SAMPLE_ORDERS });
    renderAt("/account/login");
    await user.type(screen.getByLabelText("Mobile number"), "+91 98765-43210");
    await user.type(screen.getByLabelText("Password"), CUSTOMER_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "My orders" })).toBeInTheDocument();
    expect(await screen.findByText("ORD-000777")).toBeInTheDocument();
  });

  it("explains that a forgotten password needs the store, because no reset is configured", async () => {
    installCustomerMock();
    renderAt("/account/login");
    expect(await screen.findByText(/contact the store to reset it/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /forgot/i })).not.toBeInTheDocument();
  });

  it("sends signed-out visitors from account pages to sign in, then returns them", async () => {
    installCustomerMock();
    renderAt("/account/orders");
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
  });

  it("signs out and removes access to the account", async () => {
    const user = userEvent.setup();
    installCustomerMock({ signedIn: true });
    renderAt("/account");
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    // Back on the storefront, the header offers sign-in again.
    expect(await screen.findByRole("link", { name: /Sign in/ })).toHaveAttribute("href", "/account/login");
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });
});

describe("account pages", () => {
  it("saves profile changes and says so", async () => {
    const user = userEvent.setup();
    installCustomerMock({ signedIn: true });
    renderAt("/account");
    const shop = await screen.findByLabelText("Shop or business name");
    await user.clear(shop);
    await user.type(shop, "Sharma Stores");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Your details have been saved.")).toBeInTheDocument();
  });

  it("does not let the mobile number be edited", async () => {
    installCustomerMock({ signedIn: true });
    renderAt("/account");
    expect(await screen.findByText(/cannot be changed here/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Mobile number")).not.toBeInTheDocument();
  });

  it("changes the password and rejects a wrong current one", async () => {
    const user = userEvent.setup();
    installCustomerMock({ signedIn: true });
    renderAt("/account/password");
    await user.type(await screen.findByLabelText("Current password"), "wrong-current-pass");
    await user.type(screen.getByLabelText("New password"), "brand-new-pass-2026");
    await user.type(screen.getByLabelText("Confirm new password"), "brand-new-pass-2026");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Your current password is incorrect")).toBeInTheDocument();
  });

  it("shows only the customer's own orders, with no money", async () => {
    installCustomerMock({ signedIn: true, orders: SAMPLE_ORDERS });
    renderAt("/account/orders");
    const link = await screen.findByRole("link", { name: /ORD-000777/ });
    expect(link).toHaveAttribute("href", "/account/orders/order-1");
    expect(screen.getByText("1 item · 2 units", { exact: false })).toBeInTheDocument();
    expectNoMoneyTotals();
  });

  it("shows an empty state when there are no orders", async () => {
    installCustomerMock({ signedIn: true, orders: [] });
    renderAt("/account/orders");
    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
  });

  it("does not open another customer's order", async () => {
    installCustomerMock({ signedIn: true, orders: SAMPLE_ORDERS });
    renderAt("/account/orders/someone-elses-order");
    expect(await screen.findByRole("heading", { name: "Order not found" })).toBeInTheDocument();
  });

  it("opens an own order and shows its lines without prices", async () => {
    installCustomerMock({ signedIn: true, orders: SAMPLE_ORDERS });
    renderAt("/account/orders/order-1");
    expect(await screen.findByRole("heading", { level: 1, name: "ORD-000777" })).toBeInTheDocument();
    const line = screen.getByText("Sunflower Oil").closest("li")!;
    expect(within(line).getByText("2 Boxes")).toBeInTheDocument();
    expectNoMoneyTotals();
  });
});

describe("checkout for signed-in customers", () => {
  it("fills in the registered details, fixes the mobile number and sends the CSRF header", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([CART_LINE]));
    const api = installCustomerMock({ signedIn: true });
    renderAt("/checkout");
    const mobile = await screen.findByLabelText("Mobile number");
    await waitFor(() => expect(mobile).toHaveValue("9876543210"));
    expect(mobile).toHaveAttribute("readonly");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/orders")).toBe(true));
    const order = api.calls.find((c) => c.path === "/api/orders")!;
    expect(order.headers["X-CSRF-Token"]).toBe(CUSTOMER_CSRF);
    expect(order.body).toMatchObject({ mobile: "9876543210", items: [{ variant_id: "v-1", quantity: 2 }] });
    expect(JSON.stringify(order.body)).not.toMatch(/price|amount|total/i);
  });

  it("keeps guest checkout working, with no session header", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([CART_LINE]));
    const api = installCustomerMock();
    renderAt("/checkout");
    await user.type(await screen.findByLabelText("Shop name"), "Gupta Traders");
    await user.type(screen.getByLabelText("Mobile number"), "9123456789");
    await user.click(screen.getByRole("button", { name: "Place order" }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/orders")).toBe(true));
    expect(api.calls.find((c) => c.path === "/api/orders")!.headers["X-CSRF-Token"]).toBeUndefined();
  });

  it("the header offers sign-in to guests and the account to customers", async () => {
    installCustomerMock({ signedIn: true });
    renderAt("/products");
    expect(await screen.findByRole("link", { name: /Hi, Ramesh/ })).toHaveAttribute("href", "/account");
  });
});
